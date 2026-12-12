import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CourierPanel } from "@/components/admin/orders/courier-panel";
import { OrderActions } from "@/components/admin/orders/order-actions";
import { StatusBadge } from "@/components/admin/status-badge";
import { getConfirmationTemplate, getOrder } from "@/lib/admin/orders";
import { requireStaff } from "@/lib/auth";
import { formatDateTime, formatPickup } from "@/lib/datetime";
import { courierSetup } from "@/lib/delivery/courier";
import { courierCost, courierHistory, isActive, latestCall } from "@/lib/delivery/courier-status";
import { siteUrl } from "@/lib/env";
import { pixPrice } from "@/lib/coupons";
import { formatBRL } from "@/lib/money";
import { minutesLeft, STATUS_LABELS, STATUS_TONES } from "@/lib/order-status";
import { describeMethod, describePaid, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_TONES } from "@/lib/payments/labels";
import { formatWhatsapp } from "@/lib/phone";
import { formatTaxId } from "@/lib/tax-id";
import { describeItem, renderConfirmationMessage, whatsappLink } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Pedido" };

type Props = { params: Promise<{ id: string }> };

export default async function OrderDetailPage({ params }: Props) {
  const { supabase } = await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  // RLS hides orders from other stores: they come back as not found.
  const [detail, confirmationTemplate] = await Promise.all([getOrder(supabase, id), getConfirmationTemplate(supabase)]);
  if (!detail) notFound();
  const { order, items, events, paymentEvents, linked, paidWith, courierCalls } = detail;
  const moneyIn = order.payment_status === "pago" || order.payment_status === "conferir";

  const left = order.status === "novo" ? minutesLeft(order.expires_at) : null;
  const greeting = `Olá, ${order.customer_name}! Sobre o pedido ${order.code} da Cake 67…`;
  // The customer's own link: the token only goes to the customer's WhatsApp.
  const trackingUrl = `${siteUrl()}/pedido/${encodeURIComponent(order.code)}?t=${order.public_token}`;
  const notifyHref = order.store
    ? whatsappLink(order.customer_whatsapp, renderConfirmationMessage(confirmationTemplate, { ...order, store: order.store }, trackingUrl))
    : null;

  // Stage 15 (AD-030): Juma courier, only for Juma deliveries (D1). Stage 20:
  // a Natal preorder is delivered by Juma too.
  const jumaDelivery =
    order.fulfillment === "entrega" && (!order.has_made_to_order || order.seasonal_preorder) && !order.own_delivery;
  const courierCall = latestCall(courierCalls);
  const showCourier = jumaDelivery && (courierCall !== null || ["confirmado", "em_producao", "pronto"].includes(order.status));
  const courierBlocker = showCourier ? courierProblem(order) : null;
  // P2: what the customer paid for the delivery against what Juma charged.
  const cost = jumaDelivery ? courierCost(order.delivery_fee_cents, courierCalls) : null;
  const hasActiveCourier = courierCall !== null && isActive(courierCall.state);

  // Order events and courier calls in one timeline.
  const history = [
    ...events.map((event) => ({
      key: `e${event.id}`,
      at: event.created_at,
      text: `${STATUS_LABELS[event.to_status]} · ${event.actor_name}`,
      note: event.note,
    })),
    ...courierCalls.flatMap((call) =>
      courierHistory(call).map((entry, index) => ({ key: `c${call.id}-${index}`, at: entry.at, text: entry.text, note: null })),
    ),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <Link href="/admin/pedidos" className="inline-flex min-h-11 items-center text-sm text-olive underline">
          ← Pedidos
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl text-olive tabular-nums">{order.code}</h1>
          <StatusBadge tone={STATUS_TONES[order.status]}>{STATUS_LABELS[order.status]}</StatusBadge>
          {left !== null && <StatusBadge tone={left < 30 ? "red" : "amber"}>expira em {left} min</StatusBadge>}
          {order.payment_status && (
            <StatusBadge tone={PAYMENT_STATUS_TONES[order.payment_status]}>{PAYMENT_STATUS_LABELS[order.payment_status]}</StatusBadge>
          )}
        </div>
        <p className="text-sm text-cocoa-soft">
          {order.store?.name} · feito {formatDateTime(order.created_at)}
        </p>
      </header>

      {linked.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-olive/30 bg-olive/5 p-4">
          <h2 className="text-xl text-olive">Outra parte do mesmo pedido</h2>
          <p className="text-sm text-cocoa-soft">
            O cliente fez um checkout com duas partes (pronta entrega e encomenda). Cada parte é um pedido, com data e status próprios.
          </p>
          <ul className="space-y-1 text-sm">
            {linked.map((part) => (
              <li key={part.id} className="flex flex-wrap items-center gap-2">
                <Link href={`/admin/pedidos/${part.id}`} className="font-medium text-olive underline tabular-nums">
                  {part.code}
                </Link>
                <StatusBadge tone={STATUS_TONES[part.status]}>{STATUS_LABELS[part.status]}</StatusBadge>
                <span>
                  {part.has_made_to_order ? "Encomenda" : part.fulfillment === "entrega" ? "Delivery" : "Vitrine"}
                  {part.store ? ` · ${part.store.name}` : ""}
                  {part.scheduled_for ? ` · ${formatPickup(part.scheduled_for)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <OrderActions
        orderId={order.id}
        status={order.status}
        hasMadeToOrder={order.has_made_to_order}
        notifyHref={notifyHref}
        paidText={moneyIn ? describePaid(order.amount_cents, order.paid_amount_cents) : null}
        hasActiveCourier={hasActiveCourier}
      />

      {showCourier && <CourierPanel orderId={order.id} status={order.status} call={courierCall} blocker={courierBlocker} />}

      {order.payment_status && (
        <section className="space-y-2 rounded-2xl border border-cocoa/10 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl text-olive">Pagamento online</h2>
            <StatusBadge tone={PAYMENT_STATUS_TONES[order.payment_status]}>{PAYMENT_STATUS_LABELS[order.payment_status]}</StatusBadge>
          </div>
          {paidWith.length > 0 && (
            <p className="text-sm">
              Pago no mesmo link que {paidWith.join(", ")}. O valor cobrado abaixo é o deste pedido; a transação fica no
              pedido {order.transaction_nsu ? "atual" : "que abriu o link"}.
            </p>
          )}
          {order.payment_note && (
            <p role="alert" className="rounded-xl bg-raspberry/10 p-3 text-sm text-raspberry">
              {order.payment_note}
            </p>
          )}
          {order.status === "cancelado" && order.payment_status === "pago" && (
            <p role="alert" className="rounded-xl bg-raspberry/10 p-3 text-sm text-raspberry">
              Pedido cancelado com pagamento recebido: faça o estorno pelo app ou pela Conta Web da InfinitePay.
            </p>
          )}
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-cocoa-soft">Valor cobrado</dt>
            <dd className="tabular-nums">{order.amount_cents === null ? "—" : formatBRL(order.amount_cents)}</dd>
            {moneyIn && (
              <>
                <dt className="text-cocoa-soft">Forma</dt>
                <dd>{describeMethod(order.capture_method, order.installments)}</dd>
                <dt className="text-cocoa-soft">Valor pago</dt>
                <dd className="tabular-nums">{describePaid(order.amount_cents, order.paid_amount_cents)}</dd>
                {order.paid_at && (
                  <>
                    <dt className="text-cocoa-soft">Pago em</dt>
                    <dd>{formatDateTime(order.paid_at)}</dd>
                  </>
                )}
                {order.transaction_nsu && (
                  <>
                    <dt className="text-cocoa-soft">Transação</dt>
                    <dd className="break-all">{order.transaction_nsu}</dd>
                  </>
                )}
              </>
            )}
            {order.payment_status === "aguardando_pagamento" && order.payment_valid_until && (
              <>
                <dt className="text-cocoa-soft">Link vale até</dt>
                <dd>{formatDateTime(order.payment_valid_until)}</dd>
              </>
            )}
            <dt className="text-cocoa-soft">Conta</dt>
            <dd>{order.payment_handle ? "$" + order.payment_handle : "—"}</dd>
          </dl>
          {order.receipt_url && (
            <a href={order.receipt_url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
              Ver comprovante
            </a>
          )}
          {paymentEvents.length > 0 && (
            <details className="text-sm">
              <summary className="min-h-11 cursor-pointer py-2 text-cocoa-soft">Registro da InfinitePay ({paymentEvents.length})</summary>
              <ol className="space-y-1">
                {paymentEvents.map((event) => (
                  <li key={event.id}>
                    <span className="text-cocoa-soft">{formatDateTime(event.created_at)}</span> · {event.source} · {event.kind}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-2xl border border-cocoa/10 bg-white p-4">
          <h2 className="text-xl text-olive">Cliente</h2>
          <p className="font-medium">{order.customer_name}</p>
          <p className="text-sm">WhatsApp {formatWhatsapp(order.customer_whatsapp)}</p>
          {order.customer_tax_id && <p className="text-sm">CPF/CNPJ {formatTaxId(order.customer_tax_id)}</p>}
          <a
            href={whatsappLink(order.customer_whatsapp, greeting)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            WhatsApp do cliente
          </a>
        </div>

        <div className="space-y-2 rounded-2xl border border-cocoa/10 bg-white p-4">
          <h2 className="text-xl text-olive">{order.fulfillment === "entrega" ? "Entrega" : "Retirada"}</h2>
          <p className="font-medium">{order.scheduled_for ? formatPickup(order.scheduled_for) : "Vitrine: retirar no dia"}</p>
          {order.delivery_address && <p className="text-sm">{order.delivery_address}</p>}
          {order.fulfillment === "entrega" &&
            (order.delivery_fee_cents === null ? (
              <p className="space-x-2">
                <StatusBadge tone="amber">Taxa a combinar no WhatsApp</StatusBadge>
                {order.own_delivery && (
                  <span className="text-sm">
                    Entrega da loja (carro){order.delivery_km !== null ? ` · ${String(order.delivery_km).replace(".", ",")} km` : ""}
                  </span>
                )}
              </p>
            ) : (
              <p className="text-sm">
                {order.own_delivery
                  ? `Entrega da loja (carro)${order.delivery_km !== null ? ` · ${String(order.delivery_km).replace(".", ",")} km` : ""}`
                  : "Taxa de entrega (Juma)"}
                : {formatBRL(order.delivery_fee_cents)}
              </p>
            ))}
          {cost && (
            <p className="text-sm">
              Cobrado do cliente: {cost.chargedCents === null ? "a combinar" : formatBRL(cost.chargedCents)} · Juma:{" "}
              {formatBRL(cost.jumaCents)}
              {cost.differenceCents !== null && cost.differenceCents < 0 && (
                <span className="text-raspberry"> · a Cake 67 pagou {formatBRL(-cost.differenceCents)} a mais</span>
              )}
              {cost.differenceCents !== null && cost.differenceCents > 0 && (
                <span className="text-cocoa-soft"> · sobrou {formatBRL(cost.differenceCents)}</span>
              )}
            </p>
          )}
          {order.notes && <p className="text-sm">Obs.: {order.notes}</p>}
          <Link href={`/admin/pedidos/${order.id}/comanda`} target="_blank" className="btn btn-secondary">
            Imprimir comanda
          </Link>
        </div>
      </section>

      <section className="space-y-2 rounded-2xl border border-cocoa/10 bg-white p-4">
        <h2 className="text-xl text-olive">Itens</h2>
        <ul className="divide-y divide-cocoa/10 text-sm">
          {items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3 py-2">
              <span>
                {describeItem(item)}
                {item.options?.message && <span className="block text-raspberry">Frase: “{item.options.message}”</span>}
              </span>
              <span className="shrink-0 tabular-nums">{formatBRL(item.total_cents)}</span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between border-t border-cocoa/10 pt-2 font-medium">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatBRL(order.subtotal_cents)}</span>
        </p>
        {order.discount_cents > 0 && (
          <p className="flex justify-between text-sm text-olive">
            <span>Cupom {order.coupon_code}</span>
            <span className="tabular-nums">-{formatBRL(order.discount_cents)}</span>
          </p>
        )}
        {order.pix_discount_cents > 0 && (
          <p className="flex justify-between text-sm text-olive">
            <span>Cupom {order.coupon_code}, só no Pix</span>
            <span className="tabular-nums">-{formatBRL(order.pix_discount_cents)}</span>
          </p>
        )}
        {(order.discount_cents > 0 || order.pix_discount_cents > 0) && order.fulfillment === "retirada" && (
          <p className="flex justify-between border-t border-cocoa/10 pt-2 text-lg font-medium">
            <span>Total</span>
            <span className="tabular-nums">{formatBRL(order.total_cents)}</span>
          </p>
        )}
        {order.fulfillment === "entrega" && (
          <>
            <p className="flex justify-between text-sm">
              <span>Entrega</span>
              <span className="tabular-nums">{order.delivery_fee_cents === null ? "a combinar" : formatBRL(order.delivery_fee_cents)}</span>
            </p>
            <p className="flex justify-between border-t border-cocoa/10 pt-2 text-lg font-medium">
              <span>Total</span>
              <span className="tabular-nums">
                {formatBRL(order.total_cents)}
                {order.delivery_fee_cents === null && <span className="text-sm font-normal"> + entrega</span>}
              </span>
            </p>
          </>
        )}
        {/* Stage 22 (AD-038): not paid on the site yet, so the team charges by the method. */}
        {order.pix_discount_cents > 0 && (
          <p role="note" className="rounded-xl bg-olive/10 p-3 text-sm text-olive-dark">
            Cupom {order.coupon_code} vale só no Pix: cobre{" "}
            <strong className="tabular-nums">{formatBRL(pixPrice(order.total_cents, order.pix_discount_cents))}</strong> no Pix ou{" "}
            <strong className="tabular-nums">{formatBRL(order.total_cents)}</strong> no cartão
            {order.fulfillment === "entrega" && order.delivery_fee_cents === null && ", mais a entrega"}.
          </p>
        )}
      </section>

      <section className="space-y-2 rounded-2xl border border-cocoa/10 bg-white p-4">
        <h2 className="text-xl text-olive">Histórico</h2>
        <ol className="space-y-1 text-sm">
          {history.map((entry) => (
            <li key={entry.key}>
              <span className="text-cocoa-soft">{formatDateTime(entry.at)}</span> · {entry.text}
              {entry.note && <span className="text-cocoa-soft"> · {entry.note}</span>}
            </li>
          ))}
        </ol>
      </section>
    </section>
  );
}

type OrderRow = NonNullable<Awaited<ReturnType<typeof getOrder>>>["order"];

// Why the panel cannot call Juma for this order; the database checks the same
// (CK052, CK057) when the button is pressed.
function courierProblem(order: OrderRow): string | null {
  const setup = courierSetup();
  if (!setup.ok) return `Chamar pelo painel ainda não está ligado: ${setup.problem} Chame pelo sistema da Juma.`;
  const store = order.store;
  if (!store?.address_street || !store.address_number || !store.address_district || !store.delivery_category_id) {
    return "A loja não está configurada para a Juma (endereço em campos ou categoria). Confira em Lojas.";
  }
  if (!order.delivery_street || !order.delivery_number || !order.delivery_district) {
    return "Pedido sem endereço em campos. Chame o entregador pelo sistema da Juma.";
  }
  return null;
}
