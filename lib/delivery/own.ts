import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Stage 14 (AD-023): made-to-order delivery is the store's own car, from one
// store, with the fee from the table in settings. The database computes the
// fee (own_delivery_fee); this file only asks it.

export type OwnDelivery = { storeId: string; storeName: string };

export async function getOwnDelivery(): Promise<OwnDelivery | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("settings")
    .select("own_delivery_store_id, store:stores(name, active)")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    console.error(`own delivery: ${error.message}`);
    return null;
  }
  if (!data?.own_delivery_store_id || !data.store?.active) return null;
  return { storeId: data.own_delivery_store_id, storeName: data.store.name };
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
