import type { Tables } from "@/lib/database.types";
import { productImageUrl } from "@/lib/images";
import { createPublicClient } from "@/lib/supabase/public";
import { piecePriceCents } from "@/lib/weight";

export type Store = Pick<Tables<"stores">, "id" | "slug" | "name" | "address" | "phone" | "whatsapp_made_to_order" | "whatsapp_support" | "hours" | "accepts_made_to_order"
>;

export type MenuProduct = {
  id: string;
  slug: string;
  name: string;
  description: string;
  priceCents: number;
  imageUrl: string;
  imageAlt: string;
  available: boolean;
  availableQty: number;
  // Weighed showcase cake (stage 10): priceCents is per kg and each piece is
  // one cake on the shelf. null for items sold by unit.
  pieces: MenuPiece[] | null;
  // Stage 20 (AD-036): Natal product that may be ordered for a date (no stock).
  preorder?: boolean;
};

// Display price only; the database recomputes it when quoting and ordering.
export type MenuPiece = { id: string; weightG: number; priceCents: number };

export type MenuCategory = {
  id: string;
  slug: string;
  name: string;
  products: MenuProduct[];
};

export type HomeHighlight = {
  id: string;
  slot: Tables<"highlights">["slot"];
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  productId: string | null;
};

type HighlightRow = Pick<
  Tables<"highlights">,
  "id" | "slot" | "title" | "subtitle" | "image_path" | "cta_label" | "cta_href" | "product_id"
> & { product: { product_images: { path: string; sort: number }[] } | null };

// Drops highlights whose linked product is hidden from the public (inactive or
// pending price: RLS returns product = null). Image: own, else product cover.
export function toHomeHighlights(rows: HighlightRow[]): HomeHighlight[] {
  return rows
    .filter((row) => !row.product_id || row.product)
    .map((row) => {
      const cover = row.product
        ? [...row.product.product_images].sort((a, b) => a.sort - b.sort)[0]?.path
        : undefined;
      const path = row.image_path ?? cover ?? null;
      return {
        id: row.id,
        slot: row.slot,
        title: row.title,
        subtitle: row.subtitle,
        imageUrl: path ? productImageUrl(path) : null,
        ctaLabel: row.cta_label,
        ctaHref: row.cta_href,
        productId: row.product_id,
      };
    });
}

// RLS already limits highlights to active ones inside their period.
export async function listHomeHighlights(): Promise<HomeHighlight[]> {
  const supabase = await createPublicClient();
  const { data, error } = await supabase
    .from("highlights")
    .select("id, slot, title, subtitle, image_path, cta_label, cta_href, product_id, product:products(product_images(path, sort))")
    .order("sort");

  if (error) throw new Error(`Could not load highlights: ${error.message}`);
  return toHomeHighlights(data);
}

export function isSoldInStore(storeIds: string[], storeId: string): boolean {
  return storeIds.length === 0 || storeIds.includes(storeId);
}

export async function listStores(): Promise<Store[]> {
  const supabase = await createPublicClient();
  const { data, error } = await supabase
    .from("stores")
    .select("id, slug, name, address, phone, whatsapp_made_to_order, whatsapp_support, hours, accepts_made_to_order")
    .order("sort");

  if (error) throw new Error(`Could not load stores: ${error.message}`);
  return data;
}

// product_id -> quantity available (the public view caps it at 10).
async function loadAvailability(storeId: string): Promise<Map<string, number>> {
  const supabase = await createPublicClient();
  const { data, error } = await supabase
    .from("product_availability")
    .select("product_id, quantity")
    .eq("store_id", storeId);

  if (error) throw new Error(`Could not load availability: ${error.message}`);
  return new Map(data.map((row) => [row.product_id ?? "", row.quantity ?? 0]));
}

// product_id -> available pieces of weighed cakes in the store, lightest first.
export async function loadPieces(storeId: string): Promise<Map<string, { id: string; weightG: number }[]>> {
  const supabase = await createPublicClient();
  const { data, error } = await supabase
    .from("piece_availability")
    .select("id, product_id, weight_g")
    .eq("store_id", storeId)
    .order("weight_g");

  if (error) throw new Error(`Could not load pieces: ${error.message}`);
  const byProduct = new Map<string, { id: string; weightG: number }[]>();
  for (const row of data) {
    if (!row.id || !row.product_id || row.weight_g === null) continue;
    const list = byProduct.get(row.product_id) ?? [];
    list.push({ id: row.id, weightG: row.weight_g });
    byProduct.set(row.product_id, list);
  }
  return byProduct;
}

export function toMenuPieces(pieces: { id: string; weightG: number }[], pricePerKgCents: number): MenuPiece[] {
  return pieces.map((piece) => ({ ...piece, priceCents: piecePriceCents(pricePerKgCents, piece.weightG) }));
}

// Stage 13: the delivery menu is the same shape. Stage 17 (AD-032): it holds
// the unit products shown for delivery, under any category; the vitrine holds
// the showcase products of vitrine categories. Stage 19 (AD-035): a unit
// product says where it is shown (in_vitrine, in_delivery), so one product
// may be in both. Stage 18 (AD-033): seasonal products (/natal) are in
// neither; they have their own menu.
export type MenuKind = "vitrine" | "delivery" | "natal";

async function loadVitrineCategories(kind: MenuKind) {
  const supabase = await createPublicClient();
  let query = supabase
    .from("categories")
    .select(
      "id, slug, name, products(id, slug, name, description, price_cents, sort, type, store_ids, preorder, product_images(path, alt, sort))",
    )
    .in("products.type", kind === "vitrine" ? ["vitrine", "vitrine_kg"] : ["vitrine"])
    .eq("products.seasonal", kind === "natal");
  if (kind === "vitrine") query = query.eq("products.in_vitrine", true);
  if (kind === "delivery") query = query.eq("products.in_delivery", true);
  if (kind === "vitrine") query = query.eq("kind", "vitrine");
  const { data, error } = await query.order("sort").order("sort", { referencedTable: "products" });

  if (error) throw new Error(`Could not load menu: ${error.message}`);
  return data;
}

// Active vitrine products sold in the store, grouped by category, with the
// store's availability. Categories without products are dropped.
export async function listVitrineMenu(storeId: string, kind: MenuKind = "vitrine"): Promise<MenuCategory[]> {
  const [categories, available, pieces] = await Promise.all([
    loadVitrineCategories(kind),
    loadAvailability(storeId),
    loadPieces(storeId),
  ]);

  return categories
    .map((category) => ({
      id: category.id,
      slug: category.slug,
      name: category.name,
      products: category.products
        .filter((product) => isSoldInStore(product.store_ids, storeId))
        .map((product): MenuProduct => {
          const cover = [...product.product_images].sort((a, b) => a.sort - b.sort)[0];
          const productPieces =
            product.type === "vitrine_kg" ? toMenuPieces(pieces.get(product.id) ?? [], product.price_cents) : null;
          const availableQty = productPieces ? productPieces.length : (available.get(product.id) ?? 0);
          return {
            id: product.id,
            slug: product.slug,
            name: product.name,
            description: product.description,
            priceCents: product.price_cents,
            imageUrl: productImageUrl(cover?.path ?? null),
            imageAlt: cover?.alt || product.name,
            available: availableQty > 0,
            availableQty,
            pieces: productPieces,
            preorder: product.preorder,
          };
        }),
    }))
    .filter((category) => category.products.length > 0);
}

// Stage 13 (AD-022): products sold for delivery, with the store's stock.
export function listDeliveryMenu(storeId: string): Promise<MenuCategory[]> {
  return listVitrineMenu(storeId, "delivery");
}

// Stage 18 (AD-033): the season page (/natal). Each store that sells at least
// one seasonal product, with its menu and stock; empty when the season is off.
export async function listSeasonalMenus(stores: Store[]): Promise<{ store: Store; categories: MenuCategory[] }[]> {
  const menus = await Promise.all(
    stores.map(async (store) => ({ store, categories: await listVitrineMenu(store.id, "natal") })),
  );
  return menus.filter((menu) => menu.categories.length > 0);
}

// Header link and home banner: whether any seasonal product is visible.
export async function hasSeasonalProducts(): Promise<boolean> {
  const supabase = await createPublicClient();
  // A plain GET (not a HEAD count) so the answer goes through the catalog cache.
  const { data, error } = await supabase.from("products").select("id").eq("seasonal", true).limit(1);
  if (error) throw new Error(`Could not check seasonal products: ${error.message}`);
  return data.length > 0;
}

// Drops weighed cakes (and the categories left empty) for places that only
// sell by unit.
export function withoutWeighed(menu: MenuCategory[]): MenuCategory[] {
  return menu
    .map((category) => ({ ...category, products: category.products.filter((product) => product.pieces === null) }))
    .filter((category) => category.products.length > 0);
}
