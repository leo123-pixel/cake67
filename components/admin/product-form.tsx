"use client";

import { useState } from "react";
import { saveProduct } from "@/app/admin/(panel)/produtos/actions";
import { Field, FormMessage } from "@/components/admin/field";
import { useAdminForm } from "@/components/admin/use-admin-form";
import { MoneyInput } from "@/components/admin/money-input";
import { SubmitButton } from "@/components/admin/submit-button";
import type { Tables } from "@/lib/database.types";
import type { ManagedStore, ProductFormOptions } from "@/lib/admin/products";
import { CAKE_SIZES, CATALOG_WEIGHTS, sizeName } from "@/lib/cake";
import { centsToInput } from "@/lib/money";
import { allowedProductTypes, formProductType, type FormProductType } from "@/lib/validators/product";

type ProductType = FormProductType;

// Option order in the Tipo list. A unit product is shown in the vitrine, in
// the delivery menu or in both (stage 19, AD-035).
const TYPE_LABELS: Record<ProductType, string> = {
  vitrine: "Unitário (vitrine e/ou delivery)",
  natal: "Natal (retirada ou entrega)",
  vitrine_kg: "Bolo inteiro (vitrine, por peso)",
  bolo_kg: "Bolo por kg (encomenda)",
  cento: "Cento (encomenda)",
  kit: "Kit festa (encomenda)",
};

const TYPE_HINTS: Partial<Record<ProductType, string>> = {
  vitrine: "Pronta entrega com estoque por loja. Escolha abaixo onde aparece.",
  natal:
    "Aparece só na página de Natal, com estoque por loja. O cliente escolhe receber em casa ou retirar na loja e, se aceitar encomenda, pode encomendar para uma data.",
};

const KIND_GROUPS = [
  { kind: "vitrine", label: "Vitrine" },
  { kind: "encomenda", label: "Encomenda" },
  { kind: "delivery", label: "Delivery (antiga: mova os produtos e exclua)" },
] as const;

const PRICE_LABELS: Record<ProductType, string> = {
  vitrine: "Preço unitário",
  natal: "Preço unitário",
  vitrine_kg: "Preço por kg",
  bolo_kg: "Preço por kg",
  cento: "Preço do cento",
  kit: "Preço do kit",
};

// The catalog weights (one per menu size) are what a new cake offers.
const CATALOG_OPTIONS = CATALOG_WEIGHTS.map(String);

function sizesAt(weight: string) {
  return CAKE_SIZES.filter((size) => String(size.refKg) === weight).map(sizeName).join(", ");
}
const DEFAULT_FORMATS = "Redondo, Retangular, Régua";

type Props = {
  product?: Tables<"products">;
  addonIds?: string[];
  options: ProductFormOptions;
  // Attendant who manages their store's products (stage 16): the store is
  // fixed and the types are the ones it sells. null/undefined = admin.
  fixedStore?: ManagedStore | null;
};

export function ProductForm({ product, addonIds = [], options, fixedStore }: Props) {
  const [state, action, round] = useAdminForm(saveProduct.bind(null, product?.id ?? null), { ok: false });

  // Echoed values after a failed submit win over the saved product.
  const echoed = state.values;
  const text = (key: string, saved: string) => (echoed ? String(echoed[key] ?? "") : saved);
  const list = (key: string, saved: string[]) => (echoed ? ((echoed[key] as string[]) ?? []) : saved);
  const checked = (key: string, saved: boolean) => (echoed ? echoed[key] === "on" : saved);
  const errors = state.fieldErrors ?? {};

  const [type, setType] = useState<ProductType>(
    (echoed?.type as ProductType | undefined) ?? (product ? formProductType(product) : "vitrine"),
  );

  const storeIds = list("store_ids", product?.store_ids ?? []);
  const weights = list("weights_kg", product?.weights_kg.length ? product.weights_kg.map(String) : CATALOG_OPTIONS);
  // Weights outside the catalog that the cake still offers stay listed so saving keeps them.
  const weightOptions = [...new Set([...CATALOG_WEIGHTS, ...(product?.weights_kg ?? []).map(Number)])].sort((a, b) => a - b).map(String);
  // A pending price saved as 0 shows an empty field instead of "0,00".
  const savedPrice =
    product && !(product.price_pending && product.price_cents === 0) ? centsToInput(product.price_cents) : "";
  const chosenAddons = list("addon_ids", addonIds);
  // Stage 20: a new Natal product starts with the 24 h of the chocotones.
  const leadTime = text("lead_time_hours", String(product?.lead_time_hours ?? (type === "natal" ? 24 : 36)));
  const visibleAddons = options.addons.filter((addon) => addon.active || chosenAddons.includes(addon.id));

  return (
    <form key={round} action={action} className="space-y-8">
      <FormMessage state={state} />

      <fieldset className="space-y-4">
        <legend className="mb-2 text-xl text-olive">Dados</legend>
        <Field label="Nome" name="name" errors={errors.name}>
          <input
            id="name"
            name="name"
            required
            defaultValue={text("name", product?.name ?? "")}
            aria-invalid={Boolean(errors.name)}
            className="field-input"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Categoria" name="category_id" errors={errors.category_id}>
            <select
              id="category_id"
              name="category_id"
              required
              defaultValue={text("category_id", product?.category_id ?? "")}
              aria-invalid={Boolean(errors.category_id)}
              className="field-input"
            >
              <option value="" disabled>
                Escolha…
              </option>
              {KIND_GROUPS.map((group) => {
                const categories = options.categories.filter((category) => category.kind === group.kind);
                if (categories.length === 0) return null;
                return (
                  <optgroup key={group.kind} label={group.label}>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </Field>
          <Field label="Tipo" name="type" errors={errors.type} hint={TYPE_HINTS[type]}>
            <select
              id="type"
              name="type"
              value={type}
              onChange={(event) => setType(event.target.value as ProductType)}
              className="field-input"
            >
              {Object.entries(TYPE_LABELS)
                .filter(([value]) => !fixedStore || allowedProductTypes(fixedStore.accepts_made_to_order).includes(value as ProductType))
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </Field>
        </div>
        {type === "vitrine" && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Onde aparece</p>
            <div className="flex flex-wrap gap-2">
              <label className="flex min-h-11 items-center gap-2 rounded-full border border-cocoa/15 bg-white px-3 text-sm has-checked:border-olive has-checked:bg-olive/10">
                <input
                  type="checkbox"
                  name="in_vitrine"
                  defaultChecked={checked("in_vitrine", product?.in_vitrine ?? true)}
                  className="accent-olive"
                />
                Vitrine <span className="text-cocoa-soft">· retirada na loja</span>
              </label>
              <label className="flex min-h-11 items-center gap-2 rounded-full border border-cocoa/15 bg-white px-3 text-sm has-checked:border-olive has-checked:bg-olive/10">
                <input
                  type="checkbox"
                  name="in_delivery"
                  defaultChecked={checked("in_delivery", product?.in_delivery ?? false)}
                  className="accent-olive"
                />
                Delivery <span className="text-cocoa-soft">· entrega, na aba da categoria</span>
              </label>
            </div>
            <p className="text-sm text-cocoa-soft">Nos dois, o estoque da loja é um só.</p>
            {errors.in_vitrine && <p className="text-sm text-raspberry">{errors.in_vitrine[0]}</p>}
          </div>
        )}
        {type === "natal" && (
          <div className="space-y-3">
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                name="preorder"
                defaultChecked={checked("preorder", product?.preorder ?? true)}
                className="size-5 accent-olive"
              />
              Aceita encomenda <span className="text-cocoa-soft">· o cliente encomenda para uma data, mesmo sem estoque</span>
            </label>
            <Field label="Antecedência da encomenda (horas)" name="lead_time_hours" errors={errors.lead_time_hours}>
              <input id="lead_time_hours" name="lead_time_hours" type="number" min={0} step={1} defaultValue={leadTime} className="field-input sm:max-w-40" />
            </Field>
          </div>
        )}
        <Field label="Descrição" name="description" errors={errors.description}>
          <textarea
            id="description"
            name="description"
            rows={3}
            defaultValue={text("description", product?.description ?? "")}
            className="field-input"
          />
        </Field>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 text-xl text-olive">Preço</legend>
        <Field label={PRICE_LABELS[type]} name="price" errors={errors.price}>
          <MoneyInput
            name="price"
            defaultValue={text("price", savedPrice)}
            invalid={Boolean(errors.price)}
          />
        </Field>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="price_pending"
            defaultChecked={checked("price_pending", product?.price_pending ?? false)}
            className="size-5 accent-olive"
          />
          Preço a definir (o produto não aparece no site enquanto marcado)
        </label>
      </fieldset>

      {type === "bolo_kg" && (
        <fieldset className="space-y-4">
          <legend className="mb-2 text-xl text-olive">Encomenda de bolo</legend>
          <div className="space-y-2">
            <p className="text-sm font-medium">Pesos oferecidos</p>
            <div className="flex flex-wrap gap-2">
              {weightOptions.map((weight) => (
                <label key={weight} className="flex min-h-11 items-center gap-2 rounded-full border border-cocoa/15 bg-white px-3 text-sm has-checked:border-olive has-checked:bg-olive/10">
                  <input type="checkbox" name="weights_kg" value={weight} defaultChecked={weights.includes(weight)} className="accent-olive" />
                  {weight.replace(".", ",")} kg
                  {sizesAt(weight) && <span className="text-cocoa-soft">· {sizesAt(weight)}</span>}
                </label>
              ))}
            </div>
            {errors.weights_kg && <p className="text-sm text-raspberry">{errors.weights_kg[0]}</p>}
          </div>
          <Field label="Formatos" name="formats" errors={errors.formats} hint="Separe por vírgula">
            <input
              id="formats"
              name="formats"
              defaultValue={text("formats", product?.formats.length ? product.formats.join(", ") : DEFAULT_FORMATS)}
              className="field-input"
            />
          </Field>
          {visibleAddons.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Adicionais aceitos</p>
              <div className="flex flex-wrap gap-2">
                {visibleAddons.map((addon) => (
                  <label key={addon.id} className="flex min-h-11 items-center gap-2 rounded-full border border-cocoa/15 bg-white px-3 text-sm has-checked:border-olive has-checked:bg-olive/10">
                    <input type="checkbox" name="addon_ids" value={addon.id} defaultChecked={chosenAddons.includes(addon.id)} className="accent-olive" />
                    {addon.name}
                    {!addon.active && <span className="text-cocoa-soft">(desativado)</span>}
                  </label>
                ))}
              </div>
            </div>
          )}
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              name="featured"
              defaultChecked={checked("featured", product?.featured ?? false)}
              className="size-5 accent-olive"
            />
            Especial (etiqueta &quot;Especial&quot; na home e aparece antes dos outros bolos)
          </label>
        </fieldset>
      )}

      {type === "cento" && (
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-xl text-olive">Encomenda por cento</legend>
          <Field label="Quantidade mínima" name="min_qty" errors={errors.min_qty}>
            <input id="min_qty" name="min_qty" type="number" min={1} defaultValue={text("min_qty", String(product?.min_qty ?? 25))} className="field-input" />
          </Field>
          <Field label="Aumenta de quanto em quanto" name="step_qty" errors={errors.step_qty}>
            <input id="step_qty" name="step_qty" type="number" min={1} defaultValue={text("step_qty", String(product?.step_qty ?? 25))} className="field-input" />
          </Field>
        </fieldset>
      )}

      {type === "kit" && (
        <fieldset className="space-y-4">
          <legend className="mb-2 text-xl text-olive">Kit festa</legend>
          <Field label="O que vem no kit" name="kit_contents" errors={errors.kit_contents}>
            <textarea id="kit_contents" name="kit_contents" rows={3} defaultValue={text("kit_contents", product?.kit_contents ?? "")} className="field-input" />
          </Field>
        </fieldset>
      )}

      {type !== "vitrine" && type !== "natal" && type !== "vitrine_kg" && (
        <Field label="Antecedência mínima (horas)" name="lead_time_hours" errors={errors.lead_time_hours}>
          <input id="lead_time_hours" name="lead_time_hours" type="number" min={0} step={1} defaultValue={leadTime} className="field-input sm:max-w-40" />
        </Field>
      )}

      <fieldset className="space-y-3">
        <legend className="mb-2 text-xl text-olive">Disponibilidade</legend>
        {fixedStore ? (
          <p className="text-sm text-cocoa-soft">Vendido só na {fixedStore.name}.</p>
        ) : (
          <>
            <p className="text-sm text-cocoa-soft">Lojas que vendem este produto. Nenhuma marcada = todas.</p>
            <div className="flex flex-wrap gap-2">
              {options.stores.map((store) => (
                <label key={store.id} className="flex min-h-11 items-center gap-2 rounded-full border border-cocoa/15 bg-white px-3 text-sm has-checked:border-olive has-checked:bg-olive/10">
                  <input type="checkbox" name="store_ids" value={store.id} defaultChecked={storeIds.includes(store.id)} className="accent-olive" />
                  {store.name}
                </label>
              ))}
            </div>
          </>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" name="active" defaultChecked={checked("active", product?.active ?? true)} className="size-5 accent-olive" />
          Mostrar no site
        </label>
      </fieldset>

      <div className="sticky bottom-0 -mx-4 border-t border-cocoa/10 bg-linen/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        <SubmitButton className="btn btn-primary w-full sm:w-auto">{product ? "Salvar produto" : "Criar produto"}</SubmitButton>
      </div>
    </form>
  );
}
