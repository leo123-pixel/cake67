"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbFailure, isUniqueViolation } from "@/lib/admin/common";
import { getAdminContext, NOT_ALLOWED } from "@/lib/auth";
import { invalid, readForm, type ActionState } from "@/lib/validators/common";
import { couponSchema } from "@/lib/validators/coupon";

const FOREIGN_KEY_VIOLATION = "23503";

export async function saveCoupon(couponId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const context = await getAdminContext();
  if (!context) return NOT_ALLOWED;

  const values = readForm(formData, ["channels"]);
  const parsed = couponSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const { supabase } = context;
  const { error } = couponId
    ? await supabase.from("coupons").update(parsed.data).eq("id", couponId)
    : await supabase.from("coupons").insert(parsed.data);
  if (isUniqueViolation(error)) {
    return { ok: false, message: "Confira os campos destacados.", fieldErrors: { code: ["Já existe um cupom com esse código"] }, values };
  }
  if (error) return { ...dbFailure("saveCoupon", error), values };

  revalidatePath("/admin/cupons", "layout");
  if (!couponId) redirect("/admin/cupons");
  return { ok: true, message: "Cupom salvo." };
}

// Only a coupon never used can go: orders keep a reference to theirs.
export async function deleteCoupon(couponId: string): Promise<ActionState> {
  const context = await getAdminContext();
  if (!context) return NOT_ALLOWED;

  const { error } = await context.supabase.from("coupons").delete().eq("id", couponId);
  if (error?.code === FOREIGN_KEY_VIOLATION) {
    return { ok: false, message: "Este cupom já foi usado em pedidos e não pode ser excluído. Desmarque \"Ativo\" para encerrá-lo." };
  }
  if (error) return dbFailure("deleteCoupon", error);

  revalidatePath("/admin/cupons", "layout");
  redirect("/admin/cupons");
}
