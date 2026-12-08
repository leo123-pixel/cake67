// Stage 13 (AD-022): a throwaway delivery product, with stock in one store,
// for tests that need an order by delivery (vitrine items are pickup only).
// Stage 17 (AD-032): the product carries delivery_only and sits in an
// ordinary vitrine category, like the ones the panel creates now.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type Client = SupabaseClient<Database>;

export async function createDeliveryProduct(service: Client, admin: Client, storeId: string, run: string) {
  const { data: category, error: categoryError } = await service
    .from("categories")
    .select("id")
    .eq("kind", "vitrine")
    .order("sort")
    .limit(1)
    .single();
  if (categoryError) throw categoryError;

  const { data: product, error: productError } = await service
    .from("products")
    .insert({
      slug: `qa-delivery-${run}`,
      name: `QA caixa ${run}`,
      category_id: category.id,
      type: "vitrine",
      delivery_only: true,
      price_cents: 1500,
    })
    .select("id")
    .single();
  if (productError) throw productError;

  const { error: stockError } = await admin.rpc("set_stock", { p_product_id: product.id, p_store_id: storeId, p_quantity: 20 });
  if (stockError) throw stockError;

  return {
    productId: product.id,
    categoryId: category.id,
    // Orders that used it must be deleted first.
    async remove() {
      await service.from("products").delete().eq("id", product.id);
    },
  };
}
