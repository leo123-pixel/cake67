import type { Metadata } from "next";
import Link from "next/link";
import { ProductForm } from "@/components/admin/product-form";
import { redirect } from "next/navigation";
import { getManagedStore, getProductFormOptions } from "@/lib/admin/products";
import { productStoreId, requireProductManager } from "@/lib/auth";

export const metadata: Metadata = { title: "Novo produto" };

export default async function NewProductPage() {
  const { supabase, staff } = await requireProductManager();
  const storeId = productStoreId(staff);
  const [options, store] = await Promise.all([
    getProductFormOptions(supabase),
    storeId ? getManagedStore(supabase, storeId) : null,
  ]);
  if (storeId && !store) redirect("/admin/sem-permissao");

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <Link href="/admin/produtos" className="inline-flex min-h-11 items-center text-sm text-olive underline">
          ← Produtos
        </Link>
        <h1 className="text-3xl text-olive">Novo produto</h1>
        <p className="text-sm text-cocoa-soft">As fotos entram depois de criar o produto.</p>
      </header>
      <ProductForm options={options} fixedStore={store} />
    </section>
  );
}
