// Stage 13 acceptance through the real API (AD-022): delivery-menu items leave
// only by delivery and alone, vitrine items only by pickup, and the delivery
// item reserves stock like the vitrine.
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
const ids = { store: "", vitrine: "", delivery: "" };
let originalVitrine = 0;
let deliveryProduct: Awaited<ReturnType<typeof createDeliveryProduct>> | null = null;
const codes: string[] = [];
const address = { delivery_street: `Rua QA ${run}`, delivery_number: "13", delivery_district: "Centro" };

function phone(n: number) {
  return `6793${run.replace(/\D/g, "").padEnd(4, "7").slice(0, 3)}${String(n).padStart(4, "0")}`;
}

function order(n: number, fulfillment: "retirada" | "entrega", productIds: string[]) {
  return anon!.rpc("create_order", {
    p_store_id: ids.store,
    p_customer: { name: `QA delivery ${n}`, whatsapp: phone(n), fulfillment, ...(fulfillment === "entrega" ? address : {}) },
    p_items: productIds.map((product_id) => ({ product_id, qty: 1 })),
  });
}

async function stockOf(productId: string) {
  const { data } = await service!.from("stock").select("quantity").eq("product_id", productId).eq("store_id", ids.store).single();
  return data!.quantity;
}

beforeAll(async () => {
  if (!configured) return;
  const [{ data: store }, { data: vitrine }] = await Promise.all([
    service!.from("stores").select("id").eq("slug", "estiva").single(),
    service!.from("products").select("id").eq("slug", "crunch-cake").single(),
  ]);
  ids.store = store!.id;
  ids.vitrine = vitrine!.id;
  originalVitrine = await stockOf(ids.vitrine);

  const email = `qa-delivery-menu-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await service!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  adminId = data.user.id;
  await service!.from("staff").insert({ user_id: adminId, name: "QA delivery", role: "admin" });
  admin = createClient<Database>(url!, anonKey!, options);
  await admin.auth.signInWithPassword({ email, password });
  await admin.rpc("set_stock", { p_product_id: ids.vitrine, p_store_id: ids.store, p_quantity: 20 });
  deliveryProduct = await createDeliveryProduct(service!, admin, ids.store, run);
  ids.delivery = deliveryProduct.productId;
});

afterAll(async () => {
  if (!configured) return;
  if (codes.length) {
    await service!.from("orders").update({ expires_at: new Date(Date.now() - 60000).toISOString() }).in("code", codes).eq("status", "novo");
    await service!.rpc("expire_orders");
    await service!.from("orders").delete().in("code", codes);
  }
  await admin.rpc("set_stock", { p_product_id: ids.vitrine, p_store_id: ids.store, p_quantity: originalVitrine });
  await deliveryProduct?.remove();
  await service!.auth.admin.deleteUser(adminId);
});

describe.skipIf(!configured)("delivery menu (stage 13)", () => {
  it("takes a delivery item by delivery and reserves its stock", async () => {
    const before = await stockOf(ids.delivery);
    const { data, error } = await order(1, "entrega", [ids.delivery]);
    expect(error).toBeNull();
    const code = (data as { code: string }).code;
    codes.push(code);
    const { data: row } = await service!.from("orders").select("fulfillment, subtotal_cents, delivery_street").eq("code", code).single();
    expect(row).toMatchObject({ fulfillment: "entrega", subtotal_cents: 1500, delivery_street: address.delivery_street });
    expect(await stockOf(ids.delivery)).toBe(before - 1);
  });

  it("refuses a delivery item for pickup", async () => {
    const { error } = await order(2, "retirada", [ids.delivery]);
    expect(error?.code).toBe("CK017");
    expect(error?.details).toBe("entrega");
  });

  it("refuses a vitrine item by delivery", async () => {
    const { error } = await order(3, "entrega", [ids.vitrine]);
    expect(error?.code).toBe("CK017");
    expect(error?.details).toBe("retirada");
  });

  it("refuses delivery and vitrine items in one order", async () => {
    const before = await stockOf(ids.delivery);
    const results = await Promise.all([order(4, "entrega", [ids.delivery, ids.vitrine]), order(5, "retirada", [ids.vitrine, ids.delivery])]);
    expect(results.map((r) => [r.error?.code, r.error?.details])).toEqual([
      ["CK017", "misto"],
      ["CK017", "misto"],
    ]);
    expect(await stockOf(ids.delivery)).toBe(before);
  });

  it("tells the checkout the channel", async () => {
    const quote = (items: string[]) =>
      anon!.rpc("quote_order", { p_store_id: ids.store, p_items: items.map((product_id) => ({ product_id, qty: 1 })) });
    const [delivery, vitrine, mixed] = await Promise.all([quote([ids.delivery]), quote([ids.vitrine]), quote([ids.delivery, ids.vitrine])]);
    expect((delivery.data as { channel: string }).channel).toBe("delivery");
    expect((vitrine.data as { channel: string }).channel).toBe("retirada");
    expect((mixed.data as { channel: string }).channel).toBe("misto");
  });

  it("keeps order_channel internal", async () => {
    // Not in the generated types on purpose: anon cannot call it.
    const { error } = await (anon as unknown as { rpc: (fn: string, args: object) => Promise<{ error: unknown }> }).rpc(
      "order_channel",
      { p_lines: [] },
    );
    expect(error).not.toBeNull();
  });
});

// Stage 17 (AD-032): the product, not the category, says it is delivery.
describe.skipIf(!configured)("delivery product type (stage 17)", () => {
  it("shows a Delivery product of a vitrine category only in the delivery menu", async () => {
    const menu = (deliveryOnly: boolean) =>
      anon!
        .from("categories")
        .select("id, products(id)")
        .eq("id", deliveryProduct!.categoryId)
        .eq("products.delivery_only", deliveryOnly)
        .single();
    const [vitrine, delivery] = await Promise.all([menu(false), menu(true)]);
    expect(vitrine.data!.products.map((p) => p.id)).not.toContain(ids.delivery);
    expect(delivery.data!.products.map((p) => p.id)).toContain(ids.delivery);
  });

  it("refuses the flag on anything but a unit product", async () => {
    const { data: cake } = await service!.from("products").select("id").eq("type", "bolo_kg").limit(1).single();
    const { error } = await service!.from("products").update({ delivery_only: true }).eq("id", cake!.id);
    expect(error?.code).toBe("23514");
  });

  it("still treats an unflagged product of an old delivery category as delivery", async () => {
    const { data: category } = await service!
      .from("categories")
      .insert({ slug: `qa-old-delivery-${run}`, name: `QA old delivery ${run}`, kind: "delivery", active: true })
      .select("id")
      .single();
    const { data: product } = await service!
      .from("products")
      .insert({ slug: `qa-old-delivery-${run}`, name: `QA old ${run}`, category_id: category!.id, type: "vitrine", price_cents: 900 })
      .select("id")
      .single();
    try {
      const { data } = await anon!.rpc("quote_order", { p_store_id: ids.store, p_items: [{ product_id: product!.id, qty: 1 }] });
      expect((data as { channel: string }).channel).toBe("delivery");
    } finally {
      await service!.from("products").delete().eq("id", product!.id);
      await service!.from("categories").delete().eq("id", category!.id);
    }
  });
});
