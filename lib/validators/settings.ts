import { z } from "zod";
import { CONFIRMATION_TEMPLATE, ORDER_TEMPLATE, templateProblems, type TemplateSpec } from "@/lib/whatsapp";
import { checkbox, moneyText, optionalUuid } from "./common";

export const RESERVATION_RANGE = { min: 15, max: 1440 } as const;

export function describeTemplateProblems(template: string, spec: TemplateSpec): string | null {
  const { missing, unknown } = templateProblems(template, spec);
  if (missing.length) return `A mensagem precisa ter ${missing.map((name) => `{${name}}`).join(" e ")}.`;
  if (unknown.length) return `Variável desconhecida: ${unknown.map((name) => `{${name}}`).join(", ")}.`;
  return null;
}

// Browsers submit textarea line breaks as CRLF; store plain "\n".
const multiline = z.string().transform((text) => text.replace(/\r\n?/g, "\n").trim());

function templateField(spec: TemplateSpec) {
  return multiline.pipe(
    z
      .string()
      .min(1, "Escreva a mensagem")
      .max(2000, "Até 2000 caracteres")
      .superRefine((template, ctx) => {
        const problem = describeTemplateProblems(template, spec);
        if (problem) ctx.addIssue({ code: "custom", message: problem });
      }),
  );
}

export const OWN_DELIVERY_KM_MAX = 50;

// Distances accept "4", "4,5" or "4.5"; one decimal, like the column.
const kmField = z
  .string()
  .trim()
  .transform((text, ctx) => {
    const km = Number(text.replace(",", "."));
    if (!text || !Number.isFinite(km) || km <= 0 || km > OWN_DELIVERY_KM_MAX) {
      ctx.addIssue({
        code: "custom",
        message: `Entre 0,1 e ${OWN_DELIVERY_KM_MAX} km`,
      });
      return z.NEVER;
    }
    return Math.round(km * 10) / 10;
  });

const feeCents = moneyText().pipe(z.number().int().min(0).max(100_000, "Até R$ 1.000,00"));

export const settingsSchema = z
  .object({
    reservation_minutes: z.coerce
      .number({ message: "Informe os minutos" })
      .int("Use minutos inteiros")
      .min(RESERVATION_RANGE.min, `Entre ${RESERVATION_RANGE.min} e ${RESERVATION_RANGE.max} minutos`)
      .max(RESERVATION_RANGE.max, `Entre ${RESERVATION_RANGE.min} e ${RESERVATION_RANGE.max} minutos`),
    order_whatsapp_template: templateField(ORDER_TEMPLATE),
    confirmation_whatsapp_template: templateField(CONFIRMATION_TEMPLATE),
    privacy_text: multiline.pipe(z.string().max(20000, "Até 20000 caracteres")),
    privacy_reviewed: checkbox,
    own_delivery_store_id: optionalUuid,
    own_delivery_base_km: kmField,
    own_delivery_base_cents: feeCents,
    own_delivery_km_cents: feeCents,
    own_delivery_max_km: kmField,
  })
  .refine((data) => data.own_delivery_max_km >= data.own_delivery_base_km, {
    path: ["own_delivery_max_km"],
    message: "O limite precisa ser maior ou igual à distância da taxa fixa",
  });

export type SettingsInput = z.infer<typeof settingsSchema>;
