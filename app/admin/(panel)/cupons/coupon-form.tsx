"use client";

import { useState, useTransition } from "react";
import { Field, FormMessage } from "@/components/admin/field";
import { SubmitButton } from "@/components/admin/submit-button";
import { useAdminForm } from "@/components/admin/use-admin-form";
import { COUPON_CHANNEL_LABELS, COUPON_CHANNELS } from "@/lib/coupons";
import type { Tables } from "@/lib/database.types";
import { isoToLocalInput } from "@/lib/datetime";
import { centsToInput } from "@/lib/money";
import type { ActionState } from "@/lib/validators/common";
import { deleteCoupon, saveCoupon } from "./actions";

type Props = { coupon?: Tables<"coupons"> };

export function CouponForm({ coupon }: Props) {
  const [state, action, round] = useAdminForm(saveCoupon.bind(null, coupon?.id ?? null), { ok: false });
  const [deleting, startDelete] = useTransition();
  const [deleteState, setDeleteState] = useState<ActionState | null>(null);
  const echoed = state.values;
  const text = (key: string, saved: string | null | undefined) => (echoed ? String(echoed[key] ?? "") : (saved ?? ""));
  const date = (key: "starts_at" | "ends_at") => text(key, coupon?.[key] ? isoToLocalInput(coupon[key]) : "");
  const errors = state.fieldErrors ?? {};
  const kind = text("kind", coupon?.kind ?? "percentual");
  const savedValue = coupon ? (coupon.kind === "percentual" ? String(coupon.value) : centsToInput(coupon.value)) : "";
  const channels = echoed ? ((echoed.channels as string[] | undefined) ?? []) : (coupon?.channels ?? ["vitrine", "delivery", "encomenda", "natal"]);

  function onDelete() {
    if (!coupon || !window.confirm("Excluir este cupom?")) return;
    startDelete(async () => {
      setDeleteState(await deleteCoupon(coupon.id));
    });
  }

  return (
    <form key={round} action={action} noValidate className="space-y-6">
      <FormMessage state={state} />
      {deleteState && <FormMessage state={deleteState} />}

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Código" name="code" errors={errors.code} hint="O cliente digita no checkout. Letras e números.">
          <input
            id="code"
            name="code"
            required
            maxLength={20}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            defaultValue={text("code", coupon?.code)}
            className="field-input uppercase"
          />
        </Field>
        <Field label="Tipo de desconto" name="kind" errors={errors.kind}>
          <select id="kind" name="kind" defaultValue={kind} className="field-input">
            <option value="percentual">Porcentagem (%)</option>
            <option value="valor">Valor fixo (R$)</option>
          </select>
        </Field>
        <Field label="Desconto" name="value" errors={errors.value} hint="Ex. 10 para 10%, ou 15,00 para R$ 15,00">
          <input id="value" name="value" inputMode="decimal" autoComplete="off" defaultValue={text("value", savedValue)} className="field-input" />
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-cocoa">Vale para</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {COUPON_CHANNELS.map((channel) => (
            <label key={channel} className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" name="channels" value={channel} defaultChecked={channels.includes(channel)} className="size-5 accent-olive" />
              {COUPON_CHANNEL_LABELS[channel]}
            </label>
          ))}
        </div>
        {errors.channels?.length ? (
          <p className="text-sm text-raspberry">{errors.channels[0]}</p>
        ) : (
          <p className="text-xs text-cocoa-soft">
            Itens fora desses lugares ficam sem desconto. Produto que está na vitrine e no Delivery conta como Vitrine na retirada e
            como Delivery na entrega. A taxa de entrega nunca tem desconto.
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Começa em" name="starts_at" errors={errors.starts_at} hint="Vazio = já vale">
          <input id="starts_at" name="starts_at" type="datetime-local" defaultValue={date("starts_at")} className="field-input" />
        </Field>
        <Field label="Termina em" name="ends_at" errors={errors.ends_at} hint="Vazio = sem data para acabar">
          <input id="ends_at" name="ends_at" type="datetime-local" defaultValue={date("ends_at")} className="field-input" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Limite de usos" name="max_uses" errors={errors.max_uses} hint="Vazio = sem limite. Pedido cancelado ou expirado devolve o uso.">
          <input
            id="max_uses"
            name="max_uses"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={text("max_uses", coupon?.max_uses != null ? String(coupon.max_uses) : "")}
            className="field-input"
          />
        </Field>
        <Field label="Pedido mínimo" name="min_subtotal" errors={errors.min_subtotal} hint="Em produtos que entram no cupom. Vazio = sem mínimo.">
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-cocoa-soft">R$</span>
            <input
              id="min_subtotal"
              name="min_subtotal"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              defaultValue={text("min_subtotal", coupon?.min_subtotal_cents != null ? centsToInput(coupon.min_subtotal_cents) : "")}
              className="field-input pl-10"
            />
          </div>
        </Field>
      </div>

      <div className="space-y-1">
        <div>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              name="pix_only"
              aria-describedby="pix_only-hint"
              defaultChecked={echoed ? echoed.pix_only === "on" : (coupon?.pix_only ?? false)}
              className="size-5 accent-olive"
            />
            Desconto só no Pix
          </label>
          <p id="pix_only-hint" className="pl-8 text-xs text-cocoa-soft">
            No site, o cliente vê o preço cheio e o preço no Pix, e escolhe na hora de pagar. Quem paga no cartão fica sem
            desconto e o cupom volta a ficar livre. Pedido combinado no WhatsApp mostra o preço no Pix para a loja cobrar.
          </p>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="once_per_customer"
            defaultChecked={echoed ? echoed.once_per_customer === "on" : (coupon?.once_per_customer ?? false)}
            className="size-5 accent-olive"
          />
          Uma vez por cliente (pelo WhatsApp)
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="active"
            defaultChecked={echoed ? echoed.active === "on" : (coupon?.active ?? true)}
            className="size-5 accent-olive"
          />
          Ativo
        </label>
      </div>

      <div className="flex flex-wrap gap-3">
        <SubmitButton>{coupon ? "Salvar cupom" : "Criar cupom"}</SubmitButton>
        {coupon && (
          <button type="button" onClick={onDelete} disabled={deleting} className="btn btn-danger">
            {deleting ? "Excluindo…" : "Excluir"}
          </button>
        )}
      </div>
    </form>
  );
}
