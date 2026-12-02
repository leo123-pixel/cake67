"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  addLine,
  EMPTY_CART,
  linePart,
  mixesChannels,
  parseStoredCart,
  removeLine,
  setQty,
  withLineStore,
  type Cart,
  type CartLine,
  type CartPreference,
} from "@/lib/cart/cart";

const STORAGE_KEY = "cake67.cart.v1";

// Stage 13/14: delivery and vitrine do not go together (made-to-order goes
// with either). Asks before swapping the ready-now items.
function confirmSwap(toDelivery: boolean): boolean {
  return window.confirm(
    toDelivery
      ? "O delivery é separado da vitrine (retirada na loja). Trocar os itens da vitrine por este item do delivery? As encomendas continuam no pedido."
      : "Seu pedido tem itens do delivery, que é separado da vitrine (retirada na loja). Trocar os itens do delivery por este item da vitrine? As encomendas continuam no pedido.",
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
        if (!confirmSwap(line.channel === "delivery")) return false;
        base = { ...base, lines: base.lines.filter((l) => linePart(l) === "encomenda") };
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
