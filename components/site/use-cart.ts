"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  addLine,
  EMPTY_CART,
  isMadePart,
  linePart,
  madeKind,
  mixesChannels,
  mixesMade,
  parseStoredCart,
  readyKind,
  removeLine,
  setQty,
  withLineStore,
  type Cart,
  type CartLine,
  type CartPreference,
  type MadeKind,
  type ReadyKind,
} from "@/lib/cart/cart";

const STORAGE_KEY = "cake67.cart.v1";

// Stage 13/14/18: delivery, vitrine and natal items are separate orders
// (made-to-order goes with any). Asks before swapping the ready-now items.
const PART_OF: Record<ReadyKind, string> = {
  delivery: "do delivery",
  vitrine: "da vitrine (retirada na loja)",
  natal: "de Natal",
};

function confirmSwap(from: ReadyKind, to: ReadyKind): boolean {
  return window.confirm(
    `Seu pedido tem itens ${PART_OF[from]}, que é um pedido separado dos itens ${PART_OF[to]}. Trocar os itens ${PART_OF[from]} por este item? As encomendas continuam no pedido.`,
  );
}

// Stage 20 (AD-036): a Natal preorder and a cake (cento, kit) order leave
// differently, so the cart holds one kind of made-to-order at a time.
const MADE_OF: Record<MadeKind, string> = {
  encomenda: "uma encomenda de bolo, cento ou kit",
  encomenda_natal: "uma encomenda de Natal",
};

function confirmMadeSwap(from: MadeKind, to: MadeKind): boolean {
  return window.confirm(
    `Seu pedido já tem ${MADE_OF[from]}, que não vai junto com ${MADE_OF[to]}. Trocar pela nova? Para ter as duas, finalize uma de cada vez.`,
  );
}

const listeners = new Set<() => void>();
let current: Cart | null = null;

function read(): Cart {
  if (current) return current;
  try {
    current = parseStoredCart(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    current = EMPTY_CART; // storage blocked: keep the cart in memory only
  }
  return current;
}

function write(next: Cart) {
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage blocked or full: the cart still works for this page session
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep tabs in sync.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    current = parseStoredCart(event.newValue);
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCart() {
  const cart = useSyncExternalStore(subscribe, read, () => EMPTY_CART);

  return {
    cart,
    // false when the customer kept the current order instead (stage 13).
    add: useCallback((line: Omit<CartLine, "key">, storeSlug?: string): boolean => {
      let base = read();
      if (mixesChannels(base, line)) {
        if (!confirmSwap(readyKind(base)!, linePart(line) as ReadyKind)) return false;
        base = { ...base, lines: base.lines.filter((l) => isMadePart(linePart(l))) };
      }
      if (mixesMade(base, line)) {
        if (!confirmMadeSwap(madeKind(base)!, linePart(line) as MadeKind)) return false;
        base = { ...base, lines: base.lines.filter((l) => !isMadePart(linePart(l))) };
      }
      write(addLine(withLineStore(base, line, storeSlug), line));
      return true;
    }, []),
    setQty: useCallback((key: string, qty: number) => write(setQty(read(), key, qty)), []),
    remove: useCallback((key: string) => write(removeLine(read(), key)), []),
    setStore: useCallback((storeSlug: string) => write({ ...read(), storeSlug }), []),
    // Stage 14: store of the made-to-order part.
    setMadeStore: useCallback((madeStoreSlug: string) => write({ ...read(), madeStoreSlug }), []),
    setPreferred: useCallback((preferred: CartPreference) => write({ ...read(), preferred }), []),
    // After an order: keep the store, forget lines and the cake-builder preference.
    clear: useCallback(() => write({ storeSlug: read().storeSlug, madeStoreSlug: read().madeStoreSlug, lines: [] }), []),
  };
}
