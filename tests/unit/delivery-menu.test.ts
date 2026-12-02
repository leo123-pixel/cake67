// Stage 13 (AD-022): delivery menu. The database enforces the same rules in
// create_order (tests/integration/delivery-menu.test.ts).
import { describe, expect, it } from "vitest";
import { addLine, allowedFulfillment, cartChannel, EMPTY_CART, mixesChannels, parseStoredCart, type Cart } from "@/lib/cart/cart";
import { categorySchema } from "@/lib/validators/catalog";
import { productCategoryProblem } from "@/lib/validators/product";

const A = "0b7c8a5e-8f7a-4c1e-9c55-2f4d2b1a9e01";
const B = "1c8d9b6f-9a8b-4d2f-8d66-3a5e3c2b0f12";
const img = "/placeholder-product.svg";

const delivery = addLine(EMPTY_CART, { productId: A, type: "vitrine", name: "Caixa", imageUrl: img, qty: 1, channel: "delivery" });
const vitrine = addLine(EMPTY_CART, { productId: B, type: "vitrine", name: "Fatia", imageUrl: img, qty: 1 });
const cake = addLine(EMPTY_CART, { productId: B, type: "bolo_kg", name: "Bolo", imageUrl: img, qty: 1, options: { weight_kg: "2" } });

describe("cart channel", () => {
  it("is empty, delivery or store", () => {
    expect(cartChannel(EMPTY_CART)).toBeNull();
    expect(cartChannel(delivery)).toBe("delivery");
    expect(cartChannel(vitrine)).toBe("loja");
    expect(cartChannel(cake)).toBe("loja");
  });

  it("flags mixing delivery with store items, both ways", () => {
    expect(mixesChannels(EMPTY_CART, { channel: "delivery" })).toBe(false);
    expect(mixesChannels(delivery, { channel: "delivery" })).toBe(false);
    expect(mixesChannels(delivery, {})).toBe(true);
    expect(mixesChannels(vitrine, { channel: "delivery" })).toBe(true);
    expect(mixesChannels(cake, {})).toBe(false);
  });

  it("fixes fulfillment: delivery by delivery, vitrine by pickup, cakes either", () => {
    expect(allowedFulfillment(delivery)).toBe("entrega");
    expect(allowedFulfillment(vitrine)).toBe("retirada");
    expect(allowedFulfillment(cake)).toBeNull();
    const cakeAndVitrine: Cart = { ...cake, lines: [...cake.lines, ...vitrine.lines] };
    expect(allowedFulfillment(cakeAndVitrine)).toBe("retirada");
  });

  it("keeps the delivery mark in storage and drops anything else", () => {
    expect(parseStoredCart(JSON.stringify(delivery)).lines[0]?.channel).toBe("delivery");
    const forged = { ...vitrine, lines: [{ ...vitrine.lines[0], channel: "outro" }] };
    expect(parseStoredCart(JSON.stringify(forged)).lines[0]).not.toHaveProperty("channel");
  });
});

describe("delivery categories in the panel", () => {
  it("accepts the delivery kind", () => {
    expect(categorySchema.safeParse({ name: "Delivery doces", kind: "delivery" }).success).toBe(true);
  });

  it("takes only unit products", () => {
    expect(productCategoryProblem("vitrine", "delivery")).toBeNull();
    expect(productCategoryProblem("vitrine_kg", "delivery")).not.toBeNull();
    expect(productCategoryProblem("bolo_kg", "delivery")).not.toBeNull();
    expect(productCategoryProblem("kit", "delivery")).not.toBeNull();
    expect(productCategoryProblem("vitrine_kg", "vitrine")).toBeNull();
    expect(productCategoryProblem("vitrine", "vitrine")).toBeNull();
  });
});
