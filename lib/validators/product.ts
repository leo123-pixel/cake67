import { z } from "zod";
import type { Enums, TablesInsert } from "@/lib/database.types";
import { parseBRL } from "@/lib/money";
import { checkbox, requiredText } from "./common";

const leadTime = z.coerce
  .number({ error: "Informe a antecedência em horas" })
  .int("Use horas inteiras")
  .min(0, "A antecedência não pode ser negativa");

const positiveInt = (message: string) => z.coerce.number({ error: message }).int(message).positive(message);

const common = {
  name: requiredText("Informe o nome"),
  category_id: z.uuid({ error: "Escolha a categoria" }),
  description: z.string().trim().default(""),
  price: z.string().trim().default(""),
  price_pending: checkbox,
  active: checkbox,
  store_ids: z.array(z.uuid()).default([]),
};

const vitrine = z.object({ ...common, type: z.literal("vitrine") });

// Stage 17 (AD-032): "Delivery" is a type in the form only. It is saved as a
// unit product (type vitrine, stock per store) with delivery_only on, so it
// shows in the delivery menu, under any category, and never in the vitrine.
const delivery = z.object({ ...common, type: z.literal("delivery") });

// Stage 18 (AD-033): "Natal" is also a type in the form only. Saved as a unit
// product with seasonal on: shown only on /natal, sold by delivery or pickup.
const natal = z.object({ ...common, type: z.literal("natal") });

// Whole cake sold by weight in the showcase: price is per kg (stage 10).
const vitrineKg = z.object({ ...common, type: z.literal("vitrine_kg") });

const boloKg = z.object({
  ...common,
  type: z.literal("bolo_kg"),
  weights_kg: z
    .array(z.coerce.number().positive())
    .min(1, "Escolha pelo menos um peso"),
  formats: z
    .string()
    .default("")
    .transform((text) => text.split(",").map((f) => f.trim()).filter(Boolean))
    .pipe(z.array(z.string()).min(1, "Informe pelo menos um formato")),
  lead_time_hours: leadTime,
  addon_ids: z.array(z.uuid()).default([]),
  // "Especial" tag on the home, listed first among the cakes.
  featured: checkbox,
});

const cento = z.object({
  ...common,
  type: z.literal("cento"),
  min_qty: positiveInt("Informe a quantidade mínima"),
  step_qty: positiveInt("Informe o passo"),
  lead_time_hours: leadTime,
});

const kit = z.object({
  ...common,
  type: z.literal("kit"),
  kit_contents: requiredText("Descreva o que vem no kit"),
  lead_time_hours: leadTime,
});

export const productSchema = z
  .discriminatedUnion("type", [vitrine, delivery, natal, vitrineKg, boloKg, cento, kit], {
    error: "Escolha o tipo do produto",
  })
  .superRefine((product, ctx) => {
    const cents = parseBRL(product.price);
    if (product.price_pending && product.price === "") return;
    if (cents === null) {
      ctx.addIssue({ code: "custom", path: ["price"], message: "Informe um preço válido, ex. 24,90" });
    }
  })
  .transform((product) => ({ ...product, price_cents: parseBRL(product.price) ?? 0 }));

export type ProductInput = z.output<typeof productSchema>;

// Type chosen in the form: the product types plus "delivery" (stage 17) and
// "natal" (stage 18).
export type FormProductType = ProductInput["type"];

// The column the form type is saved as.
export function storedProductType(type: FormProductType): Enums<"product_type"> {
  return type === "delivery" || type === "natal" ? "vitrine" : type;
}

// The form type of a saved product.
export function formProductType(product: {
  type: Enums<"product_type">;
  delivery_only: boolean;
  seasonal: boolean;
}): FormProductType {
  if (product.seasonal) return "natal";
  return product.delivery_only ? "delivery" : product.type;
}

type ProductRow = Omit<TablesInsert<"products">, "slug">;

// Maps validated input to columns, clearing fields that do not apply to the type.
export function toProductRow(input: ProductInput): ProductRow {
  const row: ProductRow = {
    name: input.name,
    category_id: input.category_id,
    description: input.description,
    type: storedProductType(input.type),
    delivery_only: input.type === "delivery",
    seasonal: input.type === "natal",
    price_cents: input.price_cents,
    price_pending: input.price_pending,
    active: input.active,
    store_ids: input.store_ids,
    featured: false,
    weights_kg: [],
    formats: [],
    min_qty: null,
    step_qty: null,
    kit_contents: null,
  };

  switch (input.type) {
    case "bolo_kg":
      return {
        ...row,
        weights_kg: input.weights_kg,
        formats: input.formats,
        lead_time_hours: input.lead_time_hours,
        featured: input.featured,
      };
    case "cento":
      return { ...row, min_qty: input.min_qty, step_qty: input.step_qty, lead_time_hours: input.lead_time_hours };
    case "kit":
      return { ...row, kit_contents: input.kit_contents, lead_time_hours: input.lead_time_hours };
    case "vitrine":
    case "delivery":
    case "natal":
    case "vitrine_kg":
      return row;
  }
}

// Category kinds each product type may live in. Stage 17 (AD-032): a
// delivery product goes in any category; the old categories of kind
// "delivery" (stage 13) take only delivery products until they are emptied.
export function productCategoryProblem(
  type: FormProductType,
  kind: "vitrine" | "encomenda" | "delivery" | null,
): string | null {
  if (type === "vitrine_kg" && kind !== "vitrine") return "Bolo inteiro da vitrine precisa de uma categoria de vitrine";
  if (type === "natal" && kind !== "vitrine") return "Produto de Natal precisa de uma categoria de vitrine (ex. Chocotones)";
  if (kind === "delivery" && type !== "delivery") return "Essa categoria é só do delivery: escolha o tipo Delivery";
  return null;
}

// --- stage 16: attendant who manages their store's products -----------------

type ProductType = FormProductType;

const ALL_TYPES: ProductType[] = ["vitrine", "delivery", "natal", "vitrine_kg", "bolo_kg", "cento", "kit"];
const SHOWCASE_TYPES: ProductType[] = ["vitrine", "delivery", "natal", "vitrine_kg"];

// Types an attendant may create: made-to-order ones only where the store takes
// orders in advance (AD-024). Mirrors can_hold_store_product in the database.
export function allowedProductTypes(acceptsMadeToOrder: boolean): ProductType[] {
  return acceptsMadeToOrder ? ALL_TYPES : SHOWCASE_TYPES;
}

// A product the attendant may edit: sold only in their store, of a type it sells.
export function isStoreProduct(
  product: { store_ids: string[]; type: ProductType },
  store: { id: string; accepts_made_to_order: boolean },
): boolean {
  return (
    product.store_ids.length === 1 &&
    product.store_ids[0] === store.id &&
    allowedProductTypes(store.accepts_made_to_order).includes(product.type)
  );
}
