"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { dbFailure, isUniqueViolation, nextSort, uniqueSlug } from "@/lib/admin/common";
import { getAdminContext, NOT_ALLOWED } from "@/lib/auth";
import { invalid, readForm, type ActionState } from "@/lib/validators/common";
import { readHours, storeSchema } from "@/lib/validators/store";
import { CATALOG_TAG } from "@/lib/supabase/public";

export async function saveStore(storeId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const context = await getAdminContext();
  if (!context) return NOT_ALLOWED;

  const values = readForm(formData);
  const parsed = storeSchema.safeParse({ ...values, hours: readHours(values) });
  if (!parsed.success) return invalid(parsed.error, values);

  const { supabase } = context;
  const { delivery_category, ...fields } = parsed.data;
  const row = { ...fields, ...delivery_category };
  if (storeId) {
    const { error } = await supabase.from("stores").update(row).eq("id", storeId);
    if (error) return { ...dbFailure("updateStore", error), values };
    revalidatePath("/admin/lojas", "layout");
    revalidateTag(CATALOG_TAG);
    return { ok: true, message: "Loja salva." };
  }

  const insert = async () =>
    supabase.from("stores").insert({
      ...row,
      slug: await uniqueSlug(supabase, "stores", parsed.data.name),
      sort: await nextSort(supabase, "stores"),
    });
  let { error } = await insert();
  if (isUniqueViolation(error)) ({ error } = await insert());
  if (error) return { ...dbFailure("createStore", error), values };

  revalidatePath("/admin/lojas", "layout");
  revalidateTag(CATALOG_TAG);
  redirect("/admin/lojas");
}
