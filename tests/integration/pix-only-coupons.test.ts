// Stage 22 (AD-038) through the real API: a Pix-only coupon keeps the order
// total whole and waits in pix_discount_cents; the payment link carries the
// Pix percentage; Pix moves the discount InfinitePay took into the order, the
// card releases the coupon, and Pix at the full price goes to "conferir".
// InfinitePay itself is not called here (see README, Pagamentos).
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
const tag = run.toUpperCase().replace(/[^A-Z0-9]/g, "");

let admin: Client;
let adminId = "";
const ids = { store: "", product: "" };
let price = 0;
let originalStock = 0;
let originalHandle: string | null = null;
const codes: string[] = [];
const couponIds: string[] = [];

function phone(n: number) {
  return `6793${run.replace(/\D/g, "").padEnd(3, "5").slice(0, 3)}${String(n).padStart(4, "0")}`;
}

async function coupon(suffix: string, row: Omit<Database["public"]["Tables"]["coupons"]["Insert"], "code">) {
  const code = `QX${tag}${suffix}`;
  const { data, error } = await admin.from("coupons").insert({ code, ...row }).select("id").single();
  if (error) throw error;
  couponIds.push(data.id);
  return code;
}

async function order(n: number, couponCode: string) {
  const { data, error } = await anon!.rpc("create_checkout", {
    p_customer: { name: `QA cupom Pix ${n}`, whatsapp: phone(n), coupon_code: couponCode },
    p_parts: [{ store_id: ids.store, fulfillment: "retirada", items: [{ product_id: ids.product, qty: 1 }] }],
  });
  expect(error).toBeNull();
  const code = (data as { orders: { code: string }[] }).orders[0].code;
  codes.push(code);
  const { data: row } = await service!.from("orders").select("*").eq("code", code).single();
  return row!;
}

async function begin(row: { code: string; public_token: string }) {
  const { data, error } = await service!.rpc("begin_online_payment", { p_code: row.code, p_token: row.public_token });
  expect(error).toBeNull();
  return data as { amount_cents: number; pix_discount_percent: number | null };
}

function settle(orderId: string, nsu: string, amount: number, paid: number, method: "pix" | "credit_card") {
  return service!.rpc("settle_online_payment", {
    p_order_id: orderId,
    p_transaction_nsu: nsu,
    p_invoice_slug: "qa-slug",
    p_amount_cents: amount,
    p_paid_amount_cents: paid,
    p_installments: 1,
    p_capture_method: method,
    p_receipt_url: "https://recibo.infinitepay.io/qa",
  });
}

async function reload(id: string) {
  const { data } = await service!.from("orders").select("*").eq("id", id).single();
  return data!;
}

beforeAll(async () => {
  if (!configured) return;
  const [{ data: store }, { data: product }] = await Promise.all([
    service!.from("stores").select("id, payment_handle").eq("slug", "estiva").single(),
    service!.from("products").select("id, price_cents").eq("slug", "crunch-cake").single(),
  ]);
  ids.store = store!.id;
  ids.product = product!.id;
  price = product!.price_cents;
  originalHandle = store!.payment_handle;
  // No key exists for this handle: the live site keeps showing WhatsApp.
  await service!.from("stores").update({ payment_handle: `qa-${run}` }).eq("id", ids.store);
  const { data: stock } = await service!.from("stock").select("quantity").eq("product_id", ids.product).eq("store_id", ids.store).single();
  originalStock = stock!.quantity;

  const email = `qa-pix-coupon-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await service!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  adminId = data.user.id;
  await service!.from("staff").insert({ user_id: adminId, name: "QA cupom Pix", role: "admin" });
  admin = createClient<Database>(url!, anonKey!, options);
  await admin.auth.signInWithPassword({ email, password });
  await admin.rpc("set_stock", { p_product_id: ids.product, p_store_id: ids.store, p_quantity: 20 });
});

afterAll(async () => {
  if (!configured) return;
  // By code: an order paid with card no longer points to its coupon.
  if (codes.length) await service!.from("orders").delete().in("code", codes);
  if (couponIds.length) await service!.from("coupons").delete().in("id", couponIds);
  await service!.from("stores").update({ payment_handle: originalHandle }).eq("id", ids.store);
  await admin.rpc("set_stock", { p_product_id: ids.product, p_store_id: ids.store, p_quantity: originalStock });
  await service!.auth.admin.deleteUser(adminId);
});

describe.skipIf(!configured)("Pix-only coupons (stage 22)", () => {
  it("previews as Pix-only and keeps the total whole", async () => {
    const code = await coupon("A", { kind: "percentual", value: 10, channels: ["vitrine"], pix_only: true });
    const { data } = await anon!.rpc("quote_coupon", {
      p_code: code,
      p_parts: [{ store_id: ids.store, fulfillment: "retirada", items: [{ product_id: ids.product, qty: 1 }] }],
    });
    expect(data).toMatchObject({ problem: null, pix_only: true, parts: [Math.round(price / 10)] });

    const row = await order(1, code);
    expect(row).toMatchObject({ discount_cents: 0, pix_discount_cents: Math.round(price / 10), total_cents: price, coupon_code: code });

    const { data: page } = await anon!.rpc("get_order_public", { p_code: row.code, p_token: row.public_token });
    expect(page).toMatchObject({ pix_discount_cents: Math.round(price / 10) });
  });

  it("gives the discount InfinitePay took when Pix is paid", async () => {
    const code = await coupon("B", { kind: "percentual", value: 10, channels: ["vitrine"], pix_only: true });
    const row = await order(2, code);
    const link = await begin(row);
    expect(link.amount_cents).toBe(price);
    expect(Number(link.pix_discount_percent)).toBe(10);

    const charged = Math.round(price * 0.9);
    const { data } = await settle(row.id, `nsu-${run}-b`, price, charged, "pix");
    expect(data).toMatchObject({ action: "ok" });
    expect(await reload(row.id)).toMatchObject({
      payment_status: "pago",
      discount_cents: price - charged,
      pix_discount_cents: 0,
      total_cents: charged,
      amount_cents: charged,
      paid_amount_cents: charged,
      coupon_code: code,
    });
  });

  it("releases the coupon when the card is used", async () => {
    const code = await coupon("C", { kind: "percentual", value: 10, channels: ["vitrine"], pix_only: true, max_uses: 1 });
    const row = await order(3, code);
    await begin(row);
    const { data } = await settle(row.id, `nsu-${run}-c`, price, price, "credit_card");
    expect(data).toMatchObject({ action: "ok" });
    expect(await reload(row.id)).toMatchObject({
      payment_status: "pago",
      discount_cents: 0,
      pix_discount_cents: 0,
      total_cents: price,
      coupon_id: null,
      coupon_code: null,
    });

    // The single use went back: the next customer can use it.
    const next = await order(4, code);
    expect(next.pix_discount_cents).toBe(Math.round(price / 10));
  });

  it("sends Pix at the full price to conferir", async () => {
    const code = await coupon("D", { kind: "percentual", value: 10, channels: ["vitrine"], pix_only: true });
    const row = await order(5, code);
    await begin(row);
    const { data } = await settle(row.id, `nsu-${run}-d`, price, price, "pix");
    expect(data).toMatchObject({ action: "review" });
    const after = await reload(row.id);
    expect(after.payment_status).toBe("conferir");
    expect(after.payment_note).toContain(`sem o desconto do cupom ${code}`);
  });

  it("keeps an ordinary coupon as it was", async () => {
    const code = await coupon("E", { kind: "percentual", value: 10, channels: ["vitrine"] });
    const row = await order(6, code);
    expect(row).toMatchObject({ discount_cents: Math.round(price / 10), pix_discount_cents: 0, total_cents: price - Math.round(price / 10) });
    expect((await begin(row)).pix_discount_percent).toBeNull();
  });
});
