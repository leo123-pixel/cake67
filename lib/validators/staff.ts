import { z } from "zod";
import { checkbox, optionalUuid, requiredText } from "./common";

const staffFields = {
  name: requiredText("Informe o nome"),
  role: z.enum(["admin", "atendente"], { error: "Escolha o perfil" }),
  store_id: optionalUuid,
  // "Pode cadastrar produtos" (stage 16): only for attendants.
  can_manage_products: checkbox,
};

function requireStoreForAttendant(
  staff: { role: "admin" | "atendente"; store_id: string | null },
  ctx: z.RefinementCtx,
) {
  if (staff.role === "atendente" && !staff.store_id) {
    ctx.addIssue({ code: "custom", path: ["store_id"], message: "Atendente precisa de uma loja" });
  }
}

// Admins are not tied to a store and already manage every product.
const clearAdminStore = <T extends { role: string; store_id: string | null; can_manage_products: boolean }>(
  staff: T,
): T => ({
  ...staff,
  store_id: staff.role === "admin" ? null : staff.store_id,
  can_manage_products: staff.role === "admin" ? false : staff.can_manage_products,
});

export const staffUpdateSchema = z
  .object(staffFields)
  .superRefine(requireStoreForAttendant)
  .transform(clearAdminStore);

export const staffInviteSchema = z
  .object({
    ...staffFields,
    email: z.string().trim().toLowerCase().pipe(z.email("Informe um e-mail válido")),
  })
  .superRefine(requireStoreForAttendant)
  .transform(clearAdminStore);
