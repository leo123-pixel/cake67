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
  // Stage 20 (AD-036): Natal product ordered for a date, without stock.
  preorder?: true;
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
  // delivery items; the database checks it again. Stage 18 (AD-033): "natal",
  // item of the season page, also an order of its own, by delivery or pickup.
  channel?: CartChannel;
};

export type CartChannel = "delivery" | "natal";

// What the home cake builder picked; checkout starts from it and validates again.
export type CartPreference = { fulfillment: "retirada" | "entrega"; day: string };

// storeSlug: store of the delivery or vitrine part (and of the whole cart
// before stage 14). madeStoreSlug: store of the made-to-order part; falls back
// to storeSlug.
export type Cart = { storeSlug: string | null; madeStoreSlug?: string; lines: CartLine[]; preferred?: CartPreference };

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

// Stage 14 (AD-023): a cart has up to two parts, each one an order: the
// ready-now part (delivery, vitrine or natal, never two of them) and the
// made-to-order part. Stage 20 (AD-036): the made-to-order part is either
// cakes, cento and kits ("encomenda") or Natal preorders ("encomenda_natal"),
// never both: they leave differently (store car or Juma).
export type LinePart = "delivery" | "natal" | "vitrine" | "encomenda" | "encomenda_natal";
export type ReadyKind = "delivery" | "natal" | "vitrine";
export type MadeKind = "encomenda" | "encomenda_natal";

type PartOf = Pick<CartLine, "type" | "channel" | "options">;

export function linePart(line: PartOf): LinePart {
  if (line.channel === "delivery") return "delivery";
  if (line.channel === "natal") return line.options?.preorder ? "encomenda_natal" : "natal";
  return line.type === "vitrine" || line.type === "vitrine_kg" ? "vitrine" : "encomenda";
}

export function isMadePart(part: LinePart): part is MadeKind {
  return part === "encomenda" || part === "encomenda_natal";
}

// Stage 14: the store picked with a made-to-order item is the store of that
// part; it never moves the ready-now part to another store.
export function withLineStore(cart: Cart, line: PartOf, storeSlug?: string): Cart {
  if (!storeSlug) return cart;
  return isMadePart(linePart(line)) ? { ...cart, madeStoreSlug: storeSlug } : { ...cart, storeSlug };
}

export function readyKind(cart: Cart): ReadyKind | null {
  const kinds = cart.lines.map(linePart);
  if (kinds.includes("delivery")) return "delivery";
  if (kinds.includes("natal")) return "natal";
  return kinds.includes("vitrine") ? "vitrine" : null;
}

export function madeKind(cart: Cart): MadeKind | null {
  const kinds = cart.lines.map(linePart);
  if (kinds.includes("encomenda_natal")) return "encomenda_natal";
  return kinds.includes("encomenda") ? "encomenda" : null;
}

// Adding this line would mix two kinds of ready-now items (delivery, vitrine,
// natal); made-to-order items go with any ready-now kind.
export function mixesChannels(cart: Cart, line: PartOf): boolean {
  const part = linePart(line);
  const current = readyKind(cart);
  return !isMadePart(part) && current !== null && current !== part;
}

// Stage 20: adding this line would mix a Natal preorder with cakes, cento or
// kits in the made-to-order part.
export function mixesMade(cart: Cart, line: PartOf): boolean {
  const part = linePart(line);
  const current = madeKind(cart);
  return isMadePart(part) && current !== null && current !== part;
}

export type CartParts = {
  ready: { kind: ReadyKind; lines: CartLine[] } | null;
  made: CartLine[];
  // Stage 20: what the made-to-order part holds (null without one).
  madeKind: MadeKind | null;
};

export function splitCart(cart: Cart): CartParts {
  const kind = readyKind(cart);
  const ready = cart.lines.filter((l) => !isMadePart(linePart(l)));
  const made = cart.lines.filter((l) => isMadePart(linePart(l)));
  return { ready: kind && ready.length ? { kind, lines: ready } : null, made, madeKind: made.length ? madeKind(cart) : null };
}

// How the ready-now part leaves: delivery by delivery, vitrine by pickup, and
// natal as the customer picks (delivery when not picked yet).
export function readyFulfillment(kind: ReadyKind, chosen?: "retirada" | "entrega" | null): "retirada" | "entrega" {
  if (kind === "natal") return chosen ?? "entrega";
  return kind === "delivery" ? "entrega" : "retirada";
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
  preorder?: true;
};

export function toOrderItems(cart: Cart | CartLine[]): OrderItemInput[] {
  const lines = Array.isArray(cart) ? cart : cart.lines;
  return lines.map((l) => ({ product_id: l.productId, qty: l.qty, ...l.options }));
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
      .map(({ channel, ...line }) => (channel === "delivery" || channel === "natal" ? { ...line, channel } : line));
    const preferred = parsePreference(value.preferred);
    return {
      storeSlug: typeof value.storeSlug === "string" ? value.storeSlug : null,
      ...(typeof value.madeStoreSlug === "string" ? { madeStoreSlug: value.madeStoreSlug } : {}),
      lines: lines.slice(0, MAX_LINES),
      ...(preferred ? { preferred } : {}),
    };
  } catch {
    return EMPTY_CART;
  }
}

// Stores offered for the made-to-order part (cart and checkout). With none
// marked, every store stays listed so the cart still renders; the database
// refuses the order (CK019).
export function madeToOrderStores<T extends { madeToOrder: boolean }>(stores: T[]): T[] {
  const taking = stores.filter((store) => store.madeToOrder);
  return taking.length > 0 ? taking : stores;
}
