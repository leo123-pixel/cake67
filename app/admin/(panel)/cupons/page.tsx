import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "@/components/admin/status-badge";
import { listAdminCoupons } from "@/lib/admin/coupons";
import { requireAdmin } from "@/lib/auth";
import { COUPON_CHANNEL_LABELS, formatCouponValue, type CouponChannel, type CouponStatus } from "@/lib/coupons";
import { formatDateTime } from "@/lib/datetime";
import { formatBRL } from "@/lib/money";

export const metadata: Metadata = { title: "Cupons" };

const STATUS: Record<CouponStatus, { label: string; tone: "green" | "amber" | "gray" | "red" }> = {
  vigente: { label: "Vigente", tone: "green" },
  agendado: { label: "Agendado", tone: "amber" },
  encerrado: { label: "Encerrado", tone: "gray" },
  esgotado: { label: "Esgotado", tone: "red" },
  inativo: { label: "Inativo", tone: "gray" },
};

export default async function CouponsPage() {
  const { supabase } = await requireAdmin();
  const coupons = await listAdminCoupons(supabase);

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-3xl text-olive">Cupons de desconto</h1>
          <p className="text-sm text-cocoa-soft">
            O cliente digita o código no checkout. O desconto vale só para os produtos, nunca para a entrega.
          </p>
        </div>
        <Link href="/admin/cupons/novo" className="btn btn-primary">
          Novo cupom
        </Link>
      </header>
      {coupons.length === 0 ? (
        <p className="text-cocoa-soft">Nenhum cupom cadastrado.</p>
      ) : (
        <ul className="divide-y divide-cocoa/10 rounded-2xl border border-cocoa/10 bg-white">
          {coupons.map((coupon) => (
            <li key={coupon.id}>
              <Link href={`/admin/cupons/${coupon.id}`} className="block space-y-1 px-4 py-3 hover:bg-linen">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-olive tabular-nums">{coupon.code}</span>
                  <span className="text-sm">
                    {formatCouponValue(coupon.kind, coupon.value)} de desconto{coupon.pix_only && " só no Pix"}
                  </span>
                  <StatusBadge tone={STATUS[coupon.status].tone}>{STATUS[coupon.status].label}</StatusBadge>
                </span>
                <span className="block text-sm text-cocoa-soft">
                  {coupon.channels.map((channel) => COUPON_CHANNEL_LABELS[channel as CouponChannel] ?? channel).join(", ")}
                  {" · "}
                  {coupon.max_uses ? `${coupon.uses} de ${coupon.max_uses} usos` : `${coupon.uses} ${coupon.uses === 1 ? "uso" : "usos"}`}
                  {coupon.once_per_customer && " · 1 por cliente"}
                  {coupon.min_subtotal_cents && ` · mínimo ${formatBRL(coupon.min_subtotal_cents)}`}
                  {coupon.ends_at && ` · até ${formatDateTime(coupon.ends_at)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
