"use server";

import { z } from "zod";
import { clearCatalogCache } from "@/lib/catalog-cache";
import { deliveryAddressSchema } from "@/lib/delivery/address";
import { getOwnDelivery, ownDeliveryFee } from "@/lib/delivery/own";
import { getDeliveryQuote } from "@/lib/delivery/quote";
import { lookupCep as viaCep, type CepResult } from "@/lib/cep";
import { COUPON_CODE, couponProblemText, normalizeCouponCode, type CouponKind } from "@/lib/coupons";
import { createPublicClient } from "@/lib/supabase/public";
import type { FieldErrors } from "@/lib/validators/common";
import { toFieldErrors } from "@/lib/validators/common";
import { orderItemsSchema, splitCheckoutSchema } from "@/lib/validators/order";

export type QuotedLine = {
  index: number;
  product_id: string | null;
  name: string;
  type: "vitrine" | "vitrine_kg" | "bolo_kg" | "cento" | "kit" | null;
  qty: number;
  unit_price_cents: number;
  total_cents: number;
  problem: "esgotado" | "indisponivel" | "invalido" | null;
  problem_text: string | null;
};

export type Quote = {
  store_available: boolean;
  lines: QuotedLine[];
  subtotal_cents: number;
  has_made_to_order: boolean;
  earliest_schedule: string | null;
  reservation_minutes: number;
  // Stage 13 (AD-022): how the order may leave. Missing on a database without
  // the stage 13 migration.
  // Stage 19 (AD-035): "ambos", only products shown in both places.
  channel?: "delivery" | "retirada" | "livre" | "misto" | "sazonal" | "ambos";
};

export type QuoteResult = { ok: true; quote: Quote } | { ok: false; message: string };

const FAILED = "Não foi possível atualizar o carrinho agora. Tente de novo.";

// Prices and availability for the cart, computed by the database.
export async function quoteCart(storeId: string, items: unknown): Promise<QuoteResult> {
  const parsedStore = z.uuid().safeParse(storeId);
  const parsedItems = orderItemsSchema.safeParse(items);
  if (!parsedStore.success || !parsedItems.success) return { ok: false, message: FAILED };

  const supabase = await createPublicClient();
  const { data, error } = await supabase.rpc("quote_order", { p_store_id: storeId, p_items: parsedItems.data });
  if (error) {
    console.error(`quote_order: ${error.message}`);
    return { ok: false, message: FAILED };
  }
  return { ok: true, quote: data as Quote };
}

// What the checkout shows for delivery (spec 11). The quote id stays on the
// server. Stage 14: km is shown for the own delivery of made-to-order cakes.
export type DeliveryFee = { status: "ok"; feeCents: number; km?: number } | { status: "a_combinar"; km?: number };

// "juma": delivery or vitrine part, Juma's fee from the chosen store.
// "propria": made-to-order part, the store's own car from the store in
// settings, with the table fee for the km Juma estimated (stage 14, D5).
export type DeliveryMode = "juma" | "propria";

type ResolvedFee = { fee: DeliveryFee; quoteId: string | null; storeId: string | null };

async function resolveFee(storeId: string, address: { street: string; number: string; district: string }, mode: DeliveryMode): Promise<ResolvedFee> {
  if (mode === "juma") {
    const quote = await getDeliveryQuote(storeId, address);
    return quote.ok
      ? { fee: { status: "ok", feeCents: quote.feeCents }, quoteId: quote.quoteId, storeId }
      : { fee: { status: "a_combinar" }, quoteId: null, storeId };
  }
  const own = await getOwnDelivery();
  if (!own) return { fee: { status: "a_combinar" }, quoteId: null, storeId: null };
  const quote = await getDeliveryQuote(own.storeId, address);
  if (!quote.ok || quote.km === null) return { fee: { status: "a_combinar" }, quoteId: null, storeId: own.storeId };
  const feeCents = await ownDeliveryFee(quote.km);
  return feeCents === null
    ? { fee: { status: "a_combinar", km: quote.km }, quoteId: null, storeId: own.storeId }
    : { fee: { status: "ok", feeCents, km: quote.km }, quoteId: quote.quoteId, storeId: own.storeId };
}

// Delivery fee calculated on the server. Any failure is "a combinar" (D4).
export async function quoteDelivery(storeId: string, address: unknown, mode: DeliveryMode = "juma"): Promise<DeliveryFee> {
  const parsed = deliveryAddressSchema.safeParse(address);
  if (!parsed.success || (mode === "juma" && !z.uuid().safeParse(storeId).success)) return { status: "a_combinar" };
  const resolved = await resolveFee(
    storeId,
    { street: parsed.data.delivery_street, number: parsed.data.delivery_number, district: parsed.data.delivery_district },
    mode,
  );
  return resolved.fee;
}

// Street and district from the CEP (ViaCEP), Campo Grande only.
export async function lookupCep(cep: string): Promise<CepResult> {
  return viaCep(typeof cep === "string" ? cep.slice(0, 12) : "");
}

// Stage 21 (AD-037): what a coupon gives the checkout, part by part. The
// database prices the lines; the browser only says which code and parts.
export type CouponPart = { storeId: string; items: unknown; fulfillment: "retirada" | "entrega" };
export type CouponQuote =
  | {
      ok: true;
      code: string;
      kind: CouponKind;
      value: number;
      discounts: { ready?: number; made?: number };
      // Stage 22 (AD-038): the discount is given only when paid with Pix.
      pixOnly: boolean;
    }
  | { ok: false; message: string };

const COUPON_FAILED = "Não foi possível conferir o cupom agora. Tente de novo.";

export async function quoteCoupon(code: string, parts: { ready?: CouponPart; made?: CouponPart }): Promise<CouponQuote> {
  const normalized = normalizeCouponCode(typeof code === "string" ? code.slice(0, 40) : "");
  if (!COUPON_CODE.test(normalized)) return { ok: false, message: couponProblemText("invalido") };

  const names = (["ready", "made"] as const).filter((name) => parts?.[name]);
  if (names.length === 0) return { ok: false, message: COUPON_FAILED };
  const payload = [];
  for (const name of names) {
    const part = parts[name]!;
    const items = orderItemsSchema.safeParse(part.items);
    if (!z.uuid().safeParse(part.storeId).success || !items.success || !["retirada", "entrega"].includes(part.fulfillment)) {
      return { ok: false, message: COUPON_FAILED };
    }
    payload.push({ store_id: part.storeId, items: items.data, fulfillment: part.fulfillment });
  }

  const supabase = await createPublicClient();
  const { data, error } = await supabase.rpc("quote_coupon", { p_code: normalized, p_parts: payload });
  if (error) {
    console.error(`quote_coupon: ${error.code} ${error.message}`);
    return { ok: false, message: COUPON_FAILED };
  }
  const result = data as {
    problem: string | null;
    min_subtotal_cents?: number;
    code?: string;
    kind?: CouponKind;
    value?: number;
    parts?: number[];
    pix_only?: boolean;
  };
  if (result.problem || !result.parts || !result.code || !result.kind || result.value === undefined) {
    return { ok: false, message: couponProblemText(result.problem, result.min_subtotal_cents) };
  }
  const discounts: { ready?: number; made?: number } = {};
  names.forEach((name, index) => {
    discounts[name] = result.parts![index] ?? 0;
  });
  return { ok: true, code: result.code, kind: result.kind, value: result.value, discounts, pixOnly: result.pix_only === true };
}

export type CheckoutPart = { storeId: string; items: unknown };
export type CheckoutParts = { ready?: CheckoutPart; made?: CheckoutPart };
export type PlacedOrder = { code: string; token: string; made: boolean };

export type PlaceCheckoutResult =
  | { ok: true; orders: PlacedOrder[] }
  | {
      ok: false;
      message: string;
      fieldErrors?: FieldErrors;
      soldOut?: string[];
      unavailable?: string[];
      // A fee changed since the checkout showed it: show the new one.
      fees?: { ready?: DeliveryFee; made?: DeliveryFee };
      // Stage 21: the coupon no longer applies; the checkout drops it.
      coupon?: string;
    };

function sameFee(seen: string | undefined, fee: DeliveryFee): boolean {
  return fee.status === "ok" ? seen === String(fee.feeCents) : seen === "a_combinar";
}

function feesChanged(fees: { ready?: DeliveryFee; made?: DeliveryFee }): PlaceCheckoutResult {
  const changed = [fees.ready, fees.made].filter((fee): fee is DeliveryFee => Boolean(fee));
  const calculated = changed.every((fee) => fee.status === "ok");
  return {
    ok: false,
    message: calculated
      ? "A taxa de entrega mudou. Confira o total e envie de novo."
      : "Não conseguimos calcular uma das entregas agora. A taxa será combinada no WhatsApp. Confira e envie de novo.",
    fees,
  };
}

const FIELD_BY_DETAIL: Record<string, string> = {
  name: "name",
  whatsapp: "whatsapp",
  tax_id: "tax_id",
  delivery_street: "delivery_street",
  delivery_number: "delivery_number",
  delivery_district: "delivery_district",
};

function productIds(details: string | undefined): string[] {
  try {
    const value = JSON.parse(details ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

const SEND_FAILED = "Não foi possível enviar agora. Seu carrinho continua salvo.";

export async function placeCheckout(parts: CheckoutParts, form: Record<string, string | undefined>): Promise<PlaceCheckoutResult> {
  const parsed = splitCheckoutSchema.safeParse(form);
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", fieldErrors: toFieldErrors(parsed.error) };
  }
  const input = parsed.data;

  const names = (["ready", "made"] as const).filter((name) => parts[name]);
  if (names.length === 0) return { ok: false, message: "Seu carrinho está vazio." };
  const fieldErrors: FieldErrors = {};
  const valid: Record<string, { storeId: string; items: z.output<typeof orderItemsSchema> }> = {};
  for (const name of names) {
    const part = parts[name]!;
    const items = orderItemsSchema.safeParse(part.items);
    if (!z.uuid().safeParse(part.storeId).success || !items.success) {
      return { ok: false, message: "Seu carrinho tem itens inválidos. Revise e tente de novo." };
    }
    valid[name] = { storeId: part.storeId, items: items.data };
    if (!(name === "ready" ? input.readyFulfillment : input.madeFulfillment)) {
      fieldErrors[`${name}_fulfillment`] = ["Escolha retirada ou entrega"];
    }
  }
  if (Object.keys(fieldErrors).length) return { ok: false, message: "Confira os campos destacados.", fieldErrors };

  // Stage 20 (AD-036): a made-to-order part of Natal preorders only leaves by
  // Juma from its own store, like the ready-now part. Read from the items (the
  // database refuses a preorder mixed with cakes, so this cannot lower a fee).
  const madeNatal = Boolean(valid.made?.items.every((item) => item.preorder));

  // Fees come from quotes stored by the server; the browser only says which
  // value it showed, so a change is caught before the orders exist.
  const quotes: Record<string, string | null> = {};
  const changed: { ready?: DeliveryFee; made?: DeliveryFee } = {};
  for (const name of names) {
    const fulfillment = name === "ready" ? input.readyFulfillment : input.madeFulfillment;
    if (fulfillment !== "entrega" || !input.address) continue;
    const resolved = await resolveFee(
      valid[name].storeId,
      { street: input.address.delivery_street, number: input.address.delivery_number, district: input.address.delivery_district },
      name === "made" && !madeNatal ? "propria" : "juma",
    );
    if (!sameFee(form[`${name}_fee_seen`], resolved.fee)) changed[name] = resolved.fee;
    quotes[name] = resolved.quoteId;
    // A cake order delivery always leaves from the store in settings.
    if (name === "made" && !madeNatal && resolved.storeId) valid.made.storeId = resolved.storeId;
  }
  if (changed.ready || changed.made) return feesChanged(changed);

  const supabase = await createPublicClient();
  const { data, error } = await supabase.rpc("create_checkout", {
    p_customer: input.couponCode ? { ...input.customer, coupon_code: input.couponCode } : input.customer,
    p_parts: names.map((name) => ({
      store_id: valid[name].storeId,
      items: valid[name].items,
      fulfillment: name === "ready" ? input.readyFulfillment : input.madeFulfillment,
      scheduled_for: name === "made" ? (input.madeScheduledFor ?? null) : null,
      delivery_quote_id: quotes[name] ?? null,
    })),
  });

  // An order holds stock: drop the cached catalog so "Esgotado" shows at once.
  // A sold-out error means the cached catalog was behind, so drop it too.
  if (!error || error.code === "CK010") clearCatalogCache();

  if (!error) {
    const result = data as { orders: { code: string; token: string }[] };
    return { ok: true, orders: result.orders.map((order, index) => ({ ...order, made: names[index] === "made" })) };
  }

  // Stage 21: the coupon failed after the parts were checked ("coupon" hint).
  if (error.code === "CK020") {
    return { ok: false, message: couponProblemText(error.details), coupon: couponProblemText(error.details) };
  }

  // create_checkout says the part in the hint ("part:1").
  const partIndex = Number(/^part:(\d)$/.exec(error.hint ?? "")?.[1] ?? -1);
  const part = names[partIndex];
  switch (error.code) {
    case "CK010":
      return { ok: false, message: "Alguns itens acabaram. Ajustamos seu carrinho.", soldOut: productIds(error.details) };
    case "CK015":
      return { ok: false, message: "Alguns itens estão indisponíveis nesta loja. Revise o carrinho.", unavailable: productIds(error.details) };
    case "CK012":
      return { ok: false, message: "Você já tem pedidos aguardando. Fale com a loja pelo WhatsApp." };
    case "CK013":
      return {
        ok: false,
        message: "Escolha outro horário para a encomenda.",
        fieldErrors: { made_scheduled_for: ["Horário fora da antecedência ou do expediente da loja"] },
      };
    case "CK014":
      return { ok: false, message: "Esta loja não está recebendo pedidos agora. Escolha outra no carrinho." };
    case "CK017":
      return error.details === "misto" || error.details === "separar" || !part
        ? { ok: false, message: "Os itens do carrinho não combinam. Revise o carrinho e tente de novo." }
        : {
            ok: false,
            message: "Confira os campos destacados.",
            fieldErrors: {
              [`${part}_fulfillment`]: [
                error.details === "entrega" ? "Itens do delivery são só para entrega" : "Itens da vitrine são só para retirada na loja",
              ],
            },
          };
    case "CK019":
      return { ok: false, message: "Esta loja não faz encomendas. Escolha outra loja para a encomenda no carrinho." };
    case "CK018":
      return { ok: false, message: "A entrega de encomendas mudou de loja. Atualize a página e confira." };
    case "CK016":
      // A quote expired between the check above and the insert (rare).
      return { ok: false, message: "A taxa de entrega precisa ser calculada de novo. Envie de novo." };
    case "CK011": {
      const field = FIELD_BY_DETAIL[error.details ?? ""];
      return field
        ? { ok: false, message: "Confira os campos destacados.", fieldErrors: { [field]: ["Valor inválido"] } }
        : { ok: false, message: "Seu carrinho tem itens inválidos. Revise e tente de novo." };
    }
    default:
      console.error(`create_checkout: ${error.code} ${error.message}`);
      return { ok: false, message: SEND_FAILED };
  }
}
