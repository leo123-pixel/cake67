// Stage 19 acceptance through the real API (AD-035): a unit product shown in
// the vitrine and in the delivery menu leaves by pickup or by delivery, takes
// from one stock per store, goes with vitrine items (pickup) or delivery
// items (delivery), and shows in both menus. delivery_only follows the flags.
import { existsSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/database.types";
import { createDeliveryProduct } from "./delivery-product";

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
const ids = { store: "", vitrine: "", both: "", category: "" };
let deliveryProduct: Awaited<ReturnType<typeof createDeliveryProduct>> | null = null;
let originalVitrine = 0;
const codes: string[] = [];
const address = { delivery_street: `Rua QA ${run}`, delivery_number: "19", delivery_district: "Centro" };

function phone(n: number) {
  return `6793${run.replace(/\D/g, "").padEnd(4, "5").slice(0, 3)}${String(n).padStart(4, "0")}`;
}

function order(n: number, fulfillment: "retirada" | "entrega", productIds: string[]) {
  return anon!.rpc("create_order", {
    p_store_id: ids.store,
    p_customer: { name: `QA ambos ${n}`, whatsapp: phone(n), fulfillment, ...(fulfillment === "entrega" ? address : {}) },
    p_items: productIds.map((product_id) => ({ product_id, qty: 1 })),
  });
}

async function stockOf(productId: string) {
  const { data } = await service!.from("stock").select("quantity").eq("product_id", productId).eq("store_id", ids.store).single();
  return data!.quantity;
}

async function flags(productId: string) {
  const { data } = await service!.from("products").select("in_vitrine, in_delivery, delivery_only").eq("id", productId).single();
  return data;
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

  const email = `qa-ambos-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await service!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  adminId = data.user.id;
  await service!.from("staff").insert({ user_id: adminId, name: "QA ambos", role: "admin" });
  admin = createClient<Database>(url!, anonKey!, options);
  await admin.auth.signInWithPassword({ email, password });

  const { data: product, error: productError } = await service!
    .from("products")
    .insert({
      slug: `qa-ambos-${run}`,
      name: `QA croissant ${run}`,
      category_id: ids.category,
      type: "vitrine",
      in_vitrine: true,
      in_delivery: true,
      price_cents: 1290,
    })
    .select("id")
    .single();
  if (productError) throw productError;
  ids.both = product.id;
  await admin.rpc("set_stock", { p_product_id: ids.both, p_store_id: ids.store, p_quantity: 20 });
  await admin.rpc("set_stock", { p_product_id: ids.vitrine, p_store_id: ids.store, p_quantity: 20 });
  deliveryProduct = await createDeliveryProduct(service!, admin, ids.store, `ambos-${run}`);
});

afterAll(async () => {
  if (!configured) return;
  if (codes.length) {
    await service!.from("orders").update({ expires_at: new Date(Date.now() - 60000).toISOString() }).in("code", codes).eq("status", "novo");
    await service!.rpc("expire_orders");
    await service!.from("orders").delete().in("code", codes);
  }
  await admin.rpc("set_stock", { p_product_id: ids.vitrine, p_store_id: ids.store, p_quantity: originalVitrine });
  if (ids.both) await service!.from("products").delete().eq("id", ids.both);
  await deliveryProduct?.remove();
  await service!.auth.admin.deleteUser(adminId);
});

describe.skipIf(!configured)("unit product in the vitrine and the delivery menu (stage 19)", () => {
  it("keeps delivery_only in step with the flags", async () => {
    expect(await flags(ids.both)).toEqual({ in_vitrine: true, in_delivery: true, delivery_only: false });
    expect(await flags(deliveryProduct!.productId)).toEqual({ in_vitrine: false, in_delivery: true, delivery_only: true });
  });

  it("leaves by pickup and by delivery, from one stock", async () => {
    const before = await stockOf(ids.both);
    const [pickup, delivery] = await Promise.all([order(1, "retirada", [ids.both]), order(2, "entrega", [ids.both])]);
    expect(pickup.error).toBeNull();
    expect(delivery.error).toBeNull();
    codes.push((pickup.data as { code: string }).code, (delivery.data as { code: string }).code);
    expect(await stockOf(ids.both)).toBe(before - 2);
  });

  it("goes with vitrine items for pickup and with delivery items for delivery", async () => {
    const results = await Promise.all([
      order(3, "retirada", [ids.both, ids.vitrine]),
      order(4, "entrega", [ids.both, deliveryProduct!.productId]),
      order(5, "entrega", [ids.both, ids.vitrine]),
      order(6, "retirada", [ids.both, deliveryProduct!.productId]),
    ]);
    for (const r of results.slice(0, 2)) {
      expect(r.error).toBeNull();
      codes.push((r.data as { code: string }).code);
    }
    expect(results.slice(2).map((r) => [r.error?.code, r.error?.details])).toEqual([
      ["CK017", "retirada"],
      ["CK017", "entrega"],
    ]);
  });

  it("tells the checkout the channel", async () => {
    const quote = (items: string[]) =>
      anon!.rpc("quote_order", { p_store_id: ids.store, p_items: items.map((product_id) => ({ product_id, qty: 1 })) });
    const channel = async (items: string[]) => ((await quote(items)).data as { channel: string }).channel;
    expect(await channel([ids.both])).toBe("ambos");
    expect(await channel([ids.both, ids.vitrine])).toBe("retirada");
    expect(await channel([ids.both, deliveryProduct!.productId])).toBe("delivery");
  });

  it("shows in the vitrine and in the delivery menu", async () => {
    const menu = (column: "in_vitrine" | "in_delivery") =>
      anon!.from("categories").select("id, products(id)").eq("id", ids.category).eq(`products.${column}`, true).single();
    const [vitrine, delivery] = await Promise.all([menu("in_vitrine"), menu("in_delivery")]);
    expect(vitrine.data!.products.map((p) => p.id)).toContain(ids.both);
    expect(delivery.data!.products.map((p) => p.id)).toContain(ids.both);
    expect(vitrine.data!.products.map((p) => p.id)).not.toContain(deliveryProduct!.productId);
  });

  it("refuses a unit product with no place, and delivery on other types", async () => {
    const { data: cake } = await service!.from("products").select("id").eq("type", "bolo_kg").limit(1).single();
    const [noPlace, onCake] = await Promise.all([
      service!.from("products").update({ in_vitrine: false, in_delivery: false }).eq("id", ids.both),
      service!.from("products").update({ in_delivery: true }).eq("id", cake!.id),
    ]);
    expect(noPlace.error?.code).toBe("23514");
    expect(onCake.error?.code).toBe("23514");
  });
});
