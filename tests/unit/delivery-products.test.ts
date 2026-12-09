// Stage 19 (AD-035): a unit product is shown in the vitrine, in the delivery
// menu or in both (stage 17 had a separate "Delivery" type, delivery_only).
import { describe, expect, it } from "vitest";
import { PRODUCT_TYPE_LABELS } from "@/lib/report";
import {
  formProductType,
  productCategoryProblem,
  productKindLabel,
  productSchema,
  storedProductType,
  toProductRow,
} from "@/lib/validators/product";

const CATEGORY = "0b7c8a5e-8f7a-4c1e-9c55-2f4d2b1a9e01";
const base = { name: "Coxinha de costela", category_id: CATEGORY, price: "12,00", active: "on" };
const unit = (places: { in_vitrine?: "on"; in_delivery?: "on" }) => ({ ...base, type: "vitrine", ...places });

describe("Where a unit product is shown", () => {
  it("saves vitrine only, delivery only and both", () => {
    expect(toProductRow(productSchema.parse(unit({ in_vitrine: "on" })))).toMatchObject({
      type: "vitrine",
      in_vitrine: true,
      in_delivery: false,
      price_cents: 1200,
    });
    expect(toProductRow(productSchema.parse(unit({ in_delivery: "on" })))).toMatchObject({
      type: "vitrine",
      in_vitrine: false,
      in_delivery: true,
    });
    const both = toProductRow(productSchema.parse(unit({ in_vitrine: "on", in_delivery: "on" })));
    expect(both).toMatchObject({ type: "vitrine", in_vitrine: true, in_delivery: true });
    expect(both).not.toHaveProperty("lead_time_hours");
    // The database derives delivery_only (trigger); the panel never writes it.
    expect(both).not.toHaveProperty("delivery_only");
  });

  it("needs at least one place", () => {
    const result = productSchema.safeParse(unit({}));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: ["in_vitrine"], message: "Marque Vitrine, Delivery ou os dois" });
  });

  it("keeps every other type out of the delivery menu", () => {
    expect(toProductRow(productSchema.parse({ ...base, type: "vitrine_kg" })).in_delivery).toBe(false);
    expect(toProductRow(productSchema.parse({ ...base, type: "natal", lead_time_hours: "24", in_delivery: "on" })).in_delivery).toBe(false);
    const cake = { ...base, type: "bolo_kg", weights_kg: ["1"], formats: "Redondo", lead_time_hours: "36", in_delivery: "on" };
    expect(toProductRow(productSchema.parse(cake)).in_delivery).toBe(false);
  });

  it("no longer has a Delivery type in the form", () => {
    expect(productSchema.safeParse({ ...base, type: "delivery" }).success).toBe(false);
    expect(formProductType({ type: "vitrine", seasonal: false })).toBe("vitrine");
    expect(formProductType({ type: "bolo_kg", seasonal: false })).toBe("bolo_kg");
    expect(storedProductType("vitrine")).toBe("vitrine");
    expect(storedProductType("cento")).toBe("cento");
  });

  it("goes in any category; an old delivery category takes delivery-only products", () => {
    const deliveryOnly = productSchema.parse(unit({ in_delivery: "on" }));
    const both = productSchema.parse(unit({ in_vitrine: "on", in_delivery: "on" }));
    expect(productCategoryProblem(deliveryOnly, "vitrine")).toBeNull();
    expect(productCategoryProblem(deliveryOnly, "encomenda")).toBeNull();
    expect(productCategoryProblem(deliveryOnly, "delivery")).toBeNull();
    expect(productCategoryProblem(both, "vitrine")).toBeNull();
    expect(productCategoryProblem(both, "delivery")).toMatch(/só do Delivery/);
  });

  it("labels the product in the panel list", () => {
    const row = { type: "vitrine" as const, seasonal: false };
    expect(productKindLabel({ ...row, in_vitrine: true, in_delivery: false }, PRODUCT_TYPE_LABELS)).toBe("Vitrine");
    expect(productKindLabel({ ...row, in_vitrine: false, in_delivery: true }, PRODUCT_TYPE_LABELS)).toBe("Delivery");
    expect(productKindLabel({ ...row, in_vitrine: true, in_delivery: true }, PRODUCT_TYPE_LABELS)).toBe("Vitrine e Delivery");
    expect(productKindLabel({ ...row, seasonal: true, in_vitrine: true, in_delivery: false }, PRODUCT_TYPE_LABELS)).toBe("Natal");
    expect(productKindLabel({ type: "cento", seasonal: false, in_vitrine: true, in_delivery: false }, PRODUCT_TYPE_LABELS)).toBe(
      "Cento",
    );
  });
});
