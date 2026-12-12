// Order message for the store's WhatsApp (SPEC §5), from the template in settings.
import { pixPrice } from "@/lib/coupons";
import { formatPickup } from "@/lib/datetime";
import { formatBRL } from "@/lib/money";
import { formatWhatsapp } from "@/lib/phone";
import { formatKg } from "@/lib/weight";

export type OrderItemSummary = {
  name: string;
  type: "vitrine" | "vitrine_kg" | "bolo_kg" | "cento" | "kit";
  qty: number;
  total_cents: number;
  options: {
    weight_kg?: number;
    // Weighed showcase cake (stage 10).
    weight_g?: number;
    format?: string;
    addons?: { name: string }[];
    message?: string | null;
  } | null;
};

export type OrderSummary = {
  code: string;
  fulfillment: "retirada" | "entrega";
  delivery_address: string | null;
  scheduled_for: string | null;
  customer_name: string;
  customer_whatsapp: string;
  notes: string | null;
  subtotal_cents: number;
  // Stage 11: null = to be agreed on WhatsApp (and always null on pickup).
  delivery_fee_cents: number | null;
  total_cents: number;
  // Stage 21 (AD-037): coupon discount over the products (0 without coupon).
  discount_cents?: number;
  coupon_code?: string | null;
  // Stage 22 (AD-038): discount of a Pix-only coupon, still waiting for Pix
  // (0 once paid on the site, or without such a coupon).
  pix_discount_cents?: number;
  // whatsapp is the sector that handles the order (spec 08, D1); support is the SAC.
  store: { name: string; address: string; whatsapp: string; support_whatsapp: string };
  items: OrderItemSummary[];
};

function kg(weight: number) {
  return `${String(weight).replace(".", ",")} kg`;
}

export function describeItem(item: OrderItemSummary): string {
  const options = item.options ?? {};
  if (item.type === "cento") return `${item.qty} un. ${item.name}`;
  if (item.type === "vitrine_kg" && options.weight_g) return `${item.qty}x ${item.name} ${formatKg(options.weight_g)}`;
  if (item.type === "bolo_kg") {
    const details = [options.weight_kg ? kg(options.weight_kg) : null, options.format, ...(options.addons ?? []).map((a) => a.name)]
      .filter(Boolean)
      .join(", ");
    return `${item.qty}x ${item.name}${details ? ` ${details}` : ""}`;
  }
  return `${item.qty}x ${item.name}`;
}

export function describeFulfillment(order: OrderSummary, reservationMinutes: number): string {
  const when = order.scheduled_for ? ` em ${formatPickup(order.scheduled_for)}` : "";
  if (order.fulfillment === "entrega") {
    const address = order.delivery_address ? ` · Endereço: ${order.delivery_address}` : "";
    return order.delivery_fee_cents === null ? `Quero entrega (taxa a combinar)${when}${address}` : `Entrega${when}${address}`;
  }
  if (when) return `Retirada${when}`;
  const hours = reservationMinutes / 60;
  return `Retirada em até ${Number.isInteger(hours) ? `${hours} h` : `${reservationMinutes} min`}`;
}

// Fee and total, after the subtotal (stage 11). Empty on pickup without a
// coupon; with a coupon (stage 21) the total always shows. Stage 22: with a
// Pix-only coupon, the Pix price follows the total.
export function describeDeliveryFee(
  order: Pick<OrderSummary, "fulfillment" | "delivery_fee_cents" | "total_cents" | "discount_cents" | "pix_discount_cents">,
): string {
  const pix = order.pix_discount_cents ?? 0;
  const discounted = (order.discount_cents ?? 0) > 0 || pix > 0;
  const pixLine = pix > 0 ? `\nNo Pix: ${formatBRL(pixPrice(order.total_cents, pix))}` : "";
  if (order.fulfillment !== "entrega") return discounted ? `Total: ${formatBRL(order.total_cents)}${pixLine}` : "";
  if (order.delivery_fee_cents === null) {
    return discounted
      ? `Entrega: taxa a combinar\nTotal sem a entrega: ${formatBRL(order.total_cents)}${pixLine && `${pixLine} + entrega`}`
      : "Entrega: taxa a combinar";
  }
  return `Entrega: ${formatBRL(order.delivery_fee_cents)}\nTotal: ${formatBRL(order.total_cents)}${pixLine}`;
}

// Subtotal of the products, and the coupon below it (stage 21). Stage 22: a
// Pix-only coupon says so.
export function describeSubtotal(
  order: Pick<OrderSummary, "subtotal_cents" | "discount_cents" | "coupon_code" | "pix_discount_cents">,
): string {
  const subtotal = formatBRL(order.subtotal_cents);
  const label = order.coupon_code ? `Cupom ${order.coupon_code}` : "Cupom";
  if (order.pix_discount_cents) return `${subtotal}\n${label} (só no Pix): -${formatBRL(order.pix_discount_cents)}`;
  if (!order.discount_cents) return subtotal;
  return `${subtotal}\n${label}: -${formatBRL(order.discount_cents)}`;
}

function describeNotes(order: OrderSummary): string {
  const phrases = order.items
    .map((item) => item.options?.message)
    .filter((message): message is string => Boolean(message))
    .map((message) => `frase "${message}"`);
  const parts = [...phrases, order.notes].filter(Boolean);
  return parts.length ? `Obs.: ${parts.join(" · ")}` : "";
}

export function renderOrderMessage(template: string, order: OrderSummary, reservationMinutes: number): string {
  const values: Record<string, string> = {
    codigo: order.code,
    loja: order.store.address,
    entrega: describeFulfillment(order, reservationMinutes),
    itens: order.items.map((item) => `${describeItem(item)} – ${formatBRL(item.total_cents)}`).join("\n"),
    subtotal: describeSubtotal(order),
    taxa_entrega: describeDeliveryFee(order),
    nome: order.customer_name,
    whatsapp: formatWhatsapp(order.customer_whatsapp),
    observacoes: describeNotes(order),
  };
  return fillTemplate(template, values);
}

// A line that is only an empty variable disappears (e.g. {taxa_entrega} on pickup).
function fillTemplate(template: string, values: Record<string, string>): string {
  return template
    .split("\n")
    .filter((line) => {
      const only = /^\{(\w+)\}$/.exec(line.trim());
      return !(only && values[only[1]] === "");
    })
    .join("\n")
    .replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)
    .replace(/\n+$/, "");
}

export type TemplateSpec = {
  variables: Readonly<Record<string, string>>;
  required: readonly string[];
};

// Variables of the editable order template (AD-011); keys match renderOrderMessage.
export const ORDER_TEMPLATE = {
  variables: {
    codigo: "Número do pedido",
    loja: "Endereço da loja",
    entrega: "Retirada ou entrega, com data e hora",
    itens: "Um item por linha, com opções e valor",
    subtotal: "Subtotal do pedido (e o cupom, se houver)",
    taxa_entrega: "Taxa de entrega e total (em pedido com entrega ou com cupom; com cupom só no Pix, também o preço no Pix)",
    nome: "Nome do cliente",
    whatsapp: "WhatsApp do cliente",
    observacoes: "Frase do bolo e observações",
  },
  required: ["codigo", "itens"],
} as const satisfies TemplateSpec;

// Variables of the confirmation message (spec 08); keys match renderConfirmationMessage.
// No amounts (spec 08; spec 11 keeps it that way).
export const CONFIRMATION_TEMPLATE = {
  variables: {
    codigo: "Número do pedido",
    nome: "Nome do cliente",
    loja: "Nome e endereço da loja",
    entrega: "Retirada ou entrega, com data e hora",
    link: "Link para acompanhar o pedido",
  },
  required: ["codigo", "link"],
} as const satisfies TemplateSpec;

export function templateProblems(template: string, spec: TemplateSpec): { missing: string[]; unknown: string[] } {
  const used = [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
  return {
    missing: spec.required.filter((name) => !used.includes(name)),
    unknown: [...new Set(used.filter((name) => !(name in spec.variables)))],
  };
}

// After confirmation the reservation window no longer applies.
export function describeConfirmedFulfillment(order: Pick<OrderSummary, "fulfillment" | "scheduled_for">): string {
  const when = order.scheduled_for ? ` em ${formatPickup(order.scheduled_for)}` : "";
  if (order.fulfillment === "entrega") return `Entrega${when}`;
  return when ? `Retirada${when}` : "Retirada na loja";
}

export type ConfirmationOrder = Pick<OrderSummary, "code" | "customer_name" | "fulfillment" | "scheduled_for"> & {
  store: { name: string; address: string };
};

export function renderConfirmationMessage(template: string, order: ConfirmationOrder, link: string): string {
  return fillTemplate(template, {
    codigo: order.code,
    nome: order.customer_name,
    loja: `${order.store.name} · ${order.store.address}`,
    entrega: describeConfirmedFulfillment(order),
    link,
  });
}

// Example order for the template preview in the panel.
export const SAMPLE_ORDER: OrderSummary = {
  code: "C67-000123",
  fulfillment: "retirada",
  delivery_address: null,
  scheduled_for: null,
  customer_name: "Ana Souza",
  customer_whatsapp: "5567999990000",
  notes: "Sem cobertura de coco",
  subtotal_cents: 4880,
  delivery_fee_cents: null,
  total_cents: 4880,
  store: { name: "Loja 1", address: "Rua Estiva, 200", whatsapp: "5567998272300", support_whatsapp: "5567993285925" },
  items: [
    { name: "Fatia Karen", type: "vitrine", qty: 2, total_cents: 4400, options: null },
    { name: "Coxinha de Morango", type: "vitrine", qty: 1, total_cents: 480, options: null },
  ],
};

export function whatsappLink(phoneDigits: string, text: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;
}
