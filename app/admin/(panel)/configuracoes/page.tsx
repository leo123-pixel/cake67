import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const { supabase } = await requireAdmin();
  const [{ data, error }, { data: stores, error: storesError }] = await Promise.all([
    supabase
      .from("settings")
      .select(
        "reservation_minutes, order_whatsapp_template, confirmation_whatsapp_template, privacy_text, privacy_reviewed, own_delivery_store_id, own_delivery_base_km, own_delivery_base_cents, own_delivery_km_cents, own_delivery_max_km",
      )
      .eq("id", 1)
      .single(),
    supabase.from("stores").select("id, name, active").order("sort"),
  ]);
  if (error) throw new Error(`Could not load settings: ${error.message}`);
  if (storesError) throw new Error(`Could not load stores: ${storesError.message}`);

  return (
    <section className="space-y-6">
      <h1 className="text-3xl text-olive">Configurações</h1>
      <SettingsForm
        settings={{
          ...data,
          own_delivery_base_km: Number(data.own_delivery_base_km),
          own_delivery_max_km: Number(data.own_delivery_max_km),
        }}
        stores={stores}
      />
    </section>
  );
}
