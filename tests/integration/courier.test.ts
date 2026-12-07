// Stage 15 (AD-030) through the real API, without calling Juma: the rules of
// courier_call_begin, what only the service role may write, what the customer
// sees (D11) and the guard on the order. Juma itself: `npm run juma:check`.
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
// Juma ids are digits only (courier_calls.machine_id check); this one is fake.
const machineId = `9${parseInt(run, 16)}`;

let admin: Client;
let attendant: Client;
const users: string[] = [];
const codes: string[] = [];
const ids = { store: "", otherStore: "" };
let deliveryProduct: Awaited<ReturnType<typeof createDeliveryProduct>> | null = null;

type Order = { id: string; code: string; public_token: string };
type Begin = {
  call_id: string;
  external_id: string;
  order_code: string;
  store: { street: string; number: string; district: string; category_id: string };
  customer: { name: string; whatsapp: string };
  delivery: { street: string; number: string; complement: string | null; district: string; reference: string | null };
};

async function signedInAs(role: "admin" | "atendente", storeId: string | null): Promise<Client> {
  const email = `qa-courier-${role}-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await service!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const { error: staffError } = await service!
    .from("staff")
    .insert({ user_id: data.user.id, name: `QA entregador ${role}`, role, store_id: storeId });
  if (staffError) throw staffError;
  const client = createClient<Database>(url!, anonKey!, options);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return client;
}

function phone(n: number) {
  return `6792${run.replace(/\D/g, "").padEnd(3, "5").slice(0, 3)}${String(n).padStart(4, "0")}`;
}

// A delivery order at Estiva (set up for Juma), moved to `to` by the admin.
async function deliveryOrder(n: number, to: "novo" | "confirmado" | "pronto" = "pronto"): Promise<Order> {
  const { data, error } = await anon!.rpc("create_order", {
    p_store_id: ids.store,
    p_customer: {
      name: `QA entregador ${n}`,
      whatsapp: phone(n),
      fulfillment: "entrega",
      delivery_street: `Rua QA ${run}`,
      delivery_number: String(100 + n),
      delivery_complement: "Casa 2",
      delivery_district: "Centro",
      delivery_reference: "Portão verde",
    },
    p_items: [{ product_id: deliveryProduct!.productId, qty: 1 }],
  });
  if (error) throw error;
  const code = (data as { code: string }).code;
  codes.push(code);
  const { data: order } = await service!.from("orders").select("id, code, public_token").eq("code", code).single();
  if (to !== "novo") {
    const step = await admin.rpc("advance_order", { p_order_id: order!.id, p_from: "novo", p_to: "confirmado" });
    if (step.error) throw step.error;
  }
  if (to === "pronto") {
    const step = await admin.rpc("advance_order", { p_order_id: order!.id, p_from: "confirmado", p_to: "pronto" });
    if (step.error) throw step.error;
  }
  return order!;
}

function begin(client: Client, orderId: string, retryUncertain = false) {
  return client.rpc("courier_call_begin", { p_order_id: orderId, p_retry_uncertain: retryUncertain });
}

async function record(callId: string, patch: Record<string, Json>) {
  return service!.rpc("courier_call_record", { p_call_id: callId, p_patch: patch });
}

beforeAll(async () => {
  if (!configured) return;
  const [{ data: store }, { data: other }] = await Promise.all([
    service!.from("stores").select("id").eq("slug", "estiva").single(),
    service!.from("stores").select("id").eq("slug", "afonso-pena").single(),
  ]);
  ids.store = store!.id;
  ids.otherStore = other!.id;
  admin = await signedInAs("admin", null);
  attendant = await signedInAs("atendente", ids.otherStore);
  deliveryProduct = await createDeliveryProduct(service!, admin, ids.store, run);
});

afterAll(async () => {
  if (!configured) return;
  if (codes.length) {
    await service!.from("orders").update({ expires_at: new Date(Date.now() - 60000).toISOString() }).in("code", codes).eq("status", "novo");
    await service!.rpc("expire_orders");
    // courier_calls go with the order (on delete cascade).
    await service!.from("orders").delete().in("code", codes);
  }
  await deliveryProduct?.remove();
  for (const id of users) await service!.auth.admin.deleteUser(id);
});

describe.skipIf(!configured)("courier calls (stage 15)", () => {
  it("only calls for an order in pronto", async () => {
    const order = await deliveryOrder(1, "confirmado");
    const { error } = await begin(admin, order.id);
    expect(error?.code).toBe("CK020");
  });

  it("opens one call with the data from the database and refuses a second", async () => {
    const order = await deliveryOrder(2);
    const { data, error } = await begin(admin, order.id);
    expect(error).toBeNull();
    const payload = data as unknown as Begin;
    expect(payload.external_id).toBe(order.code);
    expect(payload.order_code).toBe(order.code);
    expect(payload.store.category_id).toBeTruthy();
    expect(payload.store.street).toBeTruthy();
    expect(payload.customer).toEqual({ name: "QA entregador 2", whatsapp: `55${phone(2)}` });
    expect(payload.delivery).toEqual({
      street: `Rua QA ${run}`,
      number: "102",
      complement: "Casa 2",
      district: "Centro",
      reference: "Portão verde",
    });

    const { data: row } = await service!.from("courier_calls").select("*").eq("id", payload.call_id).single();
    expect(row).toMatchObject({ state: "abrindo", attempt: 1, requested_by_name: "QA entregador admin", machine_id: null });

    const again = await begin(admin, order.id);
    expect(again.error?.code).toBe("CK054");
  });

  it("asks before calling again after an unknown result", async () => {
    const order = await deliveryOrder(3);
    const first = (await begin(admin, order.id)).data as unknown as Begin;
    expect((await record(first.call_id, { state: "incerta", error: "QA timeout" })).error).toBeNull();

    expect((await begin(admin, order.id)).error?.code).toBe("CK053");

    const { data, error } = await begin(admin, order.id, true);
    expect(error).toBeNull();
    const second = data as unknown as Begin;
    expect(second.external_id).toBe(`${order.code}-2`);
    const { data: rows } = await service!.from("courier_calls").select("attempt, state").eq("order_id", order.id).order("attempt");
    expect(rows).toEqual([
      { attempt: 1, state: "conferir" },
      { attempt: 2, state: "abrindo" },
    ]);
  });

  it("refuses orders that are not a Juma delivery or have no address fields", async () => {
    const own = await deliveryOrder(4);
    await service!.from("orders").update({ own_delivery: true }).eq("id", own.id);
    expect((await begin(admin, own.id)).error?.code).toBe("CK051");

    const pickup = await deliveryOrder(5);
    await service!.from("orders").update({ fulfillment: "retirada" }).eq("id", pickup.id);
    expect((await begin(admin, pickup.id)).error?.code).toBe("CK051");

    const noAddress = await deliveryOrder(6);
    await service!.from("orders").update({ delivery_street: null }).eq("id", noAddress.id);
    expect((await begin(admin, noAddress.id)).error?.code).toBe("CK057");
  });

  it("shows the customer only the stage and the link (D11)", async () => {
    const order = await deliveryOrder(7);
    const call = (await begin(admin, order.id)).data as unknown as Begin;

    const before = await anon!.rpc("get_order_courier", { p_code: order.code, p_token: order.public_token });
    expect(before.data).toBeNull();

    const opened = await record(call.call_id, {
      state: "ativa",
      machine_id: machineId,
      juma_status: "E",
      driver_name: "Motorista QA",
      driver_phone: "67999990000",
      vehicle_plate: "QAA0000",
      tracking_url: "https://rastreio.example/qa",
      accepted_at: new Date().toISOString(),
    });
    expect(opened.error).toBeNull();

    const { data, error } = await anon!.rpc("get_order_courier", { p_code: order.code, p_token: order.public_token });
    expect(error).toBeNull();
    expect(data).toEqual({ stage: "saiu", tracking_url: "https://rastreio.example/qa", updated_at: expect.any(String) });
    expect(JSON.stringify(data)).not.toMatch(/Motorista|67999990000|QAA0000/);

    const wrong = await anon!.rpc("get_order_courier", { p_code: order.code, p_token: "0".repeat(32) });
    expect(wrong.data).toBeNull();

    const check = await admin.rpc("courier_call_cancel_check", { p_call_id: call.call_id });
    expect(check.error).toBeNull();
    expect(check.data).toMatchObject({ state: "ativa", machine_id: machineId, accepted: true });

    // The order's address and store cannot change under an active call.
    const moved = await service!.from("orders").update({ delivery_number: "999" }).eq("id", order.id);
    expect(moved.error?.code).toBe("CK056");
    const otherStore = await service!.from("orders").update({ store_id: ids.otherStore }).eq("id", order.id);
    expect(otherStore.error?.code).toBe("CK056");

    // Finished: "entregue" without a link; the call is closed for good.
    expect((await record(call.call_id, { state: "finalizada", juma_status: "F", finished_at: new Date().toISOString() })).error).toBeNull();
    const done = await anon!.rpc("get_order_courier", { p_code: order.code, p_token: order.public_token });
    expect(done.data).toEqual({ stage: "entregue", tracking_url: null, updated_at: expect.any(String) });
    expect((await admin.rpc("courier_call_cancel_check", { p_call_id: call.call_id })).error?.code).toBe("CK055");
    expect((await record(call.call_id, { state: "ativa" })).error?.code).toBe("CK058");
    const free = await service!.from("orders").update({ delivery_number: "999" }).eq("id", order.id);
    expect(free.error).toBeNull();
  });

  it("keeps calls to the order's store and Juma data to the service role", async () => {
    const order = await deliveryOrder(8);
    expect((await begin(attendant, order.id)).error?.code).toBe("42501");
    const call = (await begin(admin, order.id)).data as unknown as Begin;

    const { data: seen } = await attendant.from("courier_calls").select("id").eq("order_id", order.id);
    expect(seen).toEqual([]);
    const { data: seenByAdmin } = await admin.from("courier_calls").select("id").eq("order_id", order.id);
    expect(seenByAdmin).toEqual([{ id: call.call_id }]);
    expect((await attendant.rpc("courier_call_cancel_check", { p_call_id: call.call_id })).error?.code).toBe("42501");

    const write = await admin.rpc("courier_call_record", { p_call_id: call.call_id, p_patch: { state: "cancelada" } });
    expect(write.error).not.toBeNull();
    const update = await admin.from("courier_calls").update({ driver_name: "x" }).eq("id", call.call_id).select("id");
    expect(update.error !== null || update.data?.length === 0).toBe(true);
    const insert = await admin.from("courier_calls").insert({
      order_id: order.id,
      store_id: ids.store,
      attempt: 9,
      external_id: `${order.code}-9`,
      requested_by_name: "x",
    });
    expect(insert.error).not.toBeNull();

    expect((await anon!.rpc("courier_call_begin", { p_order_id: order.id })).error).not.toBeNull();
    expect((await anon!.rpc("courier_call_record", { p_call_id: call.call_id, p_patch: {} })).error).not.toBeNull();
    const { data: anonRows } = await anon!.from("courier_calls").select("id").eq("order_id", order.id);
    expect(anonRows ?? []).toEqual([]);

    const { data: row } = await service!.from("courier_calls").select("state, driver_name").eq("id", call.call_id).single();
    expect(row).toEqual({ state: "abrindo", driver_name: null });
  });
});
