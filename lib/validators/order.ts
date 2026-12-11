import { z } from "zod";
import { deliveryAddressSchema } from "@/lib/delivery/address";
import { COUPON_CODE, normalizeCouponCode } from "@/lib/coupons";
import { normalizeWhatsapp } from "@/lib/phone";
import { isValidTaxId, normalizeTaxId } from "@/lib/tax-id";

const optionalTrimmed = (max: number) =>
  z
    .string()
    .optional()
    .transform((value) => (value?.trim() ? value.trim().slice(0, max) : undefined));

export const orderItemSchema = z.object({
  product_id: z.uuid(),
  qty: z.number().int().min(1).max(2000),
  weight_kg: z.string().regex(/^\d{1,2}(\.\d)?$/).optional(),
  format: z.string().max(40).optional(),
  addon_ids: z.array(z.uuid()).max(10).optional(),
  message: z.string().max(60).optional(),
  piece_id: z.uuid().optional(),
  // Stage 20 (AD-036): Natal product ordered for a date.
  preorder: z.literal(true).optional(),
});

export const orderItemsSchema = z.array(orderItemSchema).min(1).max(30);

const nameField = z.string().trim().min(1, "Informe seu nome").max(80, "Use até 80 caracteres");
const whatsappField = z.string().transform((text, ctx) => {
  const digits = normalizeWhatsapp(text);
  if (!digits) {
    ctx.addIssue({ code: "custom", message: "WhatsApp inválido, ex. (67) 99999-9999" });
    return z.NEVER;
  }
  return digits;
});
const taxIdField = z
  .string()
  .optional()
  .transform((text, ctx) => {
    if (!text?.trim()) return undefined;
    if (!isValidTaxId(text)) {
      ctx.addIssue({ code: "custom", message: "CPF ou CNPJ inválido" });
      return z.NEVER;
    }
    return normalizeTaxId(text);
  });
const fulfillmentField = z.enum(["retirada", "entrega"], { error: "Escolha retirada ou entrega" });
const scheduleField = z.iso.datetime({ offset: true }).optional().or(z.literal("").transform(() => undefined));
const privacyField = z.literal("on", { error: "É preciso aceitar o aviso de privacidade" });
// Stage 21 (AD-037): the coupon the checkout applied, checked again by the
// database when the orders are placed.
const couponField = z
  .string()
  .optional()
  .transform((text, ctx) => {
    const code = normalizeCouponCode(text ?? "");
    if (!code) return undefined;
    if (!COUPON_CODE.test(code)) {
      ctx.addIssue({ code: "custom", message: "Cupom inválido" });
      return z.NEVER;
    }
    return code;
  });
const addressFields = {
  delivery_street: z.string().optional(),
  delivery_number: z.string().optional(),
  delivery_complement: z.string().optional(),
  delivery_district: z.string().optional(),
  delivery_reference: z.string().optional(),
};

export const checkoutSchema = z
  .object({
    name: nameField,
    whatsapp: whatsappField,
    fulfillment: fulfillmentField,
    notes: optionalTrimmed(500),
    tax_id: taxIdField,
    scheduled_for: scheduleField,
    privacy: privacyField,
    // Stage 11: address in fields, required for delivery (checked below).
    ...addressFields,
  })
  .transform((data, ctx) => {
    let delivery: z.output<typeof deliveryAddressSchema> | undefined;
    if (data.fulfillment === "entrega") {
      const parsed = deliveryAddressSchema.safeParse(data);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
        return z.NEVER;
      }
      delivery = parsed.data;
    }
    // `privacy` is only a gate; it is not sent to the database.
    return {
      name: data.name,
      whatsapp: data.whatsapp,
      fulfillment: data.fulfillment,
      ...delivery,
      notes: data.notes,
      tax_id: data.tax_id,
      scheduled_for: data.scheduled_for,
    };
  });

export type CheckoutInput = z.output<typeof checkoutSchema>;

// Stage 14 (AD-023): one checkout, up to two parts. The customer and the
// address are shared; each part has its own fulfillment ("ready_" is the
// delivery or vitrine part, "made_" the made-to-order part). Which parts exist
// comes from the cart, so the fulfillment of each is checked by the action.
export const splitCheckoutSchema = z
  .object({
    name: nameField,
    whatsapp: whatsappField,
    notes: optionalTrimmed(500),
    tax_id: taxIdField,
    privacy: privacyField,
    ready_fulfillment: fulfillmentField.optional(),
    made_fulfillment: fulfillmentField.optional(),
    made_scheduled_for: scheduleField,
    coupon_code: couponField,
    ...addressFields,
  })
  .transform((data, ctx) => {
    let delivery: z.output<typeof deliveryAddressSchema> | undefined;
    if (data.ready_fulfillment === "entrega" || data.made_fulfillment === "entrega") {
      const parsed = deliveryAddressSchema.safeParse(data);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
        return z.NEVER;
      }
      delivery = parsed.data;
    }
    return {
      customer: { name: data.name, whatsapp: data.whatsapp, notes: data.notes, tax_id: data.tax_id, ...delivery },
      address: delivery,
      readyFulfillment: data.ready_fulfillment,
      madeFulfillment: data.made_fulfillment,
      madeScheduledFor: data.made_scheduled_for,
      couponCode: data.coupon_code,
    };
  });

export type SplitCheckoutInput = z.output<typeof splitCheckoutSchema>;
