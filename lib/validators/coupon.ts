import { z } from "zod";
import { COUPON_CHANNELS, COUPON_CODE, normalizeCouponCode } from "@/lib/coupons";
import { localInputToIso } from "@/lib/datetime";
import { parseBRL } from "@/lib/money";
import { checkbox } from "./common";

const optionalDateTime = z
  .string()
  .optional()
  .transform((value) => (value ? localInputToIso(value) : null));

const optionalText = z
  .string()
  .optional()
  .transform((value) => value?.trim() ?? "");

// Stage 21 (AD-037). "value" is the percentage ("10" or "10%") or the amount
// ("15,00"), by the kind chosen. The limits are optional.
export const couponSchema = z
  .object({
    code: z.string().transform(normalizeCouponCode),
    kind: z.enum(["percentual", "valor"], { error: "Escolha o tipo de desconto" }),
    value: optionalText,
    channels: z.array(z.enum(COUPON_CHANNELS)).min(1, "Marque onde o cupom vale"),
    starts_at: optionalDateTime,
    ends_at: optionalDateTime,
    max_uses: optionalText,
    once_per_customer: checkbox,
    min_subtotal: optionalText,
    active: checkbox,
    pix_only: checkbox,
  })
  .transform((data, ctx) => {
    if (!COUPON_CODE.test(data.code)) {
      ctx.addIssue({ code: "custom", path: ["code"], message: "Use de 3 a 20 letras e números, sem espaço nem acento" });
    }

    let value: number | null = null;
    if (data.kind === "percentual") {
      const match = /^(\d{1,3})\s*%?$/.exec(data.value);
      value = match ? Number(match[1]) : null;
      if (value === null || value < 1 || value > 100) {
        ctx.addIssue({ code: "custom", path: ["value"], message: "Informe a porcentagem, de 1 a 100" });
      }
    } else {
      value = parseBRL(data.value);
      if (value === null || value < 1 || value > 10_000_000) {
        ctx.addIssue({ code: "custom", path: ["value"], message: "Informe o valor do desconto, ex. 15,00" });
      }
    }

    let maxUses: number | null = null;
    if (data.max_uses) {
      maxUses = /^\d{1,6}$/.test(data.max_uses) ? Number(data.max_uses) : null;
      if (maxUses === null || maxUses < 1 || maxUses > 100_000) {
        ctx.addIssue({ code: "custom", path: ["max_uses"], message: "Use um número inteiro, ex. 50" });
      }
    }

    let minSubtotal: number | null = null;
    if (data.min_subtotal) {
      minSubtotal = parseBRL(data.min_subtotal);
      if (minSubtotal === null || minSubtotal < 1 || minSubtotal > 10_000_000) {
        ctx.addIssue({ code: "custom", path: ["min_subtotal"], message: "Informe um valor válido, ex. 80,00" });
      }
    }

    if (data.starts_at && data.ends_at && data.ends_at <= data.starts_at) {
      ctx.addIssue({ code: "custom", path: ["ends_at"], message: "O fim precisa ser depois do início" });
    }

    return {
      code: data.code,
      kind: data.kind,
      value: value ?? 0,
      channels: COUPON_CHANNELS.filter((channel) => data.channels.includes(channel)),
      starts_at: data.starts_at,
      ends_at: data.ends_at,
      max_uses: maxUses,
      once_per_customer: data.once_per_customer,
      min_subtotal_cents: minSubtotal,
      active: data.active,
      pix_only: data.pix_only,
    };
  });

export type CouponInput = z.output<typeof couponSchema>;
