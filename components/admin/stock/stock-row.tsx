"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { adjustStock, setStock } from "@/app/admin/(panel)/estoque/actions";
import { ActionsMenu, type MenuAction } from "@/components/admin/actions-menu";
import { StatusBadge } from "@/components/admin/status-badge";
import { StockSync, type StockView } from "@/lib/stock-sync";
import { MAX_STOCK } from "@/lib/validators/stock";

type Props = {
  productId: string;
  storeId: string;
  name: string;
  note?: string;
  quantity: number;
  historyHref: string;
  // Product actions for admins (Editar, Duplicar, Ativar/Desativar, Excluir).
  productActions?: MenuAction[];
};

// The quantity is a field: type the number, or tap +/−. Taps are summed and
// saved together after a short pause (see lib/stock-sync.ts), so tapping fast
// never queues one server round trip per tap. The parent keys rows by store
// and product, so a row never writes to a store other than the one it shows.
export function StockRow({ productId, storeId, name, note, quantity, historyHref, productActions = [] }: Props) {
  const [view, setView] = useState<StockView>({ shown: quantity, saving: false, error: null });
  const [draft, setDraft] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const skipCommit = useRef(false);
  const syncRef = useRef<StockSync | null>(null);
  if (!syncRef.current) {
    syncRef.current = new StockSync({
      quantity,
      send: (op) =>
        op.kind === "delta" ? adjustStock(productId, storeId, op.delta) : setStock(productId, storeId, op.quantity),
      onChange: setView,
    });
  }
  const sync = syncRef.current;

  // Adopt server refreshes (another person's change) while the row is idle.
  useEffect(() => sync.adopt(quantity), [sync, quantity]);
  // Leaving the page or filtering the row out: send pending taps right away.
  useEffect(() => () => sync.flush(), [sync]);

  const { shown, saving } = view;
  const error = inputError ?? view.error;
  const menu: MenuAction[] = [
    ...(shown > 0 ? [{ label: "Esgotar", danger: true, run: () => sync.set(0) }] : []),
    ...productActions,
  ];

  function commit(raw: string) {
    const text = raw.trim();
    if (text === "" || text === String(shown)) return;
    if (!/^\d+$/.test(text)) {
      setInputError("Use um número inteiro, sem vírgula.");
      return;
    }
    const value = Number(text);
    if (value > MAX_STOCK) {
      setInputError(`Máximo ${MAX_STOCK}.`);
      return;
    }
    sync.set(value);
  }

  function tap(delta: number) {
    setInputError(null);
    sync.bump(delta);
  }

  return (
    <li className={`space-y-3 rounded-2xl border bg-white p-3 ${shown === 0 ? "border-raspberry/30" : "border-cocoa/10"}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{name}</p>
          {note && <p className="text-xs text-cocoa-soft">{note}</p>}
          <Link href={historyHref} className="-my-3.5 inline-block py-3.5 text-xs text-olive underline">
            Histórico
          </Link>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {saving ? (
            <span className="text-xs text-cocoa-soft">Salvando…</span>
          ) : (
            shown === 0 && <StatusBadge tone="red">Esgotado</StatusBadge>
          )}
        </div>
      </div>

      <div className={`grid gap-2 ${menu.length > 0 ? "grid-cols-[1fr_6rem_1fr_auto]" : "grid-cols-[1fr_6rem_1fr]"}`}>
        <button
          type="button"
          aria-label={`Tirar 1 de ${name}`}
          disabled={shown <= 0}
          onClick={() => tap(-1)}
          className="btn btn-secondary touch-manipulation px-0 text-lg"
        >
          −
        </button>
        <input
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          aria-label={`Quantidade de ${name}`}
          value={draft ?? String(shown)}
          onFocus={(e) => {
            setInputError(null);
            setDraft(String(shown));
            e.currentTarget.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            const text = draft ?? "";
            setDraft(null);
            if (skipCommit.current) skipCommit.current = false;
            else commit(text);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              skipCommit.current = true;
              e.currentTarget.blur();
            }
          }}
          className="field-input min-w-0 text-center text-xl tabular-nums"
        />
        <button
          type="button"
          aria-label={`Somar 1 em ${name}`}
          onClick={() => tap(1)}
          className="btn btn-secondary touch-manipulation px-0 text-lg"
        >
          +
        </button>
        {menu.length > 0 && <ActionsMenu label={name} actions={menu} />}
      </div>

      {error && (
        <p role="alert" className="text-sm text-raspberry">
          {error}
        </p>
      )}
    </li>
  );
}
