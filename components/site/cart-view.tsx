"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { madeToOrderStores, MAX_VITRINE_QTY, splitCart, type CartLine, type MadeKind, type ReadyKind } from "@/lib/cart/cart";
import type { Quote } from "@/app/(site)/actions";
import { formatBRL } from "@/lib/money";
import type { CheckoutStore } from "@/lib/storefront";
import { useCart } from "./use-cart";
import { useQuote } from "./use-quote";

const MAX_BY_TYPE = { vitrine: MAX_VITRINE_QTY, vitrine_kg: 1, bolo_kg: 5, cento: 2000, kit: 20 } as const;

function stepFor(line: CartLine) {
  return line.type === "cento" ? (line.stepQty ?? 25) : 1;
}

function minFor(line: CartLine) {
  return line.type === "cento" ? (line.minQty ?? 25) : 1;
}

export function resolveStore(stores: CheckoutStore[], slug: string | null) {
  return stores.find((s) => s.slug === slug) ?? stores[0] ?? null;
}

// Stage 14 (AD-023): titles and notes of each part of the cart.
export const PART_TEXT = {
  delivery: { title: "Delivery · hoje", note: "Entregamos no seu endereço em Campo Grande, no mesmo dia." },
  vitrine: { title: "Vitrine · retirada hoje", note: "Itens da pronta entrega, para retirar na loja." },
  natal: { title: "Natal · pronta entrega", note: "Chocotones de Natal: receba em casa ou retire na loja (você escolhe no checkout)." },
  encomenda: { title: "Encomenda", note: "Feita para você, com data marcada (antecedência mínima de cada produto)." },
  // Stage 20 (AD-036).
  encomenda_natal: {
    title: "Encomenda de Natal",
    note: "Feita para a data que você escolher: receba em casa ou retire na loja (você escolhe no checkout).",
  },
} as const;

const SUBTOTAL_OF: Record<ReadyKind | MadeKind, string> = {
  delivery: "do delivery",
  vitrine: "da vitrine",
  natal: "do Natal",
  encomenda: "da encomenda",
  encomenda_natal: "da encomenda",
};

type PartProps = {
  kind: ReadyKind | MadeKind;
  lines: CartLine[];
  stores: CheckoutStore[];
  storeSlug: string | null;
  onStore: (slug: string) => void;
  onQuote: (state: { quote: Quote | null; loading: boolean }) => void;
};

function CartPart({ kind, lines, stores, storeSlug, onStore, onQuote }: PartProps) {
  const { setQty, remove } = useCart();
  const store = resolveStore(stores, storeSlug);
  const { quote, loading, error } = useQuote(store?.id ?? null, lines);
  const text = PART_TEXT[kind];
  const problems = quote?.lines.filter((l) => l.problem) ?? [];

  // Tell the page what this part costs and whether it can go on.
  const signature = `${loading}|${quote ? JSON.stringify([quote.subtotal_cents, quote.store_available, problems.length]) : ""}`;
  useReport(signature, () => onQuote({ quote, loading }));

  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-xl text-olive">{text.title}</h2>
        <p className="text-sm text-cocoa-soft">{text.note}</p>
      </div>
      <label className="flex flex-wrap items-center gap-3 text-sm font-medium">
        Loja
        <select value={store?.slug ?? ""} onChange={(e) => onStore(e.target.value)} className="field-input w-full min-w-0 max-w-full truncate sm:w-auto">
          {stores.map((s) => (
            <option key={s.id} value={s.slug}>
              {s.name} · {s.address}
            </option>
          ))}
        </select>
      </label>
      {kind === "encomenda" && (
        <p className="text-sm text-cocoa-soft">Se escolher entrega no checkout, a encomenda sai da loja que faz as entregas.</p>
      )}

      <ul className="divide-y divide-cocoa/10 overflow-hidden rounded-3xl border border-cocoa/10 bg-white">
        {lines.map((line, index) => {
          const quoted = quote?.lines[index];
          const step = stepFor(line);
          return (
            <li key={line.key} className={`flex gap-3 p-4 ${quoted?.problem ? "bg-raspberry/5" : ""}`}>
              <Image
                src={line.imageUrl}
                alt=""
                width={64}
                height={64}
                unoptimized={line.imageUrl.endsWith(".svg")}
                className="size-16 shrink-0 rounded-xl bg-olive object-contain"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{line.name}</p>
                    {line.label && <p className="text-sm text-cocoa-soft">{line.label}</p>}
                  </div>
                  <span className="shrink-0 tabular-nums">{quoted && !quoted.problem ? formatBRL(quoted.total_cents) : "—"}</span>
                </div>
                {quoted?.problem && (
                  <p role="alert" className="text-sm font-medium text-raspberry">
                    {quoted.problem_text}
                  </p>
                )}
                {line.type === "vitrine_kg" ? (
                  // One weighed cake per line: no quantity, only remove or pick another.
                  <div className="flex items-center gap-3">
                    {quoted?.problem && store && (
                      <Link href={`/cardapio?loja=${store.slug}`} className="text-sm text-olive underline">
                        Escolher outro peso
                      </Link>
                    )}
                    <button type="button" onClick={() => remove(line.key)} className="ml-auto text-sm text-raspberry underline">
                      Remover
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Menos ${line.name}`}
                      onClick={() => setQty(line.key, line.qty - step < minFor(line) ? 0 : line.qty - step)}
                      className="btn btn-secondary size-11 px-0"
                    >
                      −
                    </button>
                    <span className="min-w-14 text-center tabular-nums">{line.type === "cento" ? `${line.qty} un.` : line.qty}</span>
                    <button
                      type="button"
                      aria-label={`Mais ${line.name}`}
                      disabled={line.qty + step > MAX_BY_TYPE[line.type]}
                      onClick={() => setQty(line.key, line.qty + step)}
                      className="btn btn-secondary size-11 px-0"
                    >
                      +
                    </button>
                    <button type="button" onClick={() => remove(line.key)} className="ml-auto text-sm text-raspberry underline">
                      Remover
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {error && <p role="alert" className="text-raspberry">{error}</p>}
      {quote && !quote.store_available && (
        <p role="alert" className="text-raspberry">Esta loja não está recebendo pedidos agora. Escolha outra.</p>
      )}
      {problems.length > 0 && (
        <p role="alert" className="text-raspberry">Ajuste os itens marcados (remova ou troque de loja) para continuar.</p>
      )}
      <p className="flex justify-between text-sm">
        <span>Subtotal {SUBTOTAL_OF[kind]}</span>
        <span className="tabular-nums">{quote ? formatBRL(quote.subtotal_cents) : "…"}</span>
      </p>
    </section>
  );
}

// Calls `report` when `signature` changes (after render, not during it).
function useReport(signature: string, report: () => void) {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current === signature) return;
    last.current = signature;
    report();
  });
}

type PartState = { quote: Quote | null; loading: boolean };

function blocked(state: PartState | undefined): boolean {
  return !state?.quote || state.loading || !state.quote.store_available || state.quote.lines.some((l) => l.problem);
}

export function CartView({ stores }: { stores: CheckoutStore[] }) {
  const { cart, setStore, setMadeStore } = useCart();
  const parts = splitCart(cart);
  const [states, setStates] = useState<{ ready?: PartState; made?: PartState }>({});

  if (cart.lines.length === 0) {
    return (
      <div className="space-y-4 rounded-3xl border border-cocoa/10 bg-white p-8">
        <p className="text-lg">Seu pedido está vazio.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/cardapio" className="btn btn-primary">
            Ver a vitrine
          </Link>
          <Link href="/encomendas" className="btn btn-secondary">
            Encomendas
          </Link>
        </div>
      </div>
    );
  }

  const both = parts.ready !== null && parts.made.length > 0;
  const waiting = (parts.ready && blocked(states.ready)) || (parts.made.length > 0 && blocked(states.made));
  const loading = (parts.ready && !states.ready?.quote) || (parts.made.length > 0 && !states.made?.quote);
  const subtotal = (parts.ready ? (states.ready?.quote?.subtotal_cents ?? 0) : 0) + (parts.made.length ? (states.made?.quote?.subtotal_cents ?? 0) : 0);

  return (
    <div className="space-y-8">
      {both && (
        <p className="rounded-2xl bg-peach-light p-4 text-sm">
          Seu pedido tem duas partes, com datas diferentes: cada uma vira um pedido, com a sua loja e o seu código. Você
          finaliza as duas juntas no checkout.
        </p>
      )}
      {parts.ready && (
        <CartPart
          kind={parts.ready.kind}
          lines={parts.ready.lines}
          stores={stores}
          storeSlug={cart.storeSlug}
          onStore={setStore}
          onQuote={(state) => setStates((s) => ({ ...s, ready: state }))}
        />
      )}
      {parts.made.length > 0 && parts.madeKind && (
        <CartPart
          kind={parts.madeKind}
          lines={parts.made}
          // Stage 20: a Natal preorder goes to any store that sells it, even one
          // without cake orders (the database refuses a store that does not).
          stores={parts.madeKind === "encomenda_natal" ? stores : madeToOrderStores(stores)}
          storeSlug={cart.madeStoreSlug ?? cart.storeSlug}
          onStore={setMadeStore}
          onQuote={(state) => setStates((s) => ({ ...s, made: state }))}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-olive p-5 text-linen">
        <div>
          <p className="text-sm text-linen/80">{both ? "Subtotal das duas partes" : "Subtotal"}</p>
          <p className="text-2xl tabular-nums text-peach">{loading ? "…" : formatBRL(subtotal)}</p>
        </div>
        {waiting ? (
          <span aria-disabled className="btn cursor-not-allowed bg-peach/50 text-cocoa">
            {loading ? "Calculando…" : "Continuar"}
          </span>
        ) : (
          <Link href="/checkout" className="btn bg-peach text-cocoa hover:bg-peach-light">
            Continuar
          </Link>
        )}
      </div>
    </div>
  );
}
