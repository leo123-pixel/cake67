// Public queries for ordering (anon, no session). Prices shown here are for
// display; the database recomputes everything when quoting and ordering.
import { parseCustomerCourier, type CustomerCourier } from "@/lib/delivery/courier-status";
import { productImageUrl } from "@/lib/images";
import type { OrderEvent } from "@/lib/order-timeline";
import { toMenuPieces, type MenuPiece } from "@/lib/catalog";
import { createPublicClient } from "@/lib/supabase/public";
import { parseStoredHours, type StoreHours } from "@/lib/validators/store";
import type { OrderSummary } from "@/lib/whatsapp";

export type CheckoutStore = {
  id: string;
  slug: string;
  name: string;
  address: string;
  hours: StoreHours;
  // Stage 12: the store takes InfinitePay payments (account + key on the server).
  onlinePayment: boolean;
  // Takes made-to-order orders (Loja 3 · Jeribá sells only vitrine and delivery).
  madeToOrder: boolean;
};

// `ready` says whether a store's InfinitePay account has its key on the server
// (lib/payments/server.ts); this file is also imported by client components,
// so it does not read server env itself.
export async function listCheckoutStores(ready: (handle: string | null) => boolean = () => false): Promise<CheckoutStore[]> {
  const supabase = await createPublicClient();
  const { data, error } = await supabase
    .from("stores")
    .select("id, slug, name, address, hours, payment_handle, accepts_made_to_order")
    .order("sort");
  if (error) throw new Error(`Could not load stores: ${error.message}`);
  return data.map(({ payment_handle, accepts_made_to_order, ...store }) => ({
    ...store,
    madeToOrder: accepts_made_to_order,
    hours: parseStoredHours(store.hours),
    onlinePayment: ready(payment_handle),
  }));
}

export type Addon = { id: string; name: string; priceCents: number };

export type MadeToOrderProduct = {
  id: string;
  slug: string;
  name: string;
  description: string;
  type: "bolo_kg" | "cento" | "kit";
  priceCents: number;
  imageUrl: string;
  leadTimeHours: number;
  weightsKg: number[];
  formats: string[];
  minQty: number | null;
  stepQty: number | null;
  kitContents: string | null;
  storeIds: string[];
  addons: Addon[];
};

export type ShowcaseCake = {
  id: string;
  slug: string;
  name: string;
  description: string;
  // null while the price is pending: shown without price, ordered via WhatsApp (AD-012).
  priceCents: number | null;
  weightsKg: number[];
  formats: string[];
  leadTimeHours: number;
  storeIds: string[];
  featured: boolean;
  cakeOfMonth: boolean;
  imageUrl: string;
  // Every photo in the panel order (the first is imageUrl), for the gallery.
  imageUrls: string[];
  // Seed photos are AI-generated/watercolors from the prototype.
  illustrativePhoto: boolean;
  addons: Addon[];
};

type ShowcaseRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  price_cents: number | null;
  weights_kg: (number | string)[];
  formats: string[];
  lead_time_hours: number;
  store_ids: string[];
  featured: boolean;
  cake_of_month: boolean;
  image_path: string | null;
  addons: { id: string; name: string; price_cents: number }[];
};

// Every active cake for the home, including pending prices (list_cake_showcase).
export async function listCakeShowcase(): Promise<ShowcaseCake[]> {
  const supabase = await createPublicClient();
  const { data, error } = await supabase.rpc("list_cake_showcase", undefined, { get: true });
  if (error) throw new Error(`Could not load cakes: ${error.message}`);
  const rows = data as unknown as ShowcaseRow[];
  const { data: images, error: imagesError } = await supabase
    .from("product_images")
    .select("product_id, path")
    .in(
      "product_id",
      rows.map((cake) => cake.id),
    )
    .order("sort");
  if (imagesError) throw new Error(`Could not load cake photos: ${imagesError.message}`);
  const photos = new Map<string, string[]>();
  for (const image of images) photos.set(image.product_id, [...(photos.get(image.product_id) ?? []), productImageUrl(image.path)]);

  return rows.map((cake) => ({
    id: cake.id,
    slug: cake.slug,
    name: cake.name,
    description: cake.description,
    priceCents: cake.price_cents,
    weightsKg: cake.weights_kg.map(Number),
    formats: cake.formats,
    leadTimeHours: cake.lead_time_hours,
    storeIds: cake.store_ids,
    featured: cake.featured,
    cakeOfMonth: cake.cake_of_month,
    imageUrl: productImageUrl(cake.image_path),
    imageUrls: photos.get(cake.id) ?? [productImageUrl(cake.image_path)],
    illustrativePhoto: cake.image_path?.startsWith("seed/") ?? false,
    addons: cake.addons.map((addon) => ({ id: addon.id, name: addon.name, priceCents: addon.price_cents })),
  }));
}

// Cakes, cento and kits on sale (RLS hides inactive and pending-price ones).
export async function listMadeToOrder(): Promise<MadeToOrderProduct[]> {
  const supabase = await createPublicClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, slug, name, description, type, price_cents, sort, lead_time_hours, weights_kg, formats, min_qty, step_qty, kit_contents, store_ids, product_images(path, sort), product_addons(addon:addons(id, name, price_cents, sort))",
    )
    .in("type", ["bolo_kg", "cento", "kit"])
    .order("sort");
  if (error) throw new Error(`Could not load made-to-order products: ${error.message}`);

  return data.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description,
    type: p.type as MadeToOrderProduct["type"],
    priceCents: p.price_cents,
    imageUrl: productImageUrl([...p.product_images].sort((a, b) => a.sort - b.sort)[0]?.path ?? null),
    leadTimeHours: p.lead_time_hours,
    weightsKg: p.weights_kg.map(Number),
    formats: p.formats,
    minQty: p.min_qty,
    stepQty: p.step_qty,
    kitContents: p.kit_contents,
    storeIds: p.store_ids,
    // Inactive addons are hidden by RLS (addon comes back null).
    addons: p.product_addons
      .map((link) => link.addon)
      .filter((addon): addon is NonNullable<typeof addon> => addon !== null)
      .sort((a, b) => a.sort - b.sort)
      .map((addon) => ({ id: addon.id, name: addon.name, priceCents: addon.price_cents })),
  }));
}

export type ProductPage = {
  id: string;
  slug: string;
  name: string;
  description: string;
  type: "vitrine" | "vitrine_kg" | "bolo_kg" | "cento" | "kit";
  priceCents: number;
  // Stage 13: product of the delivery menu only (sold only for delivery).
  delivery: boolean;
  // Stage 19 (AD-035): also in the delivery menu; this page adds it for pickup.
  alsoDelivery: boolean;
  // Stage 18 (AD-033): product of the season page (delivery or pickup).
  seasonal: boolean;
  // Stage 20 (AD-036): it may also be ordered for a date (on /natal).
  preorder: boolean;
  images: { url: string; alt: string }[];
  // pieces: weighed showcase cakes on that store's shelf (stage 10), else null.
  stores: { id: string; slug: string; name: string; availableQty: number | null; pieces: MenuPiece[] | null }[];
};

export async function getProductPage(slug: string): Promise<ProductPage | null> {
  const supabase = await createPublicClient();
  const { data: product, error } = await supabase
    .from("products")
    .select("id, slug, name, description, type, price_cents, store_ids, product_images(path, alt, sort), in_vitrine, in_delivery, seasonal, preorder")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Could not load product: ${error.message}`);
  if (!product) return null;

  const weighed = product.type === "vitrine_kg";
  const [{ data: stores, error: storesError }, { data: availability, error: availabilityError }, pieceRows] =
    await Promise.all([
      supabase.from("stores").select("id, slug, name").order("sort"),
      supabase.from("product_availability").select("store_id, quantity").eq("product_id", product.id),
      weighed
        ? supabase.from("piece_availability").select("id, store_id, weight_g").eq("product_id", product.id).order("weight_g")
        : null,
    ]);
  if (storesError ?? availabilityError ?? pieceRows?.error) throw new Error("Could not load product availability");

  const piecesOf = (storeId: string) =>
    toMenuPieces(
      (pieceRows?.data ?? [])
        .filter((row) => row.store_id === storeId && row.id && row.weight_g !== null)
        .map((row) => ({ id: row.id!, weightG: row.weight_g! })),
      product.price_cents,
    );

  const quantities = new Map((availability ?? []).map((row) => [row.store_id, row.quantity ?? 0]));
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    description: product.description,
    type: product.type,
    priceCents: product.price_cents,
    delivery: product.type === "vitrine" && product.in_delivery && !product.in_vitrine,
    alsoDelivery: product.type === "vitrine" && product.in_delivery && product.in_vitrine && !product.seasonal,
    seasonal: product.seasonal,
    preorder: product.seasonal && product.preorder,
    images: [...product.product_images]
      .sort((a, b) => a.sort - b.sort)
      .map((image) => ({ url: productImageUrl(image.path), alt: image.alt || product.name })),
    stores: (stores ?? [])
      .filter((store) => product.store_ids.length === 0 || product.store_ids.includes(store.id))
      .map((store) => {
        const pieces = weighed ? piecesOf(store.id) : null;
        return {
          ...store,
          availableQty: pieces ? pieces.length : product.type === "vitrine" ? (quantities.get(store.id) ?? 0) : null,
          pieces,
        };
      }),
  };
}

export type PublicPayment = {
  status: "aguardando_pagamento" | "pago" | "expirado" | "cancelado" | "conferir" | null;
  method: "credit_card" | "pix" | null;
  installments: number | null;
  amount_cents: number | null;
  paid_amount_cents: number | null;
  paid_at: string | null;
  receipt_url: string | null;
  // InfiniteTag while the order can be paid on the site, else null (stage 12).
  handle: string | null;
  // Stage 14: codes of the other parts paid in the same link.
  paid_with?: string[];
};

// Stage 14 (AD-023): the other part of the same checkout.
export type LinkedOrder = {
  code: string;
  token: string;
  status: PublicOrder["status"];
  has_made_to_order: boolean;
  fulfillment: "retirada" | "entrega";
  scheduled_for: string | null;
  total_cents: number;
  // Stage 22 (AD-038): discount of a Pix-only coupon, still waiting for Pix.
  pix_discount_cents?: number;
  store_name: string;
  payment_status: PublicPayment["status"];
  handle: string | null;
};

export type PublicOrder = OrderSummary & {
  status: "novo" | "confirmado" | "em_producao" | "pronto" | "entregue" | "cancelado" | "expirado";
  created_at: string;
  expires_at: string | null;
  has_made_to_order: boolean;
  events: OrderEvent[];
  payment: PublicPayment;
  linked: LinkedOrder[];
  // Stage 14: made-to-order delivery by the store's own car, and its km.
  own_delivery: boolean;
  delivery_km: number | null;
};

const NO_PAYMENT: PublicPayment = {
  status: null,
  method: null,
  installments: null,
  amount_cents: null,
  paid_amount_cents: null,
  paid_at: null,
  receipt_url: null,
  handle: null,
};

// Stage 15 (D11): the Juma courier of the order, as the customer sees it.
export async function getOrderCourier(code: string, token: string): Promise<CustomerCourier | null> {
  if (!/^C67-\d{6}$/.test(code) || !/^[0-9a-f]{32}$/.test(token)) return null;
  const supabase = await createPublicClient();
  const { data, error } = await supabase.rpc("get_order_courier", { p_code: code, p_token: token });
  if (error) {
    console.error(`get_order_courier: ${error.message}`);
    return null;
  }
  return parseCustomerCourier(data);
}

export async function getOrderPublic(code: string, token: string): Promise<PublicOrder | null> {
  if (!/^C67-\d{6}$/.test(code) || !/^[0-9a-f]{32}$/.test(token)) return null;
  const supabase = await createPublicClient();
  // Fee and total come from their own function (stage 11): get_order_public is
  // left as it is in the project.
  const [order, delivery] = await Promise.all([
    supabase.rpc("get_order_public", { p_code: code, p_token: token }),
    supabase.rpc("get_order_delivery", { p_code: code, p_token: token }),
  ]);
  if (order.error) throw new Error(`Could not load order: ${order.error.message}`);
  if (delivery.error) throw new Error(`Could not load order delivery: ${delivery.error.message}`);
  const data = order.data as Omit<PublicOrder, "delivery_fee_cents" | "total_cents" | "own_delivery" | "delivery_km"> | null;
  if (!data) return null;
  const fee = delivery.data as {
    delivery_fee_cents: number | null;
    total_cents: number;
    own_delivery?: boolean;
    delivery_km?: number | string | null;
  } | null;
  const km = fee?.delivery_km === null || fee?.delivery_km === undefined ? null : Number(fee.delivery_km);
  return {
    ...data,
    payment: data.payment ?? NO_PAYMENT,
    linked: data.linked ?? [],
    delivery_fee_cents: fee?.delivery_fee_cents ?? null,
    total_cents: fee?.total_cents ?? data.subtotal_cents - (data.discount_cents ?? 0),
    own_delivery: fee?.own_delivery ?? false,
    delivery_km: km !== null && Number.isFinite(km) ? km : null,
  };
}

export type PublicSettings = {
  reservation_minutes: number;
  order_whatsapp_template: string;
  privacy_text: string;
  privacy_reviewed: boolean;
};

export async function getPublicSettings(): Promise<PublicSettings> {
  const supabase = await createPublicClient();
  const { data, error } = await supabase.rpc("get_public_settings", undefined, { get: true });
  if (error || !data) throw new Error(`Could not load settings: ${error?.message ?? "empty"}`);
  return data as PublicSettings;
}
