// Stage 21 (AD-037): discount coupons. The database checks the code and
// computes the discount (quote_coupon, create_checkout); this file only holds
// what the site and the panel show.
import { formatBRL } from "@/lib/money";

export const COUPON_CHANNELS = ["vitrine", "delivery", "encomenda", "natal"] as const;
export type CouponChannel = (typeof COUPON_CHANNELS)[number];

export const COUPON_CHANNEL_LABELS: Record<CouponChannel, string> = {
  vitrine: "Vitrine (retirada)",
  delivery: "Delivery",
  encomenda: "Encomendas (bolos, cento e kits)",
  natal: "Natal",
};

export type CouponKind = "percentual" | "valor";

// Same rule as the database: letters and digits, 3 to 20, in upper case.
export const COUPON_CODE = /^[A-Z0-9]{3,20}$/;

export function normalizeCouponCode(text: string): string {
  return text.replace(/\s/g, "").toUpperCase();
}

export type CouponProblem = "invalido" | "fora_do_prazo" | "esgotado" | "ja_usado" | "sem_itens" | "minimo";

const PROBLEMS: Record<Exclude<CouponProblem, "minimo">, string> = {
  invalido: "Cupom não encontrado.",
  fora_do_prazo: "Este cupom não está valendo agora.",
  esgotado: "Este cupom chegou ao limite de usos.",
  ja_usado: "Você já usou este cupom.",
  sem_itens: "Este cupom não vale para os itens do seu carrinho.",
};

export function couponProblemText(problem: string | null | undefined, minSubtotalCents?: number | null): string {
  if (problem === "minimo") {
    return minSubtotalCents
      ? `Este cupom vale a partir de ${formatBRL(minSubtotalCents)} em produtos participantes.`
      : "O pedido não chegou ao valor mínimo do cupom.";
  }
  return PROBLEMS[problem as keyof typeof PROBLEMS] ?? PROBLEMS.invalido;
}

// "10%" or "R$ 15,00".
export function formatCouponValue(kind: CouponKind, value: number): string {
  return kind === "percentual" ? `${value}%` : formatBRL(value);
}

// Stage 22 (AD-038): a Pix-only coupon does not lower the total; the discount
// is given when the customer pays with Pix (InfinitePay takes it on the link).
// "R$ 44,00" becomes "R$ 39,60 no Pix".
export function pixPrice(totalCents: number, pixDiscountCents: number): number {
  return Math.max(totalCents - pixDiscountCents, 0);
}

// Panel list (stage 21).
export type CouponStatus = "vigente" | "agendado" | "encerrado" | "esgotado" | "inativo";

export function couponStatus(
  c: { active: boolean; starts_at: string | null; ends_at: string | null; max_uses: number | null },
  uses: number,
  now = new Date(),
): CouponStatus {
  if (!c.active) return "inativo";
  if (c.starts_at && new Date(c.starts_at) > now) return "agendado";
  if (c.ends_at && new Date(c.ends_at) <= now) return "encerrado";
  if (c.max_uses !== null && uses >= c.max_uses) return "esgotado";
  return "vigente";
}
