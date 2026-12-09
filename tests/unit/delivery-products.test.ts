// Stage 17 (AD-032): "Delivery" is a product type in the panel, saved as a
// unit product with delivery_only, in any category.
import { describe, expect, it } from "vitest";
import {
  formProductType,
  productCategoryProblem,
  productSchema,
  storedProductType,
  toProductRow,
} from "@/lib/validators/product";

const CATEGORY = "0b7c8a5e-8f7a-4c1e-9c55-2f4d2b1a9e01";
const base = { name: "Coxinha de costela", category_id: CATEGORY, price: "12,00", active: "on" };

describe("Delivery product type", () => {
  it("saves a Delivery product as a unit product sold only for delivery", () => {
    const row = toProductRow(productSchema.parse({ ...base, type: "delivery" }));
    expect(row).toMatchObject({ type: "vitrine", delivery_only: true, price_cents: 1200, featured: false });
    expect(row).not.toHaveProperty("lead_time_hours");
  });

  it("keeps every other type out of the delivery menu", () => {
    expect(toProductRow(productSchema.parse({ ...base, type: "vitrine" }))).toMatchObject({ type: "vitrine", delivery_only: false });
    expect(toProductRow(productSchema.parse({ ...base, type: "vitrine_kg" })).delivery_only).toBe(false);
    const cake = { ...base, type: "bolo_kg", weights_kg: ["1"], formats: "Redondo", lead_time_hours: "36" };
    expect(toProductRow(productSchema.parse(cake)).delivery_only).toBe(false);
  });

  it("turns the saved columns back into the form type", () => {
    expect(formProductType({ type: "vitrine", delivery_only: true, seasonal: false })).toBe("delivery");
    expect(formProductType({ type: "vitrine", delivery_only: false, seasonal: false })).toBe("vitrine");
    expect(formProductType({ type: "bolo_kg", delivery_only: false, seasonal: false })).toBe("bolo_kg");
    expect(storedProductType("delivery")).toBe("vitrine");
    expect(storedProductType("cento")).toBe("cento");
  });

  it("goes in any category, no longer one named Delivery", () => {
    expect(productCategoryProblem("delivery", "vitrine")).toBeNull();
    expect(productCategoryProblem("delivery", "encomenda")).toBeNull();
    expect(productCategoryProblem("delivery", "delivery")).toBeNull();
  });
});
