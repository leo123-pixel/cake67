"use client";

import { deleteProduct, duplicateProduct, setProductActive } from "@/app/admin/(panel)/produtos/actions";
import { ActionsMenu } from "./actions-menu";

type Props = { product: { id: string; name: string; active: boolean }; canDelete: boolean };

// Editar, Duplicar, Ativar/Desativar and, for admins, Excluir for one product.
// Attendants who manage their store's products only deactivate (stage 16).
export function ProductActions({ product, canDelete }: Props) {
  return (
    <ActionsMenu
      label={product.name}
      actions={[
        { label: "Editar", href: `/admin/produtos/${product.id}` },
        { label: "Duplicar", run: () => duplicateProduct(product.id) },
        product.active
          ? { label: "Desativar (tirar do site)", run: () => setProductActive(product.id, false) }
          : { label: "Ativar (mostrar no site)", run: () => setProductActive(product.id, true) },
        ...(canDelete
          ? [
              {
                label: "Excluir",
                danger: true,
                confirm: `Excluir "${product.name}"? Fotos e estoque dele também são apagados. Não dá para desfazer.`,
                run: () => deleteProduct(product.id),
              },
            ]
          : []),
      ]}
    />
  );
}
