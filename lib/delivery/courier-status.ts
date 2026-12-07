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
