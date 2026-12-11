// Stage 20 acceptance through the real API (AD-036): a Natal product ordered
// for a date is a made-to-order order of its own. It needs no stock, never
// reserves nor returns any, keeps the product's lead time and does not mix
// with ready-now items or with cakes. Uses throwaway products only.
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

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = configured ? createClient<Database>(url!, serviceKey!, options) : null;
const anon = configured ? createClient<Database>(url!, anonKey!, options) : null;
const run = randomUUID().slice(0, 8);

const ids = { store: "", category: "", preorder: "", plain: "" };
let admin: SupabaseClient<Database>;
let adminId = "";
const codes: string[] = [];

function phone(n: number) {
  return `6793${run.replace(/\D/g, "").padEnd(3, "6").slice(0, 3)}${String(n).padStart(4, "0")}`;
}

// 15:00 in Campo Grande (UTC-4) three days ahead, moved off Sunday (the Estiva
// store closes at noon then).
function scheduledAt(): string {
  const local = new Date(Date.now() - 4 * 3600_000 + 3 * 86400_000);
  if (local.getUTCDay() === 0) local.setUTCDate(local.getUTCDate() + 1);
  return `${local.toISOString().slice(0, 10)}T15:00:00-04:00`;
}

type Item = { product_id: string; qty: number; preorder?: true };

function checkout(n: number, items: Item[], scheduledFor: string | null = scheduledAt(), fulfillment = "retirada") {
  return anon!.rpc("create_checkout", {
    p_customer: {
      name: `QA encomenda natal ${n}`,
      whatsapp: phone(n),
      ...(fulfillment === "entrega" ? { delivery_street: `Rua QA ${run}`, delivery_number: "25", delivery_district: "Centro" } : {}),
    },
    p_parts: [{ store_id: ids.store, items, fulfillment, scheduled_for: scheduledFor }],
  });
}

async function placed(result: Awaited<ReturnType<typeof checkout>>) {
  expect(result.error).toBeNull();
  const code = (result.data as { orders: { code: string }[] }).orders[0].code;
  codes.push(code);
  const { data } = await service!
    .from("orders")
    .select("id, has_made_to_order, seasonal_preorder, own_delivery, delivery_fee_cents, subtotal_cents, order_items(preorder)")
    .eq("code", code)
    .single();
  return data!;
}

async function stockOf(productId: string) {
  const { data } = await service!.from("stock").select("quantity").eq("product_id", productId).eq("store_id", ids.store).maybeSingle();
  return data?.quantity ?? 0;
}

beforeAll(async () => {
  if (!configured) return;
  const [{ data: store }, { data: category }] = await Promise.all([
    service!.from("stores").select("id").eq("slug", "estiva").single(),
    service!.from("categories").select("id").eq("kind", "vitrine").order("sort").limit(1).single(),
  ]);
  ids.store = store!.id;
  ids.category = category!.id;

  // Seasonal products with no stock anywhere. Like the stage 18 test, they show
  // on /natal while the test runs (an inactive product cannot be ordered).
  const { data: products, error } = await service!
    .from("products")
    .insert([
      { slug: `qa-encomenda-${run}`, name: `QA chocotone encomenda ${run}`, category_id: ids.category, type: "vitrine", seasonal: true, preorder: true, lead_time_hours: 24, price_cents: 9990 },
      { slug: `qa-sem-encomenda-${run}`, name: `QA chocotone pronto ${run}`, category_id: ids.category, type: "vitrine", seasonal: true, preorder: false, price_cents: 8990 },
    // Columns missing from a row take the table default, not null.
    ], { defaultToNull: false })
    .select("id, slug");
  if (error) throw error;
  ids.preorder = products.find((p) => p.slug.startsWith("qa-encomenda"))!.id;
  ids.plain = products.find((p) => p.slug.startsWith("qa-sem-encomenda"))!.id;

  // The ready-now product needs stock, or the mix test stops at "out of stock"
  // before the mixing rule. Stock only changes through set_stock (as admin).
  const email = `qa-natal-preorder-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data: user, error: userError } = await service!.auth.admin.createUser({ email, password, email_confirm: true });
  if (userError) throw userError;
  adminId = user.user.id;
  await service!.from("staff").insert({ user_id: adminId, name: "QA encomenda natal", role: "admin" });
  admin = createClient<Database>(url!, anonKey!, options);
  await admin.auth.signInWithPassword({ email, password });
  const { error: stockError } = await admin.rpc("set_stock", { p_product_id: ids.plain, p_store_id: ids.store, p_quantity: 5 });
  if (stockError) throw stockError;
});

afterAll(async () => {
  if (!configured) return;
  if (codes.length) {
    await service!.from("orders").update({ expires_at: new Date(Date.now() - 60000).toISOString() }).in("code", codes).eq("status", "novo");
    await service!.rpc("expire_orders");
    await service!.from("orders").delete().in("code", codes);
  }
  await service!.from("products").delete().in("id", [ids.preorder, ids.plain].filter(Boolean));
  if (adminId) await service!.auth.admin.deleteUser(adminId);
});

describe.skipIf(!configured)("Natal preorders (stage 20)", () => {
  it("prices a preorder of a sold-out product as made-to-order", async () => {
    const { data, error } = await anon!.rpc("quote_order", {
      p_store_id: ids.store,
      p_items: [{ product_id: ids.preorder, qty: 2, preorder: true }],
    });
    expect(error).toBeNull();
    const quote = data as { has_made_to_order: boolean; subtotal_cents: number; lines: { problem: string | null }[] };
    expect(quote.lines[0].problem).toBeNull();
    expect(quote).toMatchObject({ has_made_to_order: true, subtotal_cents: 19980 });
  });

  it("takes a preorder for pickup without stock and leaves the stock alone", async () => {
    const order = await placed(await checkout(1, [{ product_id: ids.preorder, qty: 2, preorder: true }]));
    expect(order).toMatchObject({ has_made_to_order: true, seasonal_preorder: true, subtotal_cents: 19980 });
    expect(order.order_items.every((item) => item.preorder)).toBe(true);
    expect(await stockOf(ids.preorder)).toBe(0);
  });

  it("delivers a preorder by Juma, not by the store car", async () => {
    const order = await placed(await checkout(2, [{ product_id: ids.preorder, qty: 1, preorder: true }], scheduledAt(), "entrega"));
    expect(order).toMatchObject({ seasonal_preorder: true, own_delivery: false });
  });

  it("keeps the product's lead time", async () => {
    const soon = new Date(Date.now() + 2 * 3600_000).toISOString();
    const result = await checkout(3, [{ product_id: ids.preorder, qty: 1, preorder: true }], soon);
    expect(result.error?.code).toBe("CK013");
  });

  it("does not mix with ready-now items in one order", async () => {
    const result = await checkout(4, [
      { product_id: ids.preorder, qty: 1, preorder: true },
      { product_id: ids.plain, qty: 1 },
    ]);
    expect(result.error).toMatchObject({ code: "CK017", details: "separar" });
  });

  it("refuses a product that does not take preorders", async () => {
    const result = await checkout(5, [{ product_id: ids.plain, qty: 1, preorder: true }]);
    expect(result.error?.code).toBe("CK015");
    const { error } = await service!.from("products").update({ preorder: true, seasonal: false }).eq("id", ids.plain);
    expect(error?.code).toBe("23514");
  });

  it("returns no stock when it expires", async () => {
    await service!.from("orders").update({ expires_at: new Date(Date.now() - 60000).toISOString() }).in("code", codes).eq("status", "novo");
    await service!.rpc("expire_orders");
    expect(await stockOf(ids.preorder)).toBe(0);
    const { data: orders } = await service!.from("orders").select("id").in("code", codes);
    const { count } = await service!
      .from("stock_movements")
      .select("id", { count: "exact", head: true })
      .in("order_id", orders!.map((o) => o.id));
    expect(count).toBe(0);
  });
});
