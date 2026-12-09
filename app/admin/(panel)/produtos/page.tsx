import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProductActions } from "@/components/admin/product-actions";
import { StatusBadge } from "@/components/admin/status-badge";
import { listAdminCategories } from "@/lib/admin/catalog";
import { getManagedStore, listAdminProducts } from "@/lib/admin/products";
import { productStoreId, requireProductManager } from "@/lib/auth";
import { productImageUrl } from "@/lib/images";
import { formatBRL } from "@/lib/money";
import { PRODUCT_TYPE_LABELS } from "@/lib/report";
import { productKindLabel } from "@/lib/validators/product";
import { allowedProductTypes } from "@/lib/validators/product";

export const metadata: Metadata = { title: "Produtos" };

type Props = { searchParams: Promise<{ categoria?: string; busca?: string; excluido?: string }> };

export default async function ProductsPage({ searchParams }: Props) {
  const { supabase, staff } = await requireProductManager();
  const { categoria, busca, excluido } = await searchParams;
  // Attendant (stage 16): only products sold only in their store.
  const storeId = productStoreId(staff);
  const [store, categories, listed] = await Promise.all([
    storeId ? getManagedStore(supabase, storeId) : null,
    listAdminCategories(supabase),
    listAdminProducts(supabase, { categoryId: categoria || undefined, search: busca?.trim() || undefined, storeId }),
  ]);
  if (storeId && !store) redirect("/admin/sem-permissao");
  const products = store
    ? listed.filter((product) => allowedProductTypes(store.accepts_made_to_order).includes(product.type))
    : listed;

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-3xl text-olive">Produtos</h1>
          {store && <p className="text-sm text-cocoa-soft">Produtos vendidos só na {store.name}.</p>}
        </div>
        <Link href="/admin/produtos/novo" className="btn btn-primary">
          Novo produto
        </Link>
      </header>
      {excluido && (
        <p role="status" className="rounded-xl bg-olive/10 px-4 py-3 text-sm text-olive-dark">
          Produto excluído.
        </p>
      )}

      <form className="grid gap-3 sm:grid-cols-[1fr_220px_auto]">
        <input name="busca" defaultValue={busca} placeholder="Buscar pelo nome" aria-label="Buscar pelo nome" className="field-input" />
        <select name="categoria" defaultValue={categoria ?? ""} aria-label="Categoria" className="field-input">
          <option value="">Todas as categorias</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-secondary">
          Filtrar
        </button>
      </form>

      {products.length === 0 ? (
        <p className="text-cocoa-soft">Nenhum produto encontrado.</p>
      ) : (
        <ul className="divide-y divide-cocoa/10 rounded-2xl border border-cocoa/10 bg-white">
          {products.map((product) => (
            <li key={product.id} className="flex items-center gap-2 pr-3">
              <Link href={`/admin/produtos/${product.id}`} className="flex min-w-0 flex-1 items-center gap-3 p-3 hover:bg-olive/5">
                <Image
                  src={productImageUrl(product.coverPath)}
                  alt=""
                  width={56}
                  height={56}
                  unoptimized={!product.coverPath}
                  className="size-14 shrink-0 rounded-xl bg-olive object-contain"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{product.name}</p>
                  <p className="truncate text-sm text-cocoa-soft">
                    {product.categoryName} · {productKindLabel(product, PRODUCT_TYPE_LABELS)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-sm">
                  {product.price_pending ? (
                    <StatusBadge tone="amber">Preço a definir</StatusBadge>
                  ) : (
                    <span className="tabular-nums">{formatBRL(product.price_cents)}</span>
                  )}
                  {!product.active && <StatusBadge tone="gray">Inativo</StatusBadge>}
                </div>
              </Link>
              <ProductActions product={product} canDelete={!store} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
