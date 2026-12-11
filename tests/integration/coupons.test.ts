// Stage 21 (AD-037) through the real API: the admin creates coupons, the
// checkout previews them as anon, create_checkout applies them only over the
// products (never the delivery fee), spreads a fixed value over the two parts
// of a split checkout as one use, and refuses a coupon past its limit without
// leaving orders behind.
import { existsSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database, Json } from "@/lib/database.types";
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
const tag = run.toUpperCase().replace(/[^A-Z0-9]/g, "");

let admin: Client;
let adminId = "";
const ids = { store: "", category: "", cake: "" };
const couponIds: string[] = [];
const quotes: string[] = [];
let deliveryProduct: Awaited<ReturnType<typeof createDeliveryProduct>> | null = null;

const address = { delivery_street: `Rua QA ${run}`, delivery_number: "21", delivery_district: "Centro" };

function phone(n: number) {
  const digits = `6792${run.replace(/\D/g, "").padEnd(3, "3").slice(0, 3)}${String(n).padStart(4, "0")}`;
  return digits;
}

function weekdayAfternoon() {
  const day = new Date(Date.now() + 4 * 86400000);
  while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  return `${day.toISOString().slice(0, 10)}T14:00:00-04:00`;
}

async function quote(feeCents: number) {
  const { data, error } = await service!
    .from("delivery_quotes")
    .insert({
      store_id: ids.store,
      address_key: `qa-${run}`,
      street: address.delivery_street,
      number: address.delivery_number,
      district: address.delivery_district,
      status: "ok",
      fee_cents: feeCents,
      km: 3,
    })
    .select("id")
    .single();
  if (error) throw error;
  quotes.push(data.id);
  return data.id;
}

async function coupon(suffix: string, row: Omit<Database["public"]["Tables"]["coupons"]["Insert"], "code">) {
  const code = `QA${tag}${suffix}`;
  const { data, error } = await admin.from("coupons").insert({ code, ...row }).select("id").single();
  if (error) throw error;
  couponIds.push(data.id);
  return code;
}

function deliveryPart(quoteId: string, qty: number): Json {
  return { store_id: ids.store, fulfillment: "entrega", delivery_quote_id: quoteId, items: [{ product_id: deliveryProduct!.productId, qty }] };
}

function cakePart(): Json {
  return {
    store_id: ids.store,
    fulfillment: "retirada",
    scheduled_for: weekdayAfternoon(),
    items: [{ product_id: ids.cake, qty: 1, weight_kg: 2, format: "Redondo" }],
  };
}

function checkout(n: number, code: string, parts: Json[]) {
  return anon!.rpc("create_checkout", {
    p_customer: { name: `QA cupom ${n}`, whatsapp: phone(n), coupon_code: code, ...address },
    p_parts: parts,
  });
}

// By the codes create_checkout returned: the test phones share a small number
// space with other files, so a phone may also match another file's order.
async function ordersOf(result: Awaited<ReturnType<typeof checkout>>) {
  const codes = ((result.data as { orders?: { code: string }[] } | null)?.orders ?? []).map((order) => order.code);
  const { data } = await service!.from("orders").select("*").in("code", codes).order("code");
  return data ?? [];
}

beforeAll(async () => {
  if (!configured) return;
  const { data: stores } = await service!.from("stores").select("id").eq("active", true).eq("accepts_made_to_order", true).limit(1);
  ids.store = stores![0].id;

  const email = `qa-coupons-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await service!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  adminId = data.user.id;
  await service!.from("staff").insert({ user_id: adminId, name: "QA cupons", role: "admin" });
  admin = createClient<Database>(url!, anonKey!, options);
  await admin.auth.signInWithPassword({ email, password });
  deliveryProduct = await createDeliveryProduct(service!, admin, ids.store, `cupom-${run}`);

  const { data: category, error: categoryError } = await service!
    .from("categories")
    .insert({ slug: `qa-cupom-${run}`, name: `QA cupom ${run}`, kind: "encomenda", active: true })
    .select("id")
    .single();
  if (categoryError) throw categoryError;
  ids.category = category.id;
  const { data: cake, error: cakeError } = await service!
    .from("products")
    .insert({
      slug: `qa-bolo-cupom-${run}`,
      name: `QA bolo cupom ${run}`,
      category_id: category.id,
      type: "bolo_kg",
      price_cents: 10000,
      lead_time_hours: 48,
      weights_kg: [1, 2],
      formats: ["Redondo"],
    })
    .select("id")
    .single();
  if (cakeError) throw cakeError;
  ids.cake = cake.id;
});

afterAll(async () => {
  if (!configured) return;
  // Every order this file places carries one of its coupons.
  if (couponIds.length) await service!.from("orders").delete().in("coupon_id", couponIds);
  if (couponIds.length) await service!.from("coupons").delete().in("id", couponIds);
  if (quotes.length) await service!.from("delivery_quotes").delete().in("id", quotes);
  await deliveryProduct?.remove();
  if (ids.cake) await service!.from("products").delete().eq("id", ids.cake);
  if (ids.category) await service!.from("categories").delete().eq("id", ids.category);
  await service!.auth.admin.deleteUser(adminId);
});

describe.skipIf(!configured)("discount coupons (stage 21)", () => {
  it("keeps coupons away from anon and previews the discount", async () => {
    const code = await coupon("P", { kind: "percentual", value: 10, channels: ["delivery"] });
    const { data: rows } = await anon!.from("coupons").select("*");
    expect(rows ?? []).toHaveLength(0);

    const quoteId = await quote(1500);
    const { data, error } = await anon!.rpc("quote_coupon", { p_code: code.toLowerCase(), p_parts: [deliveryPart(quoteId, 2)] });
    expect(error).toBeNull();
    expect(data).toMatchObject({ problem: null, discount_cents: 300, parts: [300] });

    const { data: unknown } = await anon!.rpc("quote_coupon", { p_code: `NO${tag}`, p_parts: [deliveryPart(quoteId, 2)] });
    expect(unknown).toMatchObject({ problem: "invalido" });
  });

  it("discounts the products and never the delivery fee", async () => {
    const code = await coupon("C", { kind: "percentual", value: 100, channels: ["delivery"] });
    const result = await checkout(1, code, [deliveryPart(await quote(1500), 2)]);
    expect(result.error).toBeNull();
    const [order] = await ordersOf(result);
    expect(order).toMatchObject({
      subtotal_cents: 3000,
      discount_cents: 3000,
      delivery_fee_cents: 1500,
      total_cents: 1500,
      coupon_code: code,
    });
  });

  it("spreads a fixed value over a split checkout as one use, then refuses the next", async () => {
    const code = await coupon("F", { kind: "valor", value: 5000, channels: ["delivery", "encomenda"], max_uses: 1 });
    const result = await checkout(2, code, [deliveryPart(await quote(1500), 1), cakePart()]);
    expect(result.error).toBeNull();
    const rows = await ordersOf(result);
    expect(rows).toHaveLength(2);
    const ready = rows.find((row) => !row.has_made_to_order)!;
    const made = rows.find((row) => row.has_made_to_order)!;
    expect(ready.discount_cents + made.discount_cents).toBe(5000);
    expect(ready.discount_cents).toBe(Math.round((5000 * 1500) / (1500 + 20000)));
    expect(ready.total_cents).toBe(1500 - ready.discount_cents + 1500);

    const second = await checkout(3, code, [deliveryPart(await quote(1500), 1)]);
    expect(second.error).toMatchObject({ code: "CK020", details: "esgotado", hint: "coupon" });
    const { count } = await service!.from("orders").select("id", { count: "exact", head: true }).eq("coupon_code", code);
    expect(count).toBe(2);
  });
});
