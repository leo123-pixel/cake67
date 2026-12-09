"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { getAdminContext, getProductManagerContext, NOT_ALLOWED } from "@/lib/auth";
import type { ActionState } from "@/lib/validators/common";
import { CATALOG_TAG } from "@/lib/supabase/public";

const SORTABLE = {
  categories: "/admin/categorias",
  addons: "/admin/adicionais",
  stores: "/admin/lojas",
  highlights: "/admin/destaques",
  product_images: "/admin/produtos",
} as const;

const reorderInput = z.object({
  table: z.enum(Object.keys(SORTABLE) as [keyof typeof SORTABLE, ...(keyof typeof SORTABLE)[]]),
  ids: z.array(z.uuid()).min(1),
});

export async function reorderItems(table: keyof typeof SORTABLE, ids: string[]): Promise<ActionState> {
  // Product photos are also open to attendants who manage their store's
  // products (stage 16); RLS limits the update to their own products.
  const context = table === "product_images" ? await getProductManagerContext() : await getAdminContext();
  if (!context) return NOT_ALLOWED;

  const input = reorderInput.safeParse({ table, ids });
  if (!input.success) return { ok: false, message: "Ordem inválida." };

  const { error } = await context.supabase.rpc("reorder", { p_table: input.data.table, p_ids: input.data.ids });
  if (error) {
    console.error(`reorder ${table}: ${error.message}`);
    return { ok: false, message: "Não foi possível salvar a ordem." };
  }

  revalidatePath(SORTABLE[input.data.table], "layout");
  revalidateTag(CATALOG_TAG);
  return { ok: true };
}
