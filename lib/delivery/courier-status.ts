// Stage 15: what Juma's delivery status means for the panel, the customer
// page and our courier_call_state. Pure, so it is unit tested; the customer
// stage mirrors courier_stage() in the database (keep both in step).
import type { Enums } from "@/lib/database.types";

export type CourierCallState = Enums<"courier_call_state">;
export type CustomerStage = "procurando" | "a_caminho_loja" | "saiu" | "entregue";

// Calls that block a new one (one active call per order, D6).
export const ACTIVE_STATES: readonly CourierCallState[] = ["abrindo", "incerta", "ativa"];

export function isActive(state: CourierCallState): boolean {
  return ACTIVE_STATES.includes(state);
}

// Juma status -> our state. Anything not final keeps the call active.
export function stateForStatus(status: string): CourierCallState {
  switch (status) {
    case "F":
      return "finalizada";
    case "C":
      return "cancelada";
    case "N":
      return "nao_atendida";
    default:
      return "ativa";
  }
}

// Same rules as courier_stage(p_status, p_phase) in 20261207183007_courier_calls.sql.
export function customerStage(status: string | null): CustomerStage | null {
  if (status === "F") return "entregue";
  if (status === "AC" || status === "E") return "saiu";
  if (status === "A" || status === "AP" || status === "S") return "a_caminho_loja";
  if (status === "C" || status === "N") return null;
  return "procurando";
}

export const CUSTOMER_STAGE_LABELS: Record<CustomerStage, string> = {
  procurando: "Procurando entregador",
  a_caminho_loja: "Entregador a caminho da loja",
  saiu: "Saiu para entrega",
  entregue: "Entregue",
};

const SEARCHING = new Set(["L", "R", "D", "T", "G", "P"]);

// Spec 15, "Situações da Juma no painel".
export function panelLabel(status: string | null, phase: string | null): string {
  if (!status) return "Procurando entregador";
  if (SEARCHING.has(status)) return "Procurando entregador";
  if (status === "A") return phase === "no_local" ? "Entregador na loja" : "Entregador a caminho da loja";
  if (status === "AP") return "Entregador na loja";
  if (status === "AC" || status === "E") return "Saiu para entrega";
  if (status === "S") return "Entregador em espera";
  if (status === "F") return "Entregue pela Juma";
  if (status === "N") return "Nenhum entregador aceitou";
  if (status === "C") return "Cancelada";
  if (status === "U") return "Agrupada pela Juma";
  return `Situação desconhecida (${status})`;
}

// Short badge for the order list.
export type CourierBadge = { label: string; tone: "gray" | "amber" | "green" | "red" };

export function courierBadge(call: { state: CourierCallState; juma_status: string | null } | null): CourierBadge {
  if (!call) return { label: "Sem entregador", tone: "gray" };
  switch (call.state) {
    case "abrindo":
      return { label: "Chamando", tone: "amber" };
    case "incerta":
    case "conferir":
      return { label: "Conferir na Juma", tone: "red" };
    case "recusada":
      return { label: "Juma recusou", tone: "red" };
    case "nao_atendida":
      return { label: "Não atendida", tone: "red" };
    case "cancelada":
      return { label: "Entregador cancelado", tone: "gray" };
    case "finalizada":
      return { label: "Entregue pela Juma", tone: "green" };
    case "ativa": {
      const stage = customerStage(call.juma_status);
      if (stage === "saiu") return { label: "Saiu para entrega", tone: "green" };
      if (stage === "a_caminho_loja") return { label: "Entregador a caminho", tone: "green" };
      return { label: "Procurando entregador", tone: "amber" };
    }
  }
}

// Before a driver accepts, a company user may only cancel with reason 10
// ("Outros casos"). After, these are allowed (docs, "Cancelar entrega"); the
// ones worded for a passenger (1, 6, 18, 32, 33, 35, 36) are left out.
export const CANCEL_BEFORE_ACCEPT = 10;

export const CANCEL_REASONS = [
  { id: 2, label: "Mudança de planos" },
  { id: 12, label: "Condutor não está vindo" },
  { id: 34, label: "Preciso alterar o endereço" },
  { id: 37, label: "Condutor está demorando demais" },
  { id: 38, label: "Condutor está parado" },
  { id: 39, label: "Condutor pediu para eu cancelar" },
  { id: 40, label: "Não consegui falar com o condutor" },
  { id: 41, label: "Outro motivo" },
] as const;

export const DEFAULT_CANCEL_REASON = 41;
// Used when the order itself is cancelled with a driver already on the way.
export const ORDER_CANCELLED_REASON = 2;

export function cancelReasonLabel(id: number): string | null {
  if (id === CANCEL_BEFORE_ACCEPT) return "Outros casos";
  return CANCEL_REASONS.find((reason) => reason.id === id)?.label ?? null;
}

// Juma statuses after a driver accepted (cancel then needs a reason from the list).
const ACCEPTED = new Set(["A", "AC", "AP", "S", "E"]);

export function isAccepted(status: string | null): boolean {
  return status !== null && ACCEPTED.has(status);
}

// Stage 15, T8: what a call adds to the order's history ("Histórico").
export type CourierHistoryCall = {
  attempt: number;
  state: CourierCallState;
  requested_at: string;
  requested_by_name: string;
  accepted_at: string | null;
  driver_name: string | null;
  finished_at: string | null;
  cancelled_at: string | null;
  cancelled_by: "loja" | "entregador" | "juma" | null;
  cancelled_by_name: string | null;
  cancel_reason: string | null;
  error: string | null;
  updated_at: string;
};

export type CourierHistoryEntry = { at: string; text: string };

const CANCELLED_BY: Record<"loja" | "entregador" | "juma", string> = {
  loja: "pela loja",
  entregador: "pelo entregador",
  juma: "pela Juma",
};

export function courierHistory(call: CourierHistoryCall): CourierHistoryEntry[] {
  const tentativa = call.attempt > 1 ? ` (tentativa ${call.attempt})` : "";
  const entries: CourierHistoryEntry[] = [
    { at: call.requested_at, text: `Entregador chamado na Juma${tentativa} · ${call.requested_by_name}` },
  ];
  if (call.accepted_at) {
    entries.push({ at: call.accepted_at, text: `Entregador aceitou${call.driver_name ? ` · ${call.driver_name}` : ""}` });
  }
  if (call.finished_at) entries.push({ at: call.finished_at, text: "Juma finalizou a entrega" });
  if (call.cancelled_at) {
    const who = call.cancelled_by_name ?? (call.cancelled_by ? CANCELLED_BY[call.cancelled_by] : null);
    const by = call.cancelled_by_name ? ` · ${who}` : who ? ` ${who}` : "";
    const reason = call.cancel_reason ? ` · ${call.cancel_reason}` : "";
    const what = call.state === "conferir" ? "Cancelamento do entregador pedido" : "Entregador cancelado";
    entries.push({ at: call.cancelled_at, text: `${what}${by}${reason}` });
  }
  if (call.state === "recusada") {
    entries.push({ at: call.updated_at, text: `Juma recusou a chamada${call.error ? ` · ${call.error}` : ""}` });
  }
  if (call.state === "nao_atendida") entries.push({ at: call.updated_at, text: "Nenhum entregador aceitou" });
  if (call.state === "incerta") entries.push({ at: call.updated_at, text: "Sem resposta clara da Juma: conferir" });
  if (call.state === "conferir") {
    entries.push({ at: call.updated_at, text: `Conferir no sistema da Juma${call.error ? ` · ${call.error}` : ""}` });
  }
  return entries;
}

// The call the panel shows: the latest attempt.
export function latestCall<T extends { attempt: number }>(calls: readonly T[]): T | null {
  return calls.reduce<T | null>((latest, call) => (!latest || call.attempt > latest.attempt ? call : latest), null);
}

// Stage 15, T9: the customer page (D11: stage and tracking link only).
export const CUSTOMER_STAGE_TEXT: Record<CustomerStage, string> = {
  procurando: "Estamos chamando um entregador para buscar seu pedido na loja.",
  a_caminho_loja: "Um entregador está indo buscar seu pedido na loja.",
  saiu: "Seu pedido saiu para entrega. Acompanhe o entregador pelo link.",
  entregue: "O entregador finalizou a entrega.",
};

export const CUSTOMER_STAGES: readonly CustomerStage[] = ["procurando", "a_caminho_loja", "saiu", "entregue"];

export type CustomerCourier = { stage: CustomerStage; trackingUrl: string | null; updatedAt: string };

// What get_order_courier returns, checked; anything else counts as no courier.
export function parseCustomerCourier(value: unknown): CustomerCourier | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const stage = raw.stage;
  if (typeof stage !== "string" || !CUSTOMER_STAGES.includes(stage as CustomerStage)) return null;
  if (typeof raw.updated_at !== "string") return null;
  let trackingUrl: string | null = null;
  if (typeof raw.tracking_url === "string" && stage !== "entregue") {
    try {
      if (new URL(raw.tracking_url).protocol === "https:") trackingUrl = raw.tracking_url;
    } catch {
      trackingUrl = null;
    }
  }
  return { stage: stage as CustomerStage, trackingUrl, updatedAt: raw.updated_at };
}

// Stage 15, T10 (P2): what Juma charged against what the customer paid for the
// delivery, from the latest finished call. difference = charged - Juma
// (negative: the Cake 67 absorbed it, AD-020); null when the fee was agreed
// on WhatsApp or Juma sent no final value.
export type CourierCost = { jumaCents: number; chargedCents: number | null; differenceCents: number | null };

export function courierCost(
  chargedCents: number | null,
  calls: readonly { attempt: number; state: CourierCallState; final_cents: number | null }[],
): CourierCost | null {
  const finished = latestCall(calls.filter((call) => call.state === "finalizada" && call.final_cents !== null));
  if (!finished || finished.final_cents === null) return null;
  return {
    jumaCents: finished.final_cents,
    chargedCents,
    differenceCents: chargedCents === null ? null : chargedCents - finished.final_cents,
  };
}

// When the driver cancels, Juma may put the same delivery back in distribution
// (webhook "will_reopen": true; the next status is D). The status query does not
// say so, so a driver's cancellation keeps the call active for a while: without
// this, the panel would show "cancelled" while Juma looks for another driver,
// and the team could call a second one.
export const REOPEN_GRACE_MS = 3 * 60_000;

export function driverCancelReopens(input: {
  // will_reopen from the webhook, when the check came from one.
  reopen: boolean | null | undefined;
  cancelledBy: "loja" | "entregador" | "juma" | null;
  cancelledAt: string | null;
  now: number;
}): boolean {
  if (input.reopen === true) return true;
  if (input.reopen === false) return false;
  if (input.cancelledBy !== "entregador" || !input.cancelledAt) return false;
  const at = Date.parse(input.cancelledAt);
  return Number.isFinite(at) && input.now - at < REOPEN_GRACE_MS;
}

// Juma status stored while it looks for another driver ("T" = redistribuindo).
export const REDISTRIBUTING = "T";
