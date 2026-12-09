// Stage 13 (AD-022): delivery menu; stage 14 (AD-023): cart parts. The database enforces the same rules in
// create_order (tests/integration/delivery-menu.test.ts).
import { describe, expect, it } from "vitest";
import {
  addLine,
  EMPTY_CART,
  linePart,
  madeToOrderStores,
  mixesChannels,
  parseStoredCart,
  readyFulfillment,
  readyKind,
  splitCart,
  withLineStore,
  type Cart,
} from "@/lib/cart/cart";
import { categorySchema } from "@/lib/validators/catalog";
import { productCategoryProblem, productSchema } from "@/lib/validators/product";

const A = "0b7c8a5e-8f7a-4c1e-9c55-2f4d2b1a9e01";
const B = "1c8d9b6f-9a8b-4d2f-8d66-3a5e3c2b0f12";
const img = "/placeholder-product.svg";

const delivery = addLine(EMPTY_CART, { productId: A, type: "vitrine", name: "Caixa", imageUrl: img, qty: 1, channel: "delivery" });
const vitrine = addLine(EMPTY_CART, { productId: B, type: "vitrine", name: "Fatia", imageUrl: img, qty: 1 });
const cake = addLine(EMPTY_CART, { productId: B, type: "bolo_kg", name: "Bolo", imageUrl: img, qty: 1, options: { weight_kg: "2" } });

describe("cart parts (stage 14)", () => {
  it("knows the part of each line", () => {
    expect(linePart(delivery.lines[0])).toBe("delivery");
    expect(linePart(vitrine.lines[0])).toBe("vitrine");
    expect(linePart(cake.lines[0])).toBe("encomenda");
    expect(linePart({ type: "vitrine_kg" })).toBe("vitrine");
  });

  it("offers only the stores that take made-to-order orders", () => {
    const stores = [
      { slug: "estiva", madeToOrder: true },
      { slug: "cake67-jeriba", madeToOrder: false },
    ];
    expect(madeToOrderStores(stores).map((s) => s.slug)).toEqual(["estiva"]);
    // None marked: the cart still lists them and the database refuses (CK019).
    expect(madeToOrderStores([{ slug: "x", madeToOrder: false }])).toHaveLength(1);
  });

  it("keeps the store picked with a cake on the made-to-order part", () => {
    const base = { ...delivery, storeSlug: "afonso-pena" };
    expect(withLineStore(base, { type: "bolo_kg" }, "estiva")).toMatchObject({ storeSlug: "afonso-pena", madeStoreSlug: "estiva" });
    expect(withLineStore(base, { type: "vitrine", channel: "delivery" }, "estiva")).toMatchObject({ storeSlug: "estiva" });
    expect(withLineStore(base, { type: "bolo_kg" })).toBe(base);
  });

  it("flags mixing delivery with vitrine, both ways; made-to-order goes with either", () => {
    expect(mixesChannels(EMPTY_CART, { type: "vitrine", channel: "delivery" })).toBe(false);
    expect(mixesChannels(delivery, { type: "vitrine", channel: "delivery" })).toBe(false);
    expect(mixesChannels(delivery, { type: "vitrine" })).toBe(true);
    expect(mixesChannels(vitrine, { type: "vitrine", channel: "delivery" })).toBe(true);
    expect(mixesChannels(delivery, { type: "bolo_kg" })).toBe(false);
    expect(mixesChannels(cake, { type: "vitrine", channel: "delivery" })).toBe(false);
    expect(mixesChannels(cake, { type: "vitrine" })).toBe(false);
  });

  it("splits the cart into the ready-now part and the made-to-order part", () => {
    expect(splitCart(EMPTY_CART)).toEqual({ ready: null, made: [], madeKind: null });
    const both: Cart = { ...delivery, lines: [...cake.lines, ...delivery.lines] };
    const parts = splitCart(both);
    expect(parts.ready?.kind).toBe("delivery");
    expect(parts.ready?.lines.map((l) => l.name)).toEqual(["Caixa"]);
    expect(parts.made.map((l) => l.name)).toEqual(["Bolo"]);
    expect(splitCart(vitrine).ready?.kind).toBe("vitrine");
    expect(splitCart(cake).ready).toBeNull();
    expect(readyKind(both)).toBe("delivery");
  });

  it("fixes how the ready-now part leaves: delivery by delivery, vitrine by pickup", () => {
    expect(readyFulfillment("delivery")).toBe("entrega");
    expect(readyFulfillment("vitrine")).toBe("retirada");
  });

  it("keeps the delivery mark and the made-to-order store in storage and drops anything else", () => {
    expect(parseStoredCart(JSON.stringify(delivery)).lines[0]?.channel).toBe("delivery");
    const forged = { ...vitrine, lines: [{ ...vitrine.lines[0], channel: "outro" }] };
    expect(parseStoredCart(JSON.stringify(forged)).lines[0]).not.toHaveProperty("channel");
    expect(parseStoredCart(JSON.stringify({ ...cake, madeStoreSlug: "afonso-pena" })).madeStoreSlug).toBe("afonso-pena");
    expect(parseStoredCart(JSON.stringify({ ...cake, madeStoreSlug: 5 }))).not.toHaveProperty("madeStoreSlug");
  });
});

describe("delivery categories in the panel", () => {
  it("still reads the old delivery kind (stage 17 keeps it until emptied)", () => {
    expect(categorySchema.safeParse({ name: "Delivery doces", kind: "delivery" }).success).toBe(true);
  });

  it("takes only delivery-only products in an old delivery category (stages 17 and 19)", () => {
    const base = { name: "Item", category_id: A, price: "10,00" };
    const product = (fields: Record<string, unknown>) => productSchema.parse({ ...base, ...fields });
    const cake = { type: "bolo_kg", weights_kg: ["1"], formats: "Redondo", lead_time_hours: "36" };
    const kit = { type: "kit", kit_contents: "Doces", lead_time_hours: "36" };
    expect(productCategoryProblem(product({ type: "vitrine", in_delivery: "on" }), "delivery")).toBeNull();
    expect(productCategoryProblem(product({ type: "vitrine", in_vitrine: "on" }), "delivery")).not.toBeNull();
    expect(productCategoryProblem(product({ type: "vitrine_kg" }), "delivery")).not.toBeNull();
    expect(productCategoryProblem(product(cake), "delivery")).not.toBeNull();
    expect(productCategoryProblem(product(kit), "delivery")).not.toBeNull();
    expect(productCategoryProblem(product({ type: "vitrine_kg" }), "vitrine")).toBeNull();
    expect(productCategoryProblem(product({ type: "vitrine", in_vitrine: "on" }), "vitrine")).toBeNull();
  });
});
