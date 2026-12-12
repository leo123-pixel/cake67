import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PrintOnLoad } from "@/components/admin/orders/print-on-load";
import { getOrder } from "@/lib/admin/orders";
import { describeMethod } from "@/lib/payments/labels";
import { requireStaff } from "@/lib/auth";
import { formatDateTime, formatPickup } from "@/lib/datetime";
import { pixPrice } from "@/lib/coupons";
import { formatBRL } from "@/lib/money";
import { formatWhatsapp } from "@/lib/phone";
import { describeItem } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Comanda" };

type Props = { params: Promise<{ id: string }> };

// Kitchen/counter slip. Fits an 80 mm roll and prints fine on A4.
// The tax id is intentionally left out (it stays in the order detail).
export default async function OrderSlipPage({ params }: Props) {
  const { supabase } = await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const detail = await getOrder(supabase, id);
  if (!detail) notFound();
  const { order, items, linked } = detail;

  return (
    <main className="mx-auto w-full max-w-[80mm] space-y-3 bg-white p-3 font-sans text-[13px] leading-snug text-black print:p-0">
      <style>{"@page { margin: 6mm; } @media print { body { background: white; } }"}</style>
      <PrintOnLoad />

      <header className="border-b border-dashed border-black pb-2 text-center">
        <p className="text-lg font-semibold">Cake 67 · {order.store?.name}</p>
        <p className="text-2xl font-bold tabular-nums">{order.code}</p>
        <p>Feito {formatDateTime(order.created_at)}</p>
        {linked.length > 0 && <p>Junto com {linked.map((part) => part.code).join(", ")}</p>}
      </header>

      <section className="border-b border-dashed border-black pb-2">
        <p className="font-semibold uppercase">{order.fulfillment === "entrega" ? "Entrega" : "Retirada"}</p>
        <p className="text-base font-semibold">{order.scheduled_for ? formatPickup(order.scheduled_for) : "Vitrine"}</p>
        {order.delivery_address && <p>{order.delivery_address}</p>}
        <p>
          {order.customer_name} · {formatWhatsapp(order.customer_whatsapp)}
        </p>
      </section>

      <section className="space-y-1 border-b border-dashed border-black pb-2">
        {items.map((item) => (
          <div key={item.id}>
            <p className="flex justify-between gap-2">
              <span className="font-semibold">{describeItem(item)}</span>
              <span className="shrink-0 tabular-nums">{formatBRL(item.total_cents)}</span>
            </p>
            {item.options?.message && <p className="border border-black px-1 text-base font-bold">FRASE: “{item.options.message}”</p>}
          </div>
        ))}
      </section>

      {order.notes && <p className="border-b border-dashed border-black pb-2">Obs.: {order.notes}</p>}

      <p className="flex justify-between text-base font-semibold">
        <span>Subtotal</span>
        <span className="tabular-nums">{formatBRL(order.subtotal_cents)}</span>
      </p>
      {order.discount_cents > 0 && (
        <>
          <p className="flex justify-between">
            <span>Cupom {order.coupon_code}</span>
            <span className="tabular-nums">-{formatBRL(order.discount_cents)}</span>
          </p>
          {(order.fulfillment === "retirada" || order.delivery_fee_cents === null) && (
            <p className="flex justify-between text-base font-bold">
              <span>{order.fulfillment === "retirada" ? "Total" : "Total sem a entrega"}</span>
              <span className="tabular-nums">{formatBRL(order.total_cents)}</span>
            </p>
          )}
        </>
      )}
      {/* Stage 22 (AD-038): Pix-only coupon not paid on the site yet. */}
      {order.pix_discount_cents > 0 && (
        <>
          <p className="flex justify-between">
            <span>Cupom {order.coupon_code} (só no Pix)</span>
            <span className="tabular-nums">-{formatBRL(order.pix_discount_cents)}</span>
          </p>
          {(order.fulfillment === "retirada" || order.delivery_fee_cents === null) && (
            <>
              <p className="flex justify-between text-base font-bold">
                <span>{order.fulfillment === "retirada" ? "Total" : "Total sem a entrega"}</span>
                <span className="tabular-nums">{formatBRL(order.total_cents)}</span>
              </p>
              <p className="flex justify-between text-base font-bold">
                <span>{order.fulfillment === "retirada" ? "No Pix" : "No Pix, sem a entrega"}</span>
                <span className="tabular-nums">{formatBRL(pixPrice(order.total_cents, order.pix_discount_cents))}</span>
              </p>
            </>
          )}
        </>
      )}
      {order.fulfillment === "entrega" && order.delivery_fee_cents !== null && (
        <>
          <p className="flex justify-between">
            <span>
              {order.own_delivery
                ? `Entrega da loja${order.delivery_km !== null ? ` ${String(order.delivery_km).replace(".", ",")} km` : ""}`
                : "Entrega (Juma)"}
            </span>
            <span className="tabular-nums">{formatBRL(order.delivery_fee_cents)}</span>
          </p>
          <p className="flex justify-between text-base font-bold">
            <span>Total</span>
            <span className="tabular-nums">{formatBRL(order.total_cents)}</span>
          </p>
          {order.pix_discount_cents > 0 && (
            <p className="flex justify-between text-base font-bold">
              <span>No Pix</span>
              <span className="tabular-nums">{formatBRL(pixPrice(order.total_cents, order.pix_discount_cents))}</span>
            </p>
          )}
        </>
      )}
      {order.payment_status === "pago" ? (
        <p className="border-y border-black py-1 text-center text-base font-bold">
          PAGO PELO SITE · {describeMethod(order.capture_method, order.installments)}
        </p>
      ) : (
        <p className="text-center text-[11px]">
          {order.payment_status === "conferir"
            ? "Pagamento online a conferir no painel."
            : order.fulfillment === "entrega" && order.delivery_fee_cents === null
              ? "Pagamento e taxa de entrega combinados no WhatsApp."
              : "Pagamento combinado no WhatsApp."}
        </p>
      )}
    </main>
  );
}
