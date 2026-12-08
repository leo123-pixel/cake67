import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { DeleteProductButton } from "@/components/admin/delete-product-button";
import { ProductForm } from "@/components/admin/product-form";
import { ProductImages } from "@/components/admin/product-images";
import { getAdminProduct, getManagedStore, getProductFormOptions } from "@/lib/admin/products";
import { productStoreId, requireProductManager } from "@/lib/auth";
import { isStoreProduct } from "@/lib/validators/product";

export const metadata: Metadata = { title: "Editar produto" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ criado?: string; duplicado?: string }>;
};

export default async function EditProductPage({ params, searchParams }: Props) {
  const { supabase, staff } = await requireProductManager();
  const { id } = await params;
  const { criado, duplicado } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();

  const storeId = productStoreId(staff);
  const [detail, options, store] = await Promise.all([
    getAdminProduct(supabase, id),
    getProductFormOptions(supabase),
    storeId ? getManagedStore(supabase, storeId) : null,
  ]);
  if (storeId && !store) redirect("/admin/sem-permissao");
  if (!detail) notFound();
  // Attendant (stage 16): only products sold only in their store.
  if (store && !isStoreProduct(detail.product, store)) redirect("/admin/sem-permissao");

  const { product, images, addonIds } = detail;

  return (
    <section className="space-y-8">
      <header className="space-y-1">
        <Link href="/admin/produtos" className="inline-flex min-h-11 items-center text-sm text-olive underline">
          ← Produtos
        </Link>
        <h1 className="text-3xl text-olive">{product.name}</h1>
        {criado && (
          <p role="status" className="rounded-xl bg-olive/10 px-4 py-3 text-sm text-olive-dark">
            Produto criado. Agora adicione as fotos.
          </p>
        )}
        {duplicado && (
          <p role="status" className="rounded-xl bg-olive/10 px-4 py-3 text-sm text-olive-dark">
            Cópia criada, fora do site. Ajuste o nome e o preço e marque &quot;Mostrar no site&quot;.
          </p>
        )}
      </header>

      <ProductImages productId={product.id} productName={product.name} images={images} />
      <ProductForm product={product} addonIds={addonIds} options={options} fixedStore={store} />
      {!store && <DeleteProductButton productId={product.id} productName={product.name} />}
    </section>
  );
}
