"use client";

import { useEffect, useState, useTransition } from "react";
import {
  callCourierAction,
  cancelCourierAction,
  refreshCourierAction,
  type CourierActionResult,
  type OrderActionResult,
} from "@/app/admin/(panel)/pedidos/actions";
import { StatusBadge } from "@/components/admin/status-badge";
import type { Database } from "@/lib/database.types";
import { formatDateTime } from "@/lib/datetime";
import {
  CANCEL_REASONS,
  courierBadge,
  DEFAULT_CANCEL_REASON,
  isAccepted,
  panelLabel,
} from "@/lib/delivery/courier-status";
import { formatBRL } from "@/lib/money";
import type { OrderStatus } from "@/lib/order-status";
import { normalizeWhatsapp } from "@/lib/phone";

type CourierCall = Database["public"]["Tables"]["courier_calls"]["Row"];

// Spec 15, D8: the panel asks for news every 30 s while the tab is visible.
// The server keeps the same brake, so two open tabs do not double the calls.
const POLL_MS = 30_000;

type Props = {
  orderId: string;
  status: OrderStatus;
  call: CourierCall | null;
  // Why calling is not possible right now (keys, store or address), if any.
  blocker: string | null;
};

export function CourierPanel({ orderId, status, call, blocker }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [unpaid, setUnpaid] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reasonId, setReasonId] = useState<number>(DEFAULT_CANCEL_REASON);
  const [copied, setCopied] = useState(false);

  const state = call?.state ?? null;
  const polling = state === "abrindo" || state === "ativa";

  useEffect(() => {
    if (!polling) return;
    const tick = () => {
      if (document.visibilityState === "visible") void refreshCourierAction(orderId).catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [orderId, polling]);

  function run(task: () => Promise<CourierActionResult | OrderActionResult>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await task();
        if (!result.ok) {
          if ("needsConfirm" in result) setUnpaid(result.message);
          else setError(result.message ?? "Não foi possível concluir.");
          return;
        }
        setUnpaid(null);
        setCancelling(false);
      } catch {
        setError("Sem conexão. Tente de novo.");
      }
    });
  }

  const retryUncertain = state === "incerta";
  const requestCourier = (confirmUnpaid: boolean) => run(() => callCourierAction(orderId, confirmUnpaid, retryUncertain));

  const canCall = status === "pronto" && !blocker && (call === null || !(state === "abrindo" || state === "ativa"));
  const canCancel = call !== null && state === "ativa" && call.machine_id !== null;
  const accepted = isAccepted(call?.juma_status ?? null);
  const badge = courierBadge(call);
  const whatsapp = call?.driver_phone ? normalizeWhatsapp(call.driver_phone) : null;

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Não deu para copiar. Selecione o link e copie.");
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-cocoa/10 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl text-olive">Entregador Juma</h2>
        {call && <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>}
      </div>

      {blocker && <p className="rounded-xl bg-peach/60 p-3 text-sm">{blocker}</p>}

      {!call && !blocker && status !== "pronto" && (
        <p className="text-sm text-cocoa-soft">O botão para chamar o entregador aparece quando o pedido estiver Pronto.</p>
      )}

      {call && (state === "abrindo" || state === "ativa") && (
        <div className="space-y-2 text-sm">
          <p className="text-base font-medium">
            {state === "abrindo" ? "Chamando a Juma…" : panelLabel(call.juma_status, call.juma_phase)}
          </p>
          {call.driver_name && (
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
              <dt className="text-cocoa-soft">Entregador</dt>
              <dd>{call.driver_name}</dd>
              {call.driver_phone && (
                <>
                  <dt className="text-cocoa-soft">Telefone</dt>
                  <dd className="flex flex-wrap gap-3">
                    <a href={`tel:${call.driver_phone.replace(/[^\d+]/g, "")}`} className="text-olive underline">
                      {call.driver_phone}
                    </a>
                    {whatsapp && (
                      <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className="text-olive underline">
                        WhatsApp
                      </a>
                    )}
                  </dd>
                </>
              )}
              {(call.vehicle_model || call.vehicle_plate) && (
                <>
                  <dt className="text-cocoa-soft">Veículo</dt>
                  <dd>{[call.vehicle_model, call.vehicle_plate].filter(Boolean).join(" · ")}</dd>
                </>
              )}
            </dl>
          )}
          {call.tracking_url && (
            <div className="space-y-2">
              <input
                readOnly
                value={call.tracking_url}
                aria-label="Link de rastreio"
                className="field-input font-mono text-xs"
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => copy(call.tracking_url!)} className="btn btn-secondary">
                  {copied ? "Copiado" : "Copiar link de rastreio"}
                </button>
                <a href={call.tracking_url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                  Abrir rastreio
                </a>
              </div>
            </div>
          )}
          <p className="text-cocoa-soft">
            Chamado {formatDateTime(call.requested_at)} por {call.requested_by_name}
            {call.checked_at ? ` · atualizado ${formatDateTime(call.checked_at)}` : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => refreshCourierAction(orderId, true))}
              className="btn btn-secondary"
            >
              Atualizar
            </button>
            {canCancel && !cancelling && (
              <button type="button" disabled={pending} onClick={() => setCancelling(true)} className="btn btn-danger">
                Cancelar entregador
              </button>
            )}
          </div>
        </div>
      )}

      {call && state === "incerta" && (
        <p role="alert" className="rounded-xl bg-raspberry/10 p-3 text-sm text-raspberry">
          A Juma não respondeu com clareza se abriu a chamada. Confira no sistema da Juma antes de chamar de novo, para não
          vir dois entregadores.
        </p>
      )}
      {call && state === "conferir" && (
        <p role="alert" className="rounded-xl bg-raspberry/10 p-3 text-sm text-raspberry">
          A Juma não confirmou o cancelamento. Confira no sistema da Juma se o entregador foi mesmo cancelado.
          {call.error ? ` (${call.error})` : ""}
        </p>
      )}
      {call && state === "recusada" && (
        <p className="rounded-xl bg-raspberry/10 p-3 text-sm text-raspberry">
          A Juma recusou a chamada{call.error ? `: ${call.error}` : "."}
        </p>
      )}
      {call && state === "nao_atendida" && (
        <p className="rounded-xl bg-peach/60 p-3 text-sm">Nenhum entregador aceitou. Você pode chamar de novo.</p>
      )}
      {call && state === "cancelada" && (
        <p className="text-sm text-cocoa-soft">
          Entregador cancelado{call.cancelled_at ? ` em ${formatDateTime(call.cancelled_at)}` : ""}
          {call.cancelled_by_name ? ` por ${call.cancelled_by_name}` : ""}
          {call.cancel_reason ? ` · ${call.cancel_reason}` : ""}.
        </p>
      )}
      {call && state === "finalizada" && (
        <div className="space-y-1 text-sm">
          <p className="text-base font-medium">
            Entregue pela Juma{call.finished_at ? ` em ${formatDateTime(call.finished_at)}` : ""}
            {call.final_cents !== null ? ` · ${formatBRL(call.final_cents)}` : ""}
            {call.final_km !== null ? ` · ${String(call.final_km).replace(".", ",")} km` : ""}
          </p>
          {call.driver_name && <p className="text-cocoa-soft">Entregador: {call.driver_name}</p>}
          {status === "pronto" && (
            <p className="text-cocoa-soft">O status do pedido não muda sozinho: use o botão Entregue acima para concluir.</p>
          )}
        </div>
      )}

      {cancelling && call && (
        <fieldset className="space-y-3 rounded-2xl border border-raspberry/30 p-4">
          <legend className="px-1 font-medium text-raspberry">Cancelar o entregador</legend>
          {accepted ? (
            <>
              {CANCEL_REASONS.map((option) => (
                <label key={option.id} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="radio"
                    name="courier-reason"
                    value={option.id}
                    checked={reasonId === option.id}
                    onChange={() => setReasonId(option.id)}
                    className="accent-raspberry"
                  />
                  {option.label}
                </label>
              ))}
              <p role="alert" className="rounded-xl bg-raspberry/10 p-3 text-sm text-raspberry">
                O entregador já aceitou. A Juma pode cobrar taxa de cancelamento.
              </p>
            </>
          ) : (
            <p className="text-sm">Nenhum entregador aceitou ainda. A chamada é encerrada na Juma.</p>
          )}
          <p className="text-sm text-cocoa-soft">O pedido continua Pronto. Depois dá para chamar de novo.</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => cancelCourierAction(orderId, call.id, accepted ? reasonId : null))}
              className="btn bg-raspberry text-linen"
            >
              Confirmar cancelamento do entregador
            </button>
            <button type="button" onClick={() => setCancelling(false)} className="btn btn-secondary">
              Voltar
            </button>
          </div>
        </fieldset>
      )}

      {canCall && !unpaid && (
        <div className="space-y-2">
          <button type="button" disabled={pending} onClick={() => requestCourier(false)} className="btn btn-primary">
            {pending ? "Chamando…" : retryUncertain ? "Chamar mesmo assim" : call ? "Chamar de novo" : "Chamar entregador"}
          </button>
          {!call && (
            <p className="text-sm text-cocoa-soft">Envia à Juma o endereço da loja, o do cliente e o código do pedido.</p>
          )}
        </div>
      )}

      {unpaid && (
        <div role="alert" className="space-y-3 rounded-2xl border border-raspberry/30 p-4">
          <p className="text-sm">{unpaid}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => requestCourier(true)} className="btn btn-primary">
              Chamar mesmo assim
            </button>
            <button type="button" onClick={() => setUnpaid(null)} className="btn btn-secondary">
              Voltar
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-raspberry">
          {error}
        </p>
      )}
    </section>
  );
}
