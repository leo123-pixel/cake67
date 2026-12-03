// Stage 14 (AD-023) through the real API: a cart with ready-now and
// made-to-order items becomes two linked orders in one call, the made-to-order
// delivery uses the store's own fee table, and two parts of the same store
// pay in one link. InfinitePay itself is not called here.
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
type Settings = {
  base_km: number;
  base_cents: number;
  km_cents: number;
  max_km: number;
};
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = configured ? createClient<Database>(url!, serviceKey!, options) : null;
const anon = configured ? createClient<Database>(url!, anonKey!, options) : null;
const run = randomUUID().slice(0, 8);

let admin: Client;
let adminId = "";
const ids = { own: "", other: "", category: "", cake: "" };
let fees: Settings;
let ownHandle: string | null = null;
const createdHandle = `qa-${run}`;
const orderIds = new Set<string>();
const quotes: string[] = [];
let deliveryProduct: Awaited<ReturnType<typeof createDeliveryProduct>> | null = null;

const address = {
  delivery_street: `Rua QA ${run}`,
  delivery_number: "14",
  delivery_district: "Centro",
};

function phone(n: number) {
  return `6793${run.replace(/\D/g, "").padEnd(4, "7").slice(0, 3)}${String(n).padStart(4, "0")}`;
}

// A weekday at 14:00 in Campo Grande, at least four days ahead.
function weekdayAfternoon() {
  const day = new Date(Date.now() + 4 * 86400000);
  while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  return `${day.toISOString().slice(0, 10)}T14:00:00-04:00`;
}

async function quote(storeId: string, km: number, feeCents = 1500) {
  const { data, error } = await service!
    .from("delivery_quotes")
    .insert({
      store_id: storeId,
      address_key: `qa-${run}`,
      street: address.delivery_street,
      number: address.delivery_number,
      district: address.delivery_district,
      status: "ok",
      fee_cents: feeCents,
      km,
    })
    .select("id")
    .single();
  if (error) throw error;
  quotes.push(data.id);
  return data.id;
}

function cakeItems() {
  return [{ product_id: ids.cake, qty: 1, weight_kg: 2, format: "Redondo" }];
}

function checkout(n: number, parts: Json[], customer: Record<string, Json> = address) {
  return anon!.rpc("create_checkout", {
    p_customer: { name: `QA checkout ${n}`, whatsapp: phone(n), ...customer },
    p_parts: parts,
  });
}

async function ordersOf(n: number) {
  const { data } = await service!
    .from("orders")
    .select("*")
    .eq("customer_whatsapp", `55${phone(n)}`)
    .order("code");
  for (const row of data ?? []) orderIds.add(row.id);
  return data ?? [];
}

function expectedFee(km: number) {
  if (km > fees.max_km) return null;
  if (km <= fees.base_km) return fees.base_cents;
  return fees.base_cents + Math.ceil(Math.round((km - fees.base_km) * 100) / 100) * fees.km_cents;
}

beforeAll(async () => {
  if (!configured) return;
  const { data: settings } = await service!
    .from("settings")
    .select("own_delivery_store_id, own_delivery_base_km, own_delivery_base_cents, own_delivery_km_cents, own_delivery_max_km")
    .eq("id", 1)
    .single();
  if (!settings?.own_delivery_store_id) throw new Error("settings.own_delivery_store_id is not set");
  ids.own = settings.own_delivery_store_id;
  fees = {
    base_km: Number(settings.own_delivery_base_km),
    base_cents: settings.own_delivery_base_cents,
    km_cents: settings.own_delivery_km_cents,
    max_km: Number(settings.own_delivery_max_km),
  };
  const { data: stores } = await service!.from("stores").select("id, payment_handle").eq("active", true);
  ids.other = stores!.find((store) => store.id !== ids.own)!.id;
  ownHandle = stores!.find((store) => store.id === ids.own)!.payment_handle;
  // Only when the store has no account yet; begin_online_payment never calls InfinitePay.
  if (!ownHandle) await service!.from("stores").update({ payment_handle: createdHandle }).eq("id", ids.own);

  const email = `qa-split-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await service!.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  adminId = data.user.id;
  await service!.from("staff").insert({ user_id: adminId, name: "QA checkout", role: "admin" });
  admin = createClient<Database>(url!, anonKey!, options);
  await admin.auth.signInWithPassword({ email, password });
  deliveryProduct = await createDeliveryProduct(service!, admin, ids.own, run);

  const { data: category, error: categoryError } = await service!
    .from("categories")
    .insert({
      slug: `qa-encomenda-${run}`,
      name: `QA encomenda ${run}`,
      kind: "encomenda",
      active: true,
    })
    .select("id")
    .single();
  if (categoryError) throw categoryError;
  ids.category = category.id;
  const { data: cake, error: cakeError } = await service!
    .from("products")
    .insert({
      slug: `qa-bolo-${run}`,
      name: `QA bolo ${run}`,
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
  for (const n of [1, 2, 3, 4, 5]) await ordersOf(n);
  if (orderIds.size)
    await service!
      .from("orders")
      .delete()
      .in("id", [...orderIds]);
  if (quotes.length) await service!.from("delivery_quotes").delete().in("id", quotes);
  if (!ownHandle) await service!.from("stores").update({ payment_handle: null }).eq("id", ids.own);
  await deliveryProduct?.remove();
  if (ids.cake) await service!.from("products").delete().eq("id", ids.cake);
  if (ids.category) await service!.from("categories").delete().eq("id", ids.category);
  await service!.auth.admin.deleteUser(adminId);
});

describe.skipIf(!configured)("split checkout (stage 14)", () => {
  it("keeps the fee table and the order function on the server", async () => {
    for (const km of [3.9, 4.1, 7, 7.1]) {
      const { data, error } = await service!.rpc("own_delivery_fee", {
        p_km: km,
      });
      expect(error).toBeNull();
      expect(data).toBe(expectedFee(km));
    }
    expect((await anon!.rpc("own_delivery_fee", { p_km: 3 })).error?.code).toBe("42501");
  });

  it("creates two linked orders, with the store's own delivery for the cake", async () => {
    const quoteId = await quote(ids.own, 5.2);
    const scheduled = weekdayAfternoon();
    const { data, error } = await checkout(1, [
      {
        store_id: ids.own,
        fulfillment: "entrega",
        delivery_quote_id: quoteId,
        items: [{ product_id: deliveryProduct!.productId, qty: 2 }],
      },
      {
        store_id: ids.own,
        fulfillment: "entrega",
        delivery_quote_id: quoteId,
        scheduled_for: scheduled,
        items: cakeItems(),
      },
    ]);
    expect(error).toBeNull();
    expect((data as { orders: unknown[] }).orders).toHaveLength(2);

    const rows = await ordersOf(1);
    expect(rows).toHaveLength(2);
    const ready = rows.find((row) => !row.has_made_to_order)!;
    const made = rows.find((row) => row.has_made_to_order)!;
    expect(ready.checkout_id).toBe(made.checkout_id);
    expect(ready).toMatchObject({
      own_delivery: false,
      delivery_fee_cents: 1500,
      scheduled_for: null,
    });
    expect(made).toMatchObject({
      own_delivery: true,
      delivery_fee_cents: expectedFee(5.2),
    });
    expect(Number(made.delivery_km)).toBe(5.2);

    const { data: page } = await anon!.rpc("get_order_public", {
      p_code: ready.code,
      p_token: ready.public_token,
    });
    const linked = (page as { linked: { code: string; has_made_to_order: boolean }[] }).linked;
    expect(linked).toEqual([expect.objectContaining({ code: made.code, has_made_to_order: true })]);
  });

  it("pays both parts of one store in one link and settles both", async () => {
    const [first, second] = await ordersOf(1);
    const { data: begin, error } = await service!.rpc("begin_online_payment", {
      p_code: second.code,
      p_token: second.public_token,
    });
    expect(error).toBeNull();
    const started = begin as {
      order_id: string;
      codes: string[];
      amount_cents: number;
    };
    expect(started.order_id).toBe(first.id);
    expect(started.codes).toEqual([first.code, second.code]);
    expect(started.amount_cents).toBe(first.total_cents + second.total_cents);

    const { data: settled } = await service!.rpc("settle_online_payment", {
      p_order_id: first.id,
      p_transaction_nsu: `nsu-split-${run}`,
      p_invoice_slug: "qa-slug",
      p_amount_cents: started.amount_cents,
      p_paid_amount_cents: started.amount_cents,
      p_installments: 1,
      p_capture_method: "pix",
      p_receipt_url: "https://recibo.infinitepay.io/qa",
    });
    expect(settled).toMatchObject({ action: "ok" });
    const [lead, member] = await ordersOf(1);
    expect(lead).toMatchObject({
      payment_status: "pago",
      paid_amount_cents: first.total_cents,
      payment_lead_id: first.id,
    });
    expect(member).toMatchObject({
      payment_status: "pago",
      paid_amount_cents: second.total_cents,
      payment_lead_id: first.id,
    });
  });

  it("delivers the cake only from the store with the car", async () => {
    const quoteId = await quote(ids.other, 3);
    const { error } = await checkout(2, [
      {
        store_id: ids.other,
        fulfillment: "entrega",
        delivery_quote_id: quoteId,
        scheduled_for: weekdayAfternoon(),
        items: cakeItems(),
      },
    ]);
    expect(error).toMatchObject({ code: "CK018", hint: "part:0" });
    expect(await ordersOf(2)).toHaveLength(0);
  });

  it("keeps made-to-order orders out of a store that does not take them", async () => {
    // The site reads the flag with the anon key.
    const { data: stores, error: readError } = await anon!.from("stores").select("id, accepts_made_to_order");
    expect(readError).toBeNull();
    // Loja 3 (Jeribá) in the project; otherwise one store is unmarked for the test.
    let target = stores?.find((store) => !store.accepts_made_to_order)?.id;
    const flipped = target ? null : ids.other;
    if (flipped) {
      await service!.from("stores").update({ accepts_made_to_order: false }).eq("id", flipped);
      target = flipped;
    }
    try {
      // The made-to-order order of the first test, moved to that store (as the panel would).
      const made = (await ordersOf(1)).find((row) => row.has_made_to_order)!;
      const { error } = await service!.from("orders").update({ store_id: target }).eq("id", made.id);
      expect(error).toMatchObject({ code: "CK019" });
      expect((await ordersOf(1)).find((row) => row.id === made.id)?.store_id).toBe(ids.own);
    } finally {
      if (flipped) await service!.from("stores").update({ accepts_made_to_order: true }).eq("id", flipped);
    }
  });

  it("leaves the fee a combinar beyond the limit, without online payment", async () => {
    const quoteId = await quote(ids.own, fees.max_km + 1.2);
    const { error } = await checkout(3, [
      {
        store_id: ids.own,
        fulfillment: "entrega",
        delivery_quote_id: quoteId,
        scheduled_for: weekdayAfternoon(),
        items: cakeItems(),
      },
    ]);
    expect(error).toBeNull();
    const [made] = await ordersOf(3);
    expect(made).toMatchObject({
      own_delivery: true,
      delivery_fee_cents: null,
    });
    const refused = await service!.rpc("begin_online_payment", {
      p_code: made.code,
      p_token: made.public_token,
    });
    expect(refused.error?.code).toBe("CK045");
  });

  it("refuses mixed parts and creates nothing when the second part fails", async () => {
    const mixed = await checkout(4, [
      {
        store_id: ids.own,
        fulfillment: "retirada",
        scheduled_for: weekdayAfternoon(),
        items: [...cakeItems(), { product_id: deliveryProduct!.productId, qty: 1 }],
      },
    ]);
    expect(mixed.error?.code).toBe("CK017");

    const late = await checkout(5, [
      {
        store_id: ids.own,
        fulfillment: "entrega",
        delivery_quote_id: await quote(ids.own, 2),
        items: [{ product_id: deliveryProduct!.productId, qty: 1 }],
      },
      {
        store_id: ids.own,
        fulfillment: "retirada",
        scheduled_for: new Date().toISOString(),
        items: cakeItems(),
      },
    ]);
    expect(late.error).toMatchObject({ code: "CK013", hint: "part:1" });
    expect(await ordersOf(5)).toHaveLength(0);
  });
});
