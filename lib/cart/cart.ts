// Cart kept in the browser (localStorage). It only says WHAT the customer
// wants; prices and availability always come from quote_order.

export type ProductKind = "vitrine" | "vitrine_kg" | "bolo_kg" | "cento" | "kit";

export type CartOptions = {
  weight_kg?: string;
  format?: string;
  addon_ids?: string[];
  message?: string;
  // Weighed showcase cake: the exact piece (one per line).
  piece_id?: string;
};

export type CartLine = {
  key: string;
  productId: string;
  type: ProductKind;
  name: string;
  imageUrl: string;
  qty: number;
  // Human-readable options, e.g. "2 kg · Retangular · Velas".
  label?: string;
  options?: CartOptions;
  // Quantity stepper for cento (units) in the cart; defaults to 1/1.
  minQty?: number;
  stepQty?: number;
  // Stage 13 (AD-022): item of the delivery menu. A delivery order holds only
  // delivery items; the database checks it again.
  channel?: "delivery";
};

// What the home cake builder picked; checkout starts from it and validates again.
export type CartPreference = { fulfillment: "retirada" | "entrega"; day: string };

export type Cart = { storeSlug: string | null; lines: CartLine[]; preferred?: CartPreference };

export const EMPTY_CART: Cart = { storeSlug: null, lines: [] };
export const MAX_VITRINE_QTY = 10;
export const MAX_LINES = 30;

export function lineKey(productId: string, options?: CartOptions): string {
  if (!options) return productId;
  const normalized = {
    ...options,
    addon_ids: options.addon_ids ? [...options.addon_ids].sort() : undefined,
    message: options.message?.trim() || undefined,
  };
  return `${productId}:${JSON.stringify(normalized, Object.keys(normalized).sort())}`;
}

function clampQty(type: ProductKind, qty: number) {
  if (type === "vitrine_kg") return 1;
  return type === "vitrine" ? Math.min(qty, MAX_VITRINE_QTY) : qty;
}

// Stage 13: "delivery" when the cart holds delivery items, else "loja".
export type CartChannel = "delivery" | "loja";

export function cartChannel(cart: Cart): CartChannel | null {
  if (cart.lines.length === 0) return null;
  return cart.lines.some((l) => l.channel === "delivery") ? "delivery" : "loja";
}

// Adding this line would mix delivery with vitrine or made-to-order items.
export function mixesChannels(cart: Cart, line: Pick<CartLine, "channel">): boolean {
  const current = cartChannel(cart);
  return current !== null && current !== (line.channel === "delivery" ? "delivery" : "loja");
}

// What a delivery-only cart allows at checkout; null = both.
export function allowedFulfillment(cart: Cart): "retirada" | "entrega" | null {
  if (cartChannel(cart) === "delivery") return "entrega";
  return cart.lines.some((l) => l.type === "vitrine" || l.type === "vitrine_kg") ? "retirada" : null;
}

export function addLine(cart: Cart, line: Omit<CartLine, "key">): Cart {
  const key = lineKey(line.productId, line.options);
  const existing = cart.lines.find((l) => l.key === key);
  if (existing) {
    return {
      ...cart,
      lines: cart.lines.map((l) => (l.key === key ? { ...l, qty: clampQty(l.type, l.qty + line.qty) } : l)),
    };
  }
  if (cart.lines.length >= MAX_LINES) return cart;
  return { ...cart, lines: [...cart.lines, { ...line, key, qty: clampQty(line.type, line.qty) }] };
}

export function setQty(cart: Cart, key: string, qty: number): Cart {
  if (qty <= 0) return removeLine(cart, key);
  return { ...cart, lines: cart.lines.map((l) => (l.key === key ? { ...l, qty: clampQty(l.type, qty) } : l)) };
}

export function removeLine(cart: Cart, key: string): Cart {
  return { ...cart, lines: cart.lines.filter((l) => l.key !== key) };
}

export function countItems(cart: Cart): number {
  return cart.lines.reduce((sum, l) => sum + (l.type === "cento" ? 1 : l.qty), 0);
}

// The store is only reopened while the cart holds items for it; otherwise the customer picks again.
export function rememberedStore(cart: Cart, storeSlugs: string[]): string | null {
  if (cart.lines.length === 0 || !cart.storeSlug) return null;
  return storeSlugs.includes(cart.storeSlug) ? cart.storeSlug : null;
}

export type OrderItemInput = {
  product_id: string;
  qty: number;
  weight_kg?: string;
  format?: string;
  addon_ids?: string[];
  message?: string;
  piece_id?: string;
};

export function toOrderItems(cart: Cart): OrderItemInput[] {
  return cart.lines.map((l) => ({ product_id: l.productId, qty: l.qty, ...l.options }));
}

export function parsePreference(value: unknown): CartPreference | undefined {
  const pref = value as Partial<CartPreference> | undefined;
  if (pref?.fulfillment !== "retirada" && pref?.fulfillment !== "entrega") return undefined;
  if (typeof pref.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(pref.day)) return undefined;
  return { fulfillment: pref.fulfillment, day: pref.day };
}

// Defensive parse of what was stored in localStorage.
export function parseStoredCart(raw: string | null): Cart {
  if (!raw) return EMPTY_CART;
  try {
    const value = JSON.parse(raw) as Partial<Cart>;
    if (!Array.isArray(value.lines)) return EMPTY_CART;
    const lines = value.lines
      .filter(
        (l): l is CartLine =>
          typeof l?.key === "string" && typeof l.productId === "string" && Number.isInteger(l.qty) && l.qty > 0,
      )
      .map(({ channel, ...line }) => (channel === "delivery" ? { ...line, channel } : line));
    const preferred = parsePreference(value.preferred);
    return {
      storeSlug: typeof value.storeSlug === "string" ? value.storeSlug : null,
      lines: lines.slice(0, MAX_LINES),
      ...(preferred ? { preferred } : {}),
    };
  } catch {
    return EMPTY_CART;
  }
}
