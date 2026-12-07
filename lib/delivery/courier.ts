import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CANCEL_BEFORE_ACCEPT,
  CANCEL_REASONS,
  cancelReasonLabel,
  driverCancelReopens,
  isAccepted,
  ORDER_CANCELLED_REASON,
  REDISTRIBUTING,
  stateForStatus,
  type CourierCallState,
} from "./courier-status";
import {
  cancelDelivery,
  getDeliveryDetails,
  getDeliveryStatus,
  getTrackingLink,
  openDelivery,
  readMachineConfig,
  readPaymentMethod,
  type Details,
  type MachineConfig,
  type PaymentMethod,
  type StatusResult,
  type StatusWebhook,
} from "./machine";

// GET /status is for the central's manager only: an "empresa" login gets 67
// (63 is the same refusal in other words). The details carry the status (D15).
function centralOnly(error: string): boolean {
  return /^(63|67):/.test(error);
}

// Stage 15 (AD-030). The rules live in the database (courier_call_begin and
// courier_call_cancel_check run with the staff session); this file only talks
// to Juma and records the answer with the service role (courier_call_record).

type Client = SupabaseClient<Database>;
type CallRow = Database["public"]["Tables"]["courier_calls"]["Row"];

// Spec 15, D8: at most one round of questions to Juma per call every 30 s.
export const REFRESH_INTERVAL_MS = 30_000;

export type CourierSetup = { ok: true; config: MachineConfig; paymentMethod: PaymentMethod } | { ok: false; problem: string };

export function courierSetup(): CourierSetup {
  const config = readMachineConfig();
  if (!config) return { ok: false, problem: "As chaves da Juma não estão configuradas no servidor." };
  const paymentMethod = readPaymentMethod();
  if (!paymentMethod) {
    return { ok: false, problem: "A forma de pagamento da Juma ainda não foi configurada (MACHINE_PAYMENT_METHOD)." };
  }
  return { ok: true, config, paymentMethod };
}

export type CourierResult =
  | { ok: true }
  | { ok: false; message: string }
  // D3: online payment not confirmed yet; the panel asks once more.
  | { ok: false; needsConfirm: "unpaid"; message: string };

const DB_MESSAGES: Record<string, string> = {
  CK020: "Este pedido mudou. Atualize a página.",
  CK051: "Este pedido não é entregue pela Juma.",
  CK052: "A loja não está configurada para a Juma (endereço ou categoria). Confira em Lojas.",
  CK053: "Não sabemos se a Juma abriu a última chamada. Confira no sistema da Juma antes de chamar de novo.",
  CK054: "O entregador já foi chamado.",
  CK055: "Esta chamada não pode mais ser cancelada.",
  CK056: "Este pedido tem um entregador chamado.",
  CK057: "Pedido sem endereço em campos. Chame o entregador pelo sistema da Juma.",
  CK058: "A chamada já foi encerrada. Atualize a página.",
  "42501": "Pedido de outra loja.",
  "23505": "O entregador já foi chamado.",
};

function dbMessage(context: string, error: { message: string; code?: string }): string {
  console.error(`${context}: ${error.message}`);
  return (error.code && DB_MESSAGES[error.code]) || "Não foi possível falar com a Juma agora. Tente de novo.";
}

async function record(callId: string, patch: Record<string, Json | undefined>): Promise<CallRow | null> {
  const clean = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Json;
  const { data, error } = await createAdminClient().rpc("courier_call_record", { p_call_id: callId, p_patch: clean });
  if (error) {
    console.error(`courier_call_record ${callId}: ${error.message}`);
    return null;
  }
  return data;
}

type BeginPayload = {
  call_id: string;
  external_id: string;
  order_code: string;
  store: { street: string; number: string; district: string; category_id: string };
  customer: { name: string; whatsapp: string };
  delivery: { street: string; number: string; complement: string | null; district: string; reference: string | null };
};

// "Chamar entregador" (spec 15, P1). `supabase` is the staff session: the
// database checks the store, the status (pronto) and the one active call.
export async function callCourier(
  supabase: Client,
  orderId: string,
  options: { confirmUnpaid?: boolean; retryUncertain?: boolean } = {},
): Promise<CourierResult> {
  const setup = courierSetup();
  if (!setup.ok) return { ok: false, message: setup.problem };

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, payment_status")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError || !order) return { ok: false, message: "Pedido não encontrado." };
  if (order.payment_status && order.payment_status !== "pago" && !options.confirmUnpaid) {
    return {
      ok: false,
      needsConfirm: "unpaid",
      message: "O pagamento online ainda não foi confirmado. Chamar o entregador mesmo assim?",
    };
  }

  let retryUncertain = options.retryUncertain ?? false;
  // One extra round when Juma says the id_externo was already used (code 8).
  for (let round = 0; round < 2; round++) {
    const { data, error } = await supabase.rpc("courier_call_begin", {
      p_order_id: orderId,
      p_retry_uncertain: retryUncertain,
    });
    if (error) return { ok: false, message: dbMessage("courier_call_begin", error) };
    retryUncertain = false;
    const payload = data as unknown as BeginPayload;

    const result = await openDelivery(setup.config, {
      paymentMethod: setup.paymentMethod,
      categoryId: payload.store.category_id,
      from: payload.store,
      to: payload.delivery,
      customer: { name: payload.customer.name, phone: payload.customer.whatsapp },
      orderCode: payload.order_code,
      externalId: payload.external_id,
    });

    switch (result.kind) {
      case "opened": {
        await record(payload.call_id, { state: "ativa", machine_id: result.machineId });
        await refreshCourierCall(payload.call_id, { force: true });
        return { ok: true };
      }
      case "uncertain": {
        console.error(`courier open ${payload.external_id}: uncertain ${result.error}`);
        await record(payload.call_id, { state: "incerta", error: result.error });
        return {
          ok: false,
          message: "A Juma não respondeu a tempo e pode ter aberto a entrega. Confira no sistema da Juma antes de chamar de novo.",
        };
      }
      case "busy": {
        await record(payload.call_id, { state: "recusada", error: "HTTP 429" });
        const wait = result.retryAfter ? ` em ${result.retryAfter} segundos` : " em instantes";
        return { ok: false, message: `A Juma pediu para esperar. Tente de novo${wait}.` };
      }
      case "duplicate": {
        await record(payload.call_id, { state: "recusada", error: result.error });
        if (round === 0) continue;
        return { ok: false, message: `A Juma recusou a chamada: ${result.error}` };
      }
      case "refused": {
        console.error(`courier open ${payload.external_id}: refused ${result.error}`);
        await record(payload.call_id, { state: "recusada", error: result.error });
        return { ok: false, message: `A Juma recusou a chamada: ${result.error}` };
      }
    }
  }
  return { ok: false, message: "Não foi possível chamar o entregador. Tente de novo." };
}

// Asks Juma how the delivery is going and records it (D8). Never throws.
// Brake: without `force`, does nothing if the call was checked less than
// `minIntervalMs` ago (30 s by default; the webhook uses a shorter one).
// `reopen`: will_reopen from the status webhook, when it said "C".
export type RefreshOptions = { force?: boolean; minIntervalMs?: number; reopen?: boolean | null };

export async function refreshCourierCall(callId: string, options: RefreshOptions = {}): Promise<void> {
  try {
    await refresh(callId, options);
  } catch (error) {
    console.error(`courier refresh ${callId}: ${String(error).slice(0, 300)}`);
  }
}

async function refresh(callId: string, options: RefreshOptions): Promise<void> {
  const config = readMachineConfig();
  if (!config) return;
  const admin = createAdminClient();
  const { data: call } = await admin.from("courier_calls").select("*").eq("id", callId).maybeSingle();
  if (!call || call.state !== "ativa" || !call.machine_id) return;
  const brake = options.force ? 0 : (options.minIntervalMs ?? REFRESH_INTERVAL_MS);
  if (call.checked_at && Date.now() - Date.parse(call.checked_at) < brake) return;

  const checkedAt = new Date().toISOString();
  let status: StatusResult = await getDeliveryStatus(config, call.machine_id);
  let details: Details | null = null;
  if (!status.ok && centralOnly(status.error)) {
    const result = await getDeliveryDetails(config, call.machine_id);
    if (!result.ok) status = { ok: false, error: result.error, retryAfter: null };
    else if (!result.status) status = { ok: false, error: "detalhes sem situação", retryAfter: null };
    else {
      details = result;
      status = { ok: true, status: result.status, phase: null };
    }
  }
  if (!status.ok) {
    console.error(`courier status ${call.machine_id}: ${status.error}`);
    // Keep the last known situation; checked_at holds the brake.
    await record(callId, { checked_at: checkedAt, error: `situação: ${status.error}` });
    return;
  }

  let state = stateForStatus(status.status);
  const patch: Record<string, Json | undefined> = {
    juma_status: status.status,
    juma_phase: status.phase,
    checked_at: checkedAt,
    error: null,
  };

  // Details when something changed, a driver is expected but missing, or it ended.
  const changed = status.status !== call.juma_status;
  const missingDriver = isAccepted(status.status) && !call.driver_name;
  if (!details && (changed || missingDriver || state !== "ativa")) {
    const result = await getDeliveryDetails(config, call.machine_id);
    if (result.ok) details = result;
    else console.error(`courier details ${call.machine_id}: ${result.error}`);
  }

  // A driver's cancellation that Juma turns back into a search (will_reopen).
  if (
    state === "cancelada" &&
    driverCancelReopens({
      reopen: options.reopen,
      cancelledBy: details?.cancellation?.by ?? null,
      cancelledAt: details?.cancellation?.at ?? null,
      now: Date.now(),
    })
  ) {
    state = "ativa";
    Object.assign(patch, {
      juma_status: REDISTRIBUTING,
      juma_phase: null,
      driver_name: null,
      driver_phone: null,
      vehicle_plate: null,
      vehicle_model: null,
      accepted_at: null,
      error: "o entregador cancelou; a Juma está procurando outro",
    });
    details = null;
  }

  if (details) {
    if (details.driver) {
      patch.driver_name = details.driver.name;
      patch.driver_phone = details.driver.phone;
      patch.vehicle_plate = details.driver.plate;
      patch.vehicle_model = details.driver.model;
    }
    patch.accepted_at = details.acceptedAt ?? undefined;
    patch.estimated_cents = details.estimatedCents ?? undefined;
    if (state === "finalizada") {
      patch.finished_at = details.finishedAt ?? checkedAt;
      patch.final_cents = details.finalCents ?? undefined;
      patch.final_km = details.finalKm ?? undefined;
    }
    if (state === "cancelada" && details.cancellation) {
      patch.cancelled_by = details.cancellation.by;
      patch.cancel_reason = details.cancellation.reason ?? undefined;
      patch.cancelled_at = details.cancellation.at ?? checkedAt;
    }
  }
  if (state === "cancelada" && !patch.cancelled_at) {
    patch.cancelled_at = checkedAt;
    patch.cancelled_by ??= "juma";
  }

  if (state === "ativa" && !call.tracking_url) {
    const link = await getTrackingLink(config, call.machine_id);
    if (link) patch.tracking_url = link;
  }

  if (state !== call.state) patch.state = state;
  await record(callId, patch);
}

// Status webhook (stage 15): Juma says a delivery changed. Nothing in the body
// is trusted or stored; the call is looked up by Juma's id and asked again,
// with a short brake so a burst of events (or forged ones) stays cheap.
export const WEBHOOK_BRAKE_MS = 5_000;
export type WebhookOutcome = "refreshed" | "closed" | "unknown";

export async function handleCourierWebhook(event: StatusWebhook): Promise<WebhookOutcome> {
  const { data: call, error } = await createAdminClient()
    .from("courier_calls")
    .select("id, state")
    .eq("machine_id", event.requestId)
    .order("attempt", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`courier webhook lookup: ${error.message}`);
  if (!call) return "unknown";
  if (call.state !== "ativa") return "closed";
  await refreshCourierCall(call.id, {
    minIntervalMs: WEBHOOK_BRAKE_MS,
    reopen: event.statusCode === "C" ? event.willReopen : undefined,
  });
  return "refreshed";
}

// Panel: refreshes the active call of an order the staff member can see
// (the select goes through RLS with the staff session).
export async function refreshOrderCourier(supabase: Client, orderId: string, force = false): Promise<void> {
  const { data } = await supabase
    .from("courier_calls")
    .select("id")
    .eq("order_id", orderId)
    .eq("state", "ativa")
    .maybeSingle();
  if (data) await refreshCourierCall(data.id, { force });
}

// Customer page: the call of the order with that code and token (service role).
export async function refreshCourierForCustomer(code: string, token: string): Promise<void> {
  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("id").eq("code", code).eq("public_token", token).maybeSingle();
  if (!order) return;
  const { data: call } = await admin
    .from("courier_calls")
    .select("id")
    .eq("order_id", order.id)
    .eq("state", "ativa")
    .maybeSingle();
  if (call) await refreshCourierCall(call.id);
}

type CancelCheck = {
  call_id: string;
  order_id: string;
  state: CourierCallState;
  machine_id: string | null;
  juma_status: string | null;
  accepted: boolean;
};

// "Cancelar entregador" (spec 15, P1). Before a driver accepts, Juma only
// takes reason 10; after, the reason comes from the list. With
// `orderCancelling`, a cancellation Juma does not confirm leaves the call
// "conferir" so the order can still be cancelled (P1 cancelar, item 6).
export async function cancelCourier(
  supabase: Client,
  callId: string,
  actorId: string,
  options: { reasonId?: number | null; orderCancelling?: boolean } = {},
): Promise<CourierResult> {
  const { data, error } = await supabase.rpc("courier_call_cancel_check", { p_call_id: callId });
  if (error) return { ok: false, message: dbMessage("courier_call_cancel_check", error) };
  const check = data as unknown as CancelCheck;

  // Unknown result: there is no Juma id to cancel.
  if (check.state === "incerta" || !check.machine_id) {
    await record(callId, {
      state: "conferir",
      error: "cancelada no painel sem o número da Juma: confira no sistema da Juma",
      actor_id: actorId,
      cancelled_at: new Date().toISOString(),
    });
    return { ok: true };
  }

  let reasonId: number;
  if (!check.accepted) {
    reasonId = CANCEL_BEFORE_ACCEPT;
  } else if (options.orderCancelling && !options.reasonId) {
    reasonId = ORDER_CANCELLED_REASON;
  } else if (options.reasonId && CANCEL_REASONS.some((reason) => reason.id === options.reasonId)) {
    reasonId = options.reasonId;
  } else {
    return { ok: false, message: "Escolha o motivo do cancelamento." };
  }

  const setup = readMachineConfig();
  const result = setup ? await cancelDelivery(setup, check.machine_id, reasonId) : { ok: false as const, code: null, error: "sem chaves" };
  if (result.ok) {
    await record(callId, {
      state: "cancelada",
      juma_status: "C",
      cancelled_by: "loja",
      cancel_reason: cancelReasonLabel(reasonId),
      cancelled_at: new Date().toISOString(),
      actor_id: actorId,
      error: null,
    });
    return { ok: true };
  }

  console.error(`courier cancel ${check.machine_id}: ${result.error}`);
  if (options.orderCancelling) {
    await record(callId, {
      state: "conferir",
      error: `cancelamento não confirmado pela Juma: ${result.error}`,
      actor_id: actorId,
      cancelled_at: new Date().toISOString(),
    });
    return { ok: true };
  }
  // Already finished, cancelled or not served (151): show what Juma says now.
  if (result.code === "151") {
    await refreshCourierCall(callId, { force: true });
    return { ok: false, message: "A Juma já encerrou esta entrega. A situação foi atualizada." };
  }
  if (result.code === "97") return { ok: false, message: "A Juma agrupou esta entrega com outra. Cancele pelo sistema da Juma." };
  return { ok: false, message: `A Juma não cancelou: ${result.error}` };
}
