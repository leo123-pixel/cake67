// Stage 18 acceptance through the real API (AD-033): a seasonal product
// leaves by delivery or pickup, alone (never with vitrine or delivery items),
// reserves stock like the vitrine and stays out of the vitrine menu.
import { existsSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/database.types";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const configured = Boolean(url && anonKey && serviceKey);

type Client = SupabaseClient<Database>;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = configured ? createClient<Database>(url!, serviceKey!, options) : null;
const anon = configured ? createClient<Database>(url!, anonKey!, options) : null;
const run = randomUUID().slice(0, 8);

let admin: Client;
let adminId = "";
const ids = { store: "", vitrine: "", seasonal: "", category: "" };
let originalVitrine = 0;
const codes: string[] = [];
const address = { delivery_street: `Rua QA ${run}`, delivery_number: "25", delivery_district: "Centro" };

function phone(n: number) {
  return `6792${run.replace(/\D/g, "").padEnd(4, "5").slice(0, 3)}${String(n).padStart(4, "0")}`;
}

function order(n: number, fulfillment: "retirada" | "entrega", productIds: string[]) {
  return anon!.rpc("create_order", {
    p_store_id: ids.store,
    p_customer: { name: `QA natal ${n}`, whatsapp: phone(n), fulfillment, ...(fulfillment === "entrega" ? address : {}) },
    p_items: productIds.map((product_id) => ({ product_id, qty: 1 })),
  });
}

async function stockOf(productId: string) {
  const { data } = await service!.from("stock").select("quantity").eq("product_id", productId).eq("store_id", ids.store).single();
  return data!.quantity;
}

beforeAll(async () => {
  if (!configured) return;
  const [{ data: store }, { data: vitrine }, { data: category }] = await Promise.all([
    service!.from("stores").select("id").eq("slug", "estiva").single(),
    service!.from("products").select("id").eq("slug", "crunch-cake").single(),
    service!.from("categories").select("id").eq("kind", "vitrine").order("sort").limit(1).single(),
  ]);
  ids.store = store!.id;
  ids.vitrine = vitrine!.id;
  ids.category = category!.id;
  originalVitrine = await stockOf(ids.vitrine);

  const email = `qa-natal-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await service!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  adminId = data.user.id;
  await service!.from("staff").insert({ user_id: adminId, name: "QA natal", role: "admin" });
  admin = createClient<Database>(url!, anonKey!, options);
  await admin.auth.signInWithPassword({ email, password });

  const { data: product, error: productError } = await service!
    .from("products")
    .insert({ slug: `qa-natal-${run}`, name: `QA chocotone ${run}`, category_id: ids.category, type: "vitrine", seasonal: true, price_cents: 7990 })
    .select("id")
    .single();
  if (productError) throw productError;
  ids.seasonal = product.id;
  await admin.rpc("set_stock", { p_product_id: ids.seasonal, p_store_id: ids.store, p_quantity: 20 });
  await admin.rpc("set_stock", { p_product_id: ids.vitrine, p_store_id: ids.store, p_quantity: 20 });
});

afterAll(async () => {
  if (!configured) return;
  if (codes.length) {
    await service!.from("orders").update({ expires_at: new Date(Date.now() - 60000).toISOString() }).in("code", codes).eq("status", "novo");
    await service!.rpc("expire_orders");
    await service!.from("orders").delete().in("code", codes);
  }
  await admin.rpc("set_stock", { p_product_id: ids.vitrine, p_store_id: ids.store, p_quantity: originalVitrine });
  if (ids.seasonal) await service!.from("products").delete().eq("id", ids.seasonal);
  await service!.auth.admin.deleteUser(adminId);
});

describe.skipIf(!configured)("seasonal products (stage 18)", () => {
  it("takes a seasonal item by delivery and reserves its stock", async () => {
    const before = await stockOf(ids.seasonal);
    const { data, error } = await order(1, "entrega", [ids.seasonal]);
    expect(error).toBeNull();
    const code = (data as { code: string }).code;
    codes.push(code);
    const { data: row } = await service!.from("orders").select("fulfillment, subtotal_cents").eq("code", code).single();
    expect(row).toMatchObject({ fulfillment: "entrega", subtotal_cents: 7990 });
    expect(await stockOf(ids.seasonal)).toBe(before - 1);
  });

  it("takes a seasonal item for pickup too", async () => {
    const { data, error } = await order(2, "retirada", [ids.seasonal]);
    expect(error).toBeNull();
    codes.push((data as { code: string }).code);
  });

  it("refuses seasonal and vitrine items in one order", async () => {
    const before = await stockOf(ids.seasonal);
    const results = await Promise.all([order(3, "entrega", [ids.seasonal, ids.vitrine]), order(4, "retirada", [ids.vitrine, ids.seasonal])]);
    expect(results.map((r) => [r.error?.code, r.error?.details])).toEqual([
      ["CK017", "misto"],
      ["CK017", "misto"],
    ]);
    expect(await stockOf(ids.seasonal)).toBe(before);
  });

  it("tells the checkout the channel", async () => {
    const quote = (items: string[]) =>
      anon!.rpc("quote_order", { p_store_id: ids.store, p_items: items.map((product_id) => ({ product_id, qty: 1 })) });
    const [seasonal, mixed] = await Promise.all([quote([ids.seasonal]), quote([ids.seasonal, ids.vitrine])]);
    expect((seasonal.data as { channel: string }).channel).toBe("sazonal");
    expect((mixed.data as { channel: string }).channel).toBe("misto");
  });

  it("stays out of the vitrine menu", async () => {
    const menu = (seasonal: boolean) =>
      anon!.from("categories").select("id, products(id)").eq("id", ids.category).eq("products.seasonal", seasonal).single();
    const [vitrine, natal] = await Promise.all([menu(false), menu(true)]);
    expect(vitrine.data!.products.map((p) => p.id)).not.toContain(ids.seasonal);
    expect(natal.data!.products.map((p) => p.id)).toContain(ids.seasonal);
  });

  it("refuses the flag on anything but a plain unit product", async () => {
    const { data: cake } = await service!.from("products").select("id").eq("type", "bolo_kg").limit(1).single();
    const [onCake, withDelivery] = await Promise.all([
      service!.from("products").update({ seasonal: true }).eq("id", cake!.id),
      service!.from("products").update({ delivery_only: true }).eq("id", ids.seasonal),
    ]);
    expect(onCake.error?.code).toBe("23514");
    expect(withDelivery.error?.code).toBe("23514");
  });
});
