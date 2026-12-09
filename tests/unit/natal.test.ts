// Stage 18 (AD-033): seasonal products (/natal). The database enforces the
// same channel rules in order_channel/place_order
// (tests/integration/natal.test.ts).
import { describe, expect, it } from "vitest";
import {
  addLine,
  EMPTY_CART,
  lineKey,
  linePart,
  madeKind,
  mixesChannels,
  mixesMade,
  parseStoredCart,
  readyFulfillment,
  readyKind,
  splitCart,
  toOrderItems,
  withLineStore,
} from "@/lib/cart/cart";
import { orderItemsSchema } from "@/lib/validators/order";
import { natalBulkWhatsapp, splitAverageWeight } from "@/lib/natal";
import {
  allowedProductTypes,
  formProductType,
  productCategoryProblem,
  productSchema,
  storedProductType,
  toProductRow,
} from "@/lib/validators/product";

const A = "0b7c8a5e-8f7a-4c1e-9c55-2f4d2b1a9e01";
const B = "1c8d9b6f-9a8b-4d2f-8d66-3a5e3c2b0f12";
const img = "/placeholder-product.svg";

const natal = addLine(EMPTY_CART, { productId: A, type: "vitrine", name: "Nutella", imageUrl: img, qty: 1, channel: "natal" });

describe("Natal in the cart", () => {
  it("is a ready-now part of its own", () => {
    expect(linePart(natal.lines[0])).toBe("natal");
    expect(readyKind(natal)).toBe("natal");
    expect(splitCart(natal).ready?.kind).toBe("natal");
  });

  it("does not mix with the vitrine or the delivery, but goes with made-to-order items", () => {
    expect(mixesChannels(natal, { type: "vitrine" })).toBe(true);
    expect(mixesChannels(natal, { type: "vitrine", channel: "delivery" })).toBe(true);
    expect(mixesChannels(natal, { type: "bolo_kg" })).toBe(false);
    expect(mixesChannels(natal, { type: "vitrine", channel: "natal" })).toBe(false);
    const vitrine = addLine(EMPTY_CART, { productId: B, type: "vitrine", name: "Fatia", imageUrl: img, qty: 1 });
    expect(mixesChannels(vitrine, { type: "vitrine", channel: "natal" })).toBe(true);
  });

  it("leaves by delivery unless the customer picks pickup", () => {
    expect(readyFulfillment("natal")).toBe("entrega");
    expect(readyFulfillment("natal", null)).toBe("entrega");
    expect(readyFulfillment("natal", "retirada")).toBe("retirada");
    expect(readyFulfillment("vitrine", "entrega")).toBe("retirada");
    expect(readyFulfillment("delivery", "retirada")).toBe("entrega");
  });

  it("keeps the natal channel in the saved cart", () => {
    const stored = parseStoredCart(JSON.stringify({ ...natal, storeSlug: "cake67-jeriba" }));
    expect(stored.lines[0].channel).toBe("natal");
  });
});

// Stage 20 (AD-036): a Natal product ordered for a date.
const preorderLine = { productId: A, type: "vitrine" as const, name: "Nutella", imageUrl: img, qty: 1, channel: "natal" as const, options: { preorder: true as const } };

describe("Natal preorder in the cart", () => {
  const ordered = addLine(EMPTY_CART, preorderLine);

  it("is the made-to-order part, apart from the ready-now unit of the same product", () => {
    expect(linePart(ordered.lines[0])).toBe("encomenda_natal");
    expect(madeKind(ordered)).toBe("encomenda_natal");
    expect(readyKind(ordered)).toBeNull();
    const both = addLine(natal, preorderLine);
    expect(both.lines.map((l) => l.key)).toEqual([A, lineKey(A, { preorder: true })]);
    const parts = splitCart(both);
    expect(parts.ready?.kind).toBe("natal");
    expect(parts.made.map((l) => l.key)).toEqual([lineKey(A, { preorder: true })]);
    expect(parts.madeKind).toBe("encomenda_natal");
  });

  it("goes with any ready-now part but not with a cake order", () => {
    const vitrine = addLine(EMPTY_CART, { productId: B, type: "vitrine", name: "Fatia", imageUrl: img, qty: 1 });
    expect(mixesChannels(vitrine, preorderLine)).toBe(false);
    expect(mixesMade(vitrine, preorderLine)).toBe(false);
    const cake = addLine(EMPTY_CART, { productId: B, type: "kit", name: "Kit", imageUrl: img, qty: 1 });
    expect(mixesMade(cake, preorderLine)).toBe(true);
    expect(mixesMade(ordered, { type: "kit" })).toBe(true);
    expect(mixesMade(ordered, preorderLine)).toBe(false);
  });

  it("keeps its store as the made-to-order store", () => {
    const cart = withLineStore({ ...natal, storeSlug: "cake67-jeriba" }, preorderLine, "estiva");
    expect(cart).toMatchObject({ storeSlug: "cake67-jeriba", madeStoreSlug: "estiva" });
  });

  it("sends the preorder flag to the database and survives the saved cart", () => {
    const items = toOrderItems(ordered);
    expect(items).toEqual([{ product_id: A, qty: 1, preorder: true }]);
    expect(orderItemsSchema.safeParse(items).success).toBe(true);
    expect(orderItemsSchema.safeParse([{ product_id: A, qty: 1, preorder: false }]).success).toBe(false);
    const stored = parseStoredCart(JSON.stringify(ordered));
    expect(linePart(stored.lines[0])).toBe("encomenda_natal");
  });
});

describe("Natal product type in the panel", () => {
  const base = { name: "Chocotone Nutella", category_id: A, price: "147,90", active: "on" };

  it("saves as a seasonal unit product", () => {
    const row = toProductRow(productSchema.parse({ ...base, type: "natal", lead_time_hours: "24" }));
    expect(row).toMatchObject({ type: "vitrine", seasonal: true, in_delivery: false, price_cents: 14790, preorder: false });
    expect(storedProductType("natal")).toBe("vitrine");
    expect(toProductRow(productSchema.parse({ ...base, type: "vitrine", in_vitrine: "on" })).seasonal).toBe(false);
    expect(toProductRow(productSchema.parse({ ...base, type: "vitrine", in_delivery: "on" })).seasonal).toBe(false);
  });

  it("takes preorders with a lead time (stage 20)", () => {
    const row = toProductRow(productSchema.parse({ ...base, type: "natal", preorder: "on", lead_time_hours: "24" }));
    expect(row).toMatchObject({ seasonal: true, preorder: true, lead_time_hours: 24 });
    // Only a Natal product takes preorders (the database checks it too).
    expect(toProductRow(productSchema.parse({ ...base, type: "vitrine", in_vitrine: "on", preorder: "on" })).preorder).toBe(false);
    expect(productSchema.safeParse({ ...base, type: "natal", preorder: "on", lead_time_hours: "-1" }).success).toBe(false);
  });

  it("turns the saved columns back into the form type", () => {
    expect(formProductType({ type: "vitrine", seasonal: true })).toBe("natal");
    expect(formProductType({ type: "vitrine", seasonal: false })).toBe("vitrine");
  });

  it("needs a vitrine category and is open to the attendants of every store", () => {
    const natal = productSchema.parse({ ...base, type: "natal", lead_time_hours: "24" });
    expect(productCategoryProblem(natal, "vitrine")).toBeNull();
    expect(productCategoryProblem(natal, "encomenda")).toMatch(/categoria de vitrine/);
    expect(allowedProductTypes(false)).toContain("natal");
  });
});

describe("Natal page helpers", () => {
  it("splits the average weight out of the description", () => {
    expect(splitAverageWeight("Massa artesanal com gotas de chocolate. Peso médio 1 kg.")).toEqual({
      text: "Massa artesanal com gotas de chocolate.",
      weight: "1 kg",
    });
    expect(splitAverageWeight("Sem recheio. Peso médio: 600 g")).toEqual({ text: "Sem recheio.", weight: "600 g" });
    expect(splitAverageWeight("Massa artesanal.")).toEqual({ text: "Massa artesanal.", weight: null });
  });

  it("opens WhatsApp for orders above 10 units", () => {
    expect(natalBulkWhatsapp("5567999999999")).toMatch(/^https:\/\/wa\.me\/5567999999999\?text=.*10%20chocotones/);
  });
});
