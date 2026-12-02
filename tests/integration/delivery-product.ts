// Stage 13 (AD-022): a throwaway delivery category and product, with stock in
// one store, for tests that need an order by delivery (vitrine items are
// pickup only now).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type Client = SupabaseClient<Database>;

export async function createDeliveryProduct(service: Client, admin: Client, storeId: string, run: string) {
  const { data: category, error: categoryError } = await service
    .from("categories")
    .insert({ slug: `qa-delivery-${run}`, name: `QA delivery ${run}`, kind: "delivery", active: true })
    .select("id")
    .single();
  if (categoryError) throw categoryError;

  const { data: product, error: productError } = await service
    .from("products")
    .insert({ slug: `qa-delivery-${run}`, name: `QA caixa ${run}`, category_id: category.id, type: "vitrine", price_cents: 1500 })
    .select("id")
    .single();
  if (productError) throw productError;

  const { error: stockError } = await admin.rpc("set_stock", { p_product_id: product.id, p_store_id: storeId, p_quantity: 20 });
  if (stockError) throw stockError;

  return {
    productId: product.id,
    // Orders that used it must be deleted first.
    async remove() {
      await service.from("products").delete().eq("id", product.id);
      await service.from("categories").delete().eq("id", category.id);
    },
  };
}
