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

// Unit product, stock per store. Stage 19 (AD-035): it is shown in the
// vitrine (pickup), in the delivery menu (delivery, under any category) or in
// both, with one stock per store. Stage 17 made "Delivery" a separate type.
const vitrine = z.object({ ...common, type: z.literal("vitrine"), in_vitrine: checkbox, in_delivery: checkbox });

// Stage 18 (AD-033): "Natal" is also a type in the form only. Saved as a unit
// product with seasonal on: shown only on /natal, sold by delivery or pickup.
// Stage 20 (AD-036): it may also take preorders, lead_time_hours ahead.
const natal = z.object({ ...common, type: z.literal("natal"), preorder: checkbox, lead_time_hours: leadTime });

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
  .discriminatedUnion("type", [vitrine, natal, vitrineKg, boloKg, cento, kit], {
    error: "Escolha o tipo do produto",
  })
  .superRefine((product, ctx) => {
    if (product.type === "vitrine" && !product.in_vitrine && !product.in_delivery) {
      ctx.addIssue({ code: "custom", path: ["in_vitrine"], message: "Marque Vitrine, Delivery ou os dois" });
    }
    const cents = parseBRL(product.price);
    if (product.price_pending && product.price === "") return;
    if (cents === null) {
      ctx.addIssue({ code: "custom", path: ["price"], message: "Informe um preço válido, ex. 24,90" });
    }
  })
  .transform((product) => ({ ...product, price_cents: parseBRL(product.price) ?? 0 }));

export type ProductInput = z.output<typeof productSchema>;

// Type chosen in the form: the product types plus "natal" (stage 18).
export type FormProductType = ProductInput["type"];

// The column the form type is saved as.
export function storedProductType(type: FormProductType): Enums<"product_type"> {
  return type === "natal" ? "vitrine" : type;
}

// The form type of a saved product.
export function formProductType(product: { type: Enums<"product_type">; seasonal: boolean }): FormProductType {
  return product.seasonal ? "natal" : product.type;
}

// Where a unit product is shown (stage 19). Other types: the vitrine flag is
// not read and the delivery flag is off.
export function productPlaces(input: ProductInput): { in_vitrine: boolean; in_delivery: boolean } {
  return input.type === "vitrine"
    ? { in_vitrine: input.in_vitrine, in_delivery: input.in_delivery }
    : { in_vitrine: true, in_delivery: false };
}

// Short label of a saved product for lists in the panel.
export function productKindLabel(
  product: { type: Enums<"product_type">; seasonal: boolean; in_vitrine: boolean; in_delivery: boolean },
  typeLabels: Record<Enums<"product_type">, string>,
): string {
  if (product.seasonal) return "Natal";
  if (product.type === "vitrine" && product.in_delivery) return product.in_vitrine ? "Vitrine e Delivery" : "Delivery";
  return typeLabels[product.type];
}

type ProductRow = Omit<TablesInsert<"products">, "slug">;

// Maps validated input to columns, clearing fields that do not apply to the type.
export function toProductRow(input: ProductInput): ProductRow {
  const row: ProductRow = {
    name: input.name,
    category_id: input.category_id,
    description: input.description,
    type: storedProductType(input.type),
    // delivery_only follows these in the database (trigger, stage 19).
    ...productPlaces(input),
    seasonal: input.type === "natal",
    preorder: false,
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
    case "natal":
      return { ...row, preorder: input.preorder, lead_time_hours: input.lead_time_hours };
    case "vitrine":
    case "vitrine_kg":
      return row;
  }
}

// Category kinds each product may live in. Stage 17 (AD-032): a delivery
// product goes in any category; the old categories of kind "delivery"
// (stage 13) take only products shown only in the delivery menu until they
// are emptied (stage 19: the vitrine never lists those categories).
export function productCategoryProblem(
  input: ProductInput,
  kind: "vitrine" | "encomenda" | "delivery" | null,
): string | null {
  const { type } = input;
  if (type === "vitrine_kg" && kind !== "vitrine") return "Bolo inteiro da vitrine precisa de uma categoria de vitrine";
  if (type === "natal" && kind !== "vitrine") return "Produto de Natal precisa de uma categoria de vitrine (ex. Chocotones)";
  if (kind === "delivery") {
    const places = productPlaces(input);
    if (type !== "vitrine" || !places.in_delivery || places.in_vitrine) {
      return "Essa categoria antiga é só do Delivery: marque só Delivery ou escolha outra categoria";
    }
  }
  return null;
}

// --- stage 16: attendant who manages their store's products -----------------

type ProductType = FormProductType;

const ALL_TYPES: ProductType[] = ["vitrine", "natal", "vitrine_kg", "bolo_kg", "cento", "kit"];
const SHOWCASE_TYPES: ProductType[] = ["vitrine", "natal", "vitrine_kg"];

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
