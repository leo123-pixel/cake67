"use client";

import Link from "next/link";
import { SortableList } from "@/components/admin/sortable-list";
import { StatusBadge } from "@/components/admin/status-badge";
import type { AdminStore } from "@/lib/admin/catalog";
import { formatWhatsapp } from "@/lib/phone";
import { reorderItems } from "../reorder-action";

export function StoresList({ stores, jumaReady }: { stores: AdminStore[]; jumaReady: Record<string, boolean> }) {
  return (
    <SortableList
      items={stores}
      label={(store) => store.name}
      onReorder={(ids) => reorderItems("stores", ids)}
      renderItem={(store) => (
        <Link href={`/admin/lojas/${store.id}`} className="block space-y-1 py-1">
          <span className="flex items-center gap-2">
            <span className="font-medium text-olive">{store.name}</span>
            {!store.active && <StatusBadge tone="gray">Inativa</StatusBadge>}
            {!store.accepts_made_to_order && <StatusBadge tone="gray">Sem encomendas</StatusBadge>}
            {!jumaReady[store.id] && <StatusBadge tone="amber">Entrega: taxa a combinar</StatusBadge>}
          </span>
          <span className="block text-sm text-cocoa-soft">{store.address}</span>
          <span className="block text-sm text-cocoa-soft">
            Pronta entrega {formatWhatsapp(store.whatsapp_ready)} · Encomenda {formatWhatsapp(store.whatsapp_made_to_order)} · SAC{" "}
            {formatWhatsapp(store.whatsapp_support)}
          </span>
        </Link>
      )}
    />
  );
}
