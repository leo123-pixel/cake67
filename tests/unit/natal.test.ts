// Stage 18 (AD-033): seasonal products (/natal). The database enforces the
// same channel rules in order_channel/place_order
// (tests/integration/natal.test.ts).
import { describe, expect, it } from "vitest";
import {
  addLine,
  EMPTY_CART,
  linePart,
  mixesChannels,
  parseStoredCart,
  readyFulfillment,
  readyKind,
  splitCart,
} from "@/lib/cart/cart";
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

describe("Natal product type in the panel", () => {
  const base = { name: "Chocotone Nutella", category_id: A, price: "147,90", active: "on" };

  it("saves as a seasonal unit product", () => {
    const row = toProductRow(productSchema.parse({ ...base, type: "natal" }));
    expect(row).toMatchObject({ type: "vitrine", seasonal: true, in_delivery: false, price_cents: 14790 });
    expect(storedProductType("natal")).toBe("vitrine");
    expect(toProductRow(productSchema.parse({ ...base, type: "vitrine", in_vitrine: "on" })).seasonal).toBe(false);
    expect(toProductRow(productSchema.parse({ ...base, type: "vitrine", in_delivery: "on" })).seasonal).toBe(false);
  });

  it("turns the saved columns back into the form type", () => {
    expect(formProductType({ type: "vitrine", seasonal: true })).toBe("natal");
    expect(formProductType({ type: "vitrine", seasonal: false })).toBe("vitrine");
  });

  it("needs a vitrine category and is open to the attendants of every store", () => {
    const natal = productSchema.parse({ ...base, type: "natal" });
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
