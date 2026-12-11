import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getAdminCoupon } from "@/lib/admin/coupons";
import { requireAdmin } from "@/lib/auth";
import { CouponForm } from "../coupon-form";

export const metadata: Metadata = { title: "Cupom" };

type Props = { params: Promise<{ id: string }> };

// "novo" creates a coupon; any other segment must be an existing id.
export default async function CouponPage({ params }: Props) {
  const { supabase } = await requireAdmin();
  const { id } = await params;

  let coupon;
  if (id !== "novo") {
    if (!z.uuid().safeParse(id).success) notFound();
    coupon = await getAdminCoupon(supabase, id);
    if (!coupon) notFound();
  }

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <Link href="/admin/cupons" className="inline-flex min-h-11 items-center text-sm text-olive underline">
          ← Cupons
        </Link>
        <h1 className="text-3xl text-olive">{coupon?.code ?? "Novo cupom"}</h1>
        {coupon && (
          <p className="text-sm text-cocoa-soft">
            {coupon.uses === 0
              ? "Ainda não foi usado."
              : `Usado em ${coupon.uses} ${coupon.uses === 1 ? "pedido" : "pedidos"} (sem contar cancelados e expirados). Mudanças valem só para os próximos pedidos.`}
          </p>
        )}
      </header>
      <CouponForm coupon={coupon ?? undefined} />
    </section>
  );
}
