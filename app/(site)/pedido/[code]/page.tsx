import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderTimeline } from "@/components/site/order-timeline";
import { PayButton } from "@/components/site/pay-button";
import { PaymentPoll } from "@/components/site/payment-poll";
import { refreshCourierForCustomer } from "@/lib/delivery/courier";
import {
  CUSTOMER_STAGE_LABELS,
  CUSTOMER_STAGE_TEXT,
  CUSTOMER_STAGES,
  type CustomerCourier,
} from "@/lib/delivery/courier-status";
import { pixPrice } from "@/lib/coupons";
import { formatBRL } from "@/lib/money";
import { describeMethod, describePaid } from "@/lib/payments/labels";
import { onlinePaymentReady } from "@/lib/payments/server";
import { publicStatus } from "@/lib/order-status";
import { buildTimeline } from "@/lib/order-timeline";
import { getOrderCourier, getOrderPublic, getPublicSettings, type LinkedOrder } from "@/lib/storefront";
import { formatDateTime } from "@/lib/datetime";
import {
  describeConfirmedFulfillment,
  describeFulfillment,
  describeItem,
  renderOrderMessage,
  whatsappLink,
} from "@/lib/whatsapp";

// Stage 14 (AD-023): the other part of the same checkout.
function LinkedPart({ order, paidTogether }: { order: LinkedOrder; paidTogether: boolean }) {
  const kind = order.has_made_to_order ? "Encomenda" : order.fulfillment === "entrega" ? "Delivery" : "Vitrine";
  const paid = order.payment_status === "pago" || order.payment_status === "conferir";
  const payable = order.status === "novo" && !paid && onlinePaymentReady(order.handle);
  const href = `/pedido/${order.code}?t=${order.token}`;
  return (
    <section className="space-y-3 rounded-3xl border border-olive/30 bg-white p-5">
      <p className="text-xs font-medium tracking-[0.32em] text-raspberry uppercase">{kind} · outra parte do seu pedido</p>
      <p className="font-medium">
        <Link href={href} className="text-olive underline tabular-nums">
          {order.code}
        </Link>{" "}
        · {order.store_name}
        {order.scheduled_for && ` · ${formatDateTime(order.scheduled_for)}`}
      </p>
      <p className="text-sm">
        {paidTogether
          ? "Paga junto com este pedido."
          : paid
            ? "Pagamento recebido."
            : payable
              ? `Falta pagar ${formatBRL(order.total_cents)}${order.fulfillment === "entrega" ? " (com a entrega)" : ""}${
                  order.pix_discount_cents ? `, ou ${formatBRL(pixPrice(order.total_cents, order.pix_discount_cents))} no Pix` : ""
                }.`
              : order.status === "novo"
                ? "Finalize esta parte pelo WhatsApp na página dela."
                : publicStatus(order.status, order.fulfillment).title}
      </p>
      {payable && !paidTogether ? (
        <PayButton code={order.code} token={order.token} label={`Pagar ${kind.toLowerCase()} (${order.store_name})`} />
      ) : (
        <Link href={href} className="btn btn-secondary w-full">
          Ver {kind.toLowerCase()}
        </Link>
      )}
    </section>
  );
}

// Stage 15 (D11): where the Juma courier is, in the customer's words, and the
// tracking link. No driver data. Like the timeline, it does not update by itself.
function CourierStatus({ courier }: { courier: CustomerCourier }) {
  const current = CUSTOMER_STAGES.indexOf(courier.stage);
  return (
    <section className="space-y-4 rounded-3xl border border-olive/30 bg-white p-5">
      <p className="text-xs font-medium tracking-[0.32em] text-raspberry uppercase">Entrega</p>
      <ol className="space-y-2">
        {CUSTOMER_STAGES.map((stage, index) => (
          <li
            key={stage}
            aria-current={index === current ? "step" : undefined}
            className={`flex items-center gap-3 text-sm ${index > current ? "text-cocoa-soft" : ""} ${index === current ? "font-medium text-olive-dark" : ""}`}
          >
            <span
              aria-hidden
              className={`size-3 shrink-0 rounded-full ${index <= current ? "bg-olive" : "border border-cocoa/30"}`}
            />
            {CUSTOMER_STAGE_LABELS[stage]}
          </li>
        ))}
      </ol>
      {courier.trackingUrl && (
        <a href={courier.trackingUrl} target="_blank" rel="noopener noreferrer" className="btn w-full bg-olive text-linen hover:bg-olive-dark">
          Acompanhar entrega
        </a>
      )}
      <p className="text-xs text-cocoa-soft">
        Atualizado em {formatDateTime(courier.updatedAt)}. Recarregue a página para ver a situação mais nova.
      </p>
    </section>
  );
}

async function loadCourier(code: string, token: string): Promise<CustomerCourier | null> {
  try {
    // At most one round of questions to Juma every 30 s per call (D8).
    await refreshCourierForCustomer(code, token);
  } catch (error) {
    console.error(`courier refresh ${code}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return getOrderCourier(code, token);
}

export const metadata: Metadata = {
  title: "Seu pedido",
  robots: { index: false, follow: false },
  referrer: "origin",
};

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ t?: string; pagamento?: string }> };

export default async function OrderPage({ params, searchParams }: Props) {
  const [{ code }, { t, pagamento }] = await Promise.all([params, searchParams]);
  const order = await getOrderPublic(code, t ?? "");
  if (!order) notFound();

  // Stage 12: online payment (InfinitePay). The database says whether the order
  // can be paid; the server says whether the store's key is configured.
  const payment = order.payment;
  const paid = payment.status === "pago";
  const review = payment.status === "conferir";
  const payable = order.status === "novo" && onlinePaymentReady(payment.handle);
  const confirming = payable && payment.status === "aguardando_pagamento" && pagamento === "retorno";

  const jumaDelivery = order.fulfillment === "entrega" && !order.has_made_to_order && !order.own_delivery;
  const [settings, courier] = await Promise.all([
    getPublicSettings(),
    jumaDelivery && order.status === "pronto" ? loadCourier(order.code, t ?? "") : null,
  ]);
  const status = courier
    ? { title: CUSTOMER_STAGE_LABELS[courier.stage], text: CUSTOMER_STAGE_TEXT[courier.stage] }
    : publicStatus(order.status, order.fulfillment);
  const statusText =
    order.status !== "novo"
      ? status.text
      : paid || review
        ? "Seu pagamento chegou. A loja vai confirmar o pedido."
        : payable
          ? order.pix_discount_cents
            ? `Falta um passo: pague pelo site ou finalize pelo WhatsApp. No Pix, com o cupom, sai por ${formatBRL(pixPrice(order.total_cents, order.pix_discount_cents))}.`
            : "Falta um passo: pague pelo site com Pix ou cartão, ou finalize pelo WhatsApp."
          : status.text;
  // A new order goes to the sector that handles it; afterwards, questions go to the SAC.
  const isNew = order.status === "novo";
  const discount = order.discount_cents ?? 0;
  // Stage 22 (AD-038): discount of a Pix-only coupon, still waiting for Pix.
  const pixDiscount = order.pix_discount_cents ?? 0;
  const pixTotal = pixDiscount > 0 && (
    <p className="flex justify-between text-lg font-medium text-olive">
      <span>{order.fulfillment === "entrega" && order.delivery_fee_cents === null ? "No Pix, sem a entrega" : "No Pix"}</span>
      <span className="tabular-nums">{formatBRL(pixPrice(order.total_cents, pixDiscount))}</span>
    </p>
  );
  const link = isNew
    ? whatsappLink(
        order.store.whatsapp,
        renderOrderMessage(settings.order_whatsapp_template, order, settings.reservation_minutes) +
          (paid ? "\n\nPagamento feito pelo site." : ""),
      )
    : whatsappLink(order.store.support_whatsapp, `Olá, Cake 67! Sobre o pedido ${order.code}…`);

  return (
    <div className="bg-linen text-cocoa">
      <section className="mx-auto max-w-2xl space-y-6 px-4 py-12 sm:px-8">
        <header className="space-y-2">
          <p className="text-xs font-medium tracking-[0.32em] text-raspberry uppercase">{status.title}</p>
          <h1 className="text-4xl text-olive tabular-nums">{order.code}</h1>
          <p>{statusText}</p>
        </header>

        {courier && <CourierStatus courier={courier} />}

        {(paid || review) && (
          <section role="status" className="space-y-1 rounded-3xl bg-olive/10 p-5">
            <p className="font-medium text-olive-dark">
              {paid ? "Pagamento recebido" : "Recebemos um pagamento e a loja vai conferir"}
            </p>
            <p className="text-sm">
              {describeMethod(payment.method, payment.installments)} · {describePaid(payment.amount_cents, payment.paid_amount_cents)}
            </p>
            {paid && isNew && <p className="text-sm">A loja vai confirmar seu pedido.</p>}
            {payment.receipt_url && (
              <a href={payment.receipt_url} target="_blank" rel="noopener noreferrer" className="text-sm text-olive underline">
                Ver comprovante
              </a>
            )}
          </section>
        )}
        {confirming && (
          <p role="status" className="rounded-3xl bg-peach-light p-5">
            Confirmando pagamento… Esta página atualiza sozinha.
            <PaymentPoll />
          </p>
        )}
        {payable && pagamento === "falhou" && (
          <p role="alert" className="rounded-3xl bg-raspberry/10 p-5 text-raspberry">
            Não conseguimos abrir o pagamento agora. Tente de novo ou finalize pelo WhatsApp.
          </p>
        )}
        {payable && payment.status === "expirado" && (
          <p className="rounded-3xl bg-peach-light p-5">O link de pagamento expirou. Gere um novo para pagar.</p>
        )}

        {isNew && payable && !confirming ? (
          <div className="space-y-3">
            <PayButton code={order.code} token={t ?? ""} />
            <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-secondary w-full">
              Finalizar no WhatsApp
            </a>
          </div>
        ) : isNew && (paid || review || confirming) ? (
          <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-secondary w-full">
            Avisar a loja no WhatsApp
          </a>
        ) : isNew ? (
          <a href={link} target="_blank" rel="noopener noreferrer" className="btn w-full bg-olive text-lg text-linen hover:bg-olive-dark">
            Finalizar no WhatsApp
          </a>
        ) : (
          <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-secondary w-full">
            Falar com a loja
          </a>
        )}

        {order.linked.map((linked) => (
          <LinkedPart key={linked.code} order={linked} paidTogether={(payment.paid_with ?? []).includes(linked.code)} />
        ))}

        <OrderTimeline timeline={buildTimeline(order)} />

        <section className="space-y-3 rounded-3xl border border-cocoa/10 bg-white p-5">
          <p className="text-sm text-cocoa-soft">
            {order.store.name} · {order.store.address}
          </p>
          <p className="font-medium">
            {isNew ? describeFulfillment(order, settings.reservation_minutes) : describeConfirmedFulfillment(order)}
          </p>
          <ul className="space-y-1 border-t border-cocoa/10 pt-3 text-sm">
            {order.items.map((item, index) => (
              <li key={index} className="flex justify-between gap-3">
                <span>{describeItem(item)}</span>
                <span className="shrink-0 tabular-nums">{formatBRL(item.total_cents)}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-cocoa/10 pt-2 font-medium">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatBRL(order.subtotal_cents)}</span>
          </p>
          {discount > 0 && (
            <p className="flex justify-between text-sm text-olive">
              <span>Cupom {order.coupon_code}</span>
              <span className="tabular-nums">-{formatBRL(discount)}</span>
            </p>
          )}
          {pixDiscount > 0 && (
            <p className="flex justify-between text-sm text-olive">
              <span>Cupom {order.coupon_code}, só no Pix</span>
              <span className="tabular-nums">-{formatBRL(pixDiscount)}</span>
            </p>
          )}
          {(discount > 0 || pixDiscount > 0) && order.fulfillment === "retirada" && (
            <>
              <p className="flex justify-between border-t border-cocoa/10 pt-2 text-lg font-medium">
                <span>Total</span>
                <span className="tabular-nums">{formatBRL(order.total_cents)}</span>
              </p>
              {pixTotal}
            </>
          )}
          {order.fulfillment === "entrega" &&
            (order.delivery_fee_cents === null ? (
              <>
                <p className="text-sm text-cocoa-soft">Taxa de entrega combinada no WhatsApp.</p>
                {pixTotal}
              </>
            ) : (
              <>
                <p className="flex justify-between text-sm">
                  <span>
                    Entrega
                    {order.own_delivery && ` da loja${order.delivery_km !== null ? ` · ${order.delivery_km.toLocaleString("pt-BR")} km` : ""}`}
                  </span>
                  <span className="tabular-nums">{formatBRL(order.delivery_fee_cents)}</span>
                </p>
                <p className="flex justify-between border-t border-cocoa/10 pt-2 text-lg font-medium">
                  <span>Total</span>
                  <span className="tabular-nums">{formatBRL(order.total_cents)}</span>
                </p>
                {pixTotal}
              </>
            ))}
        </section>

        <p className="text-sm text-cocoa-soft">
          Guarde este link para ver o pedido de novo. <Link href="/cardapio" className="underline">Voltar ao cardápio</Link>
        </p>
      </section>
    </div>
  );
}
