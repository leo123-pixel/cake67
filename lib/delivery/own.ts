import "server-only";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { CATALOG_TAG } from "@/lib/supabase/public";

// Stage 14 (AD-023): made-to-order delivery is the store's own car, from one
// store, with the fee from the table in settings. The database computes the
// fee (own_delivery_fee); this file only asks it.

export type OwnDelivery = { storeId: string; storeName: string };

// Read on every home, checkout and quote: cached with the catalog (settings
// and store actions revalidate the tag). A failed read throws, so it is never
// cached, and the caller falls back to "no own delivery" for that request.
const readOwnDelivery = unstable_cache(
  async (): Promise<OwnDelivery | null> => {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("settings")
      .select("own_delivery_store_id, store:stores(name, active)")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data?.own_delivery_store_id || !data.store?.active) return null;
    return { storeId: data.own_delivery_store_id, storeName: data.store.name };
  },
  ["own-delivery"],
  { revalidate: 60, tags: [CATALOG_TAG] },
);

export async function getOwnDelivery(): Promise<OwnDelivery | null> {
  try {
    return await readOwnDelivery();
  } catch (error) {
    console.error(`own delivery: ${error instanceof Error ? error.message.slice(0, 200) : error}`);
    return null;
  }
}

// Fee in cents for the distance; null = beyond the table or no distance.
export async function ownDeliveryFee(km: number | null): Promise<number | null> {
  if (km === null) return null;
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("own_delivery_fee", { p_km: km });
  if (error) {
    console.error(`own_delivery_fee: ${error.message}`);
    return null;
  }
  return typeof data === "number" ? data : null;
}
