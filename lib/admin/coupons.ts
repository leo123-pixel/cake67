import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { couponStatus } from "@/lib/coupons";
import type { Database } from "@/lib/database.types";

type Client = SupabaseClient<Database>;

// Uses per coupon, counted like the database: one per checkout (one or two
// orders) that was not cancelled nor expired.
async function countUses(supabase: Client, couponId?: string): Promise<Map<string, number>> {
  let query = supabase
    .from("orders")
    .select("id, checkout_id, coupon_id")
    .not("coupon_id", "is", null)
    .not("status", "in", "(cancelado,expirado)");
  if (couponId) query = query.eq("coupon_id", couponId);
  const { data, error } = await query;
  if (error) throw new Error(`Could not count coupon uses: ${error.message}`);
  const checkouts = new Map<string, Set<string>>();
  for (const order of data) {
    if (!order.coupon_id) continue;
    const set = checkouts.get(order.coupon_id) ?? new Set<string>();
    set.add(order.checkout_id ?? order.id);
    checkouts.set(order.coupon_id, set);
  }
  return new Map([...checkouts].map(([id, set]) => [id, set.size]));
}

export async function listAdminCoupons(supabase: Client) {
  const [{ data, error }, uses] = await Promise.all([
    supabase.from("coupons").select("*").order("created_at", { ascending: false }),
    countUses(supabase),
  ]);
  if (error) throw new Error(`Could not load coupons: ${error.message}`);
  return data.map((coupon) => {
    const used = uses.get(coupon.id) ?? 0;
    return { ...coupon, uses: used, status: couponStatus(coupon, used) };
  });
}

export type AdminCouponRow = Awaited<ReturnType<typeof listAdminCoupons>>[number];

export async function getAdminCoupon(supabase: Client, id: string) {
  const [{ data, error }, uses] = await Promise.all([
    supabase.from("coupons").select("*").eq("id", id).maybeSingle(),
    countUses(supabase, id),
  ]);
  if (error) throw new Error(`Could not load coupon: ${error.message}`);
  return data ? { ...data, uses: uses.get(id) ?? 0 } : null;
}
