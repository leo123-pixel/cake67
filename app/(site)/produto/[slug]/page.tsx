import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/site/add-to-cart";
import { JsonLd } from "@/components/site/json-ld";
import { PiecePicker } from "@/components/site/piece-picker";
import { siteUrl } from "@/lib/env";
import { formatBRL } from "@/lib/money";
import { OG_DEFAULTS } from "@/lib/seo";
import { getProductPage } from "@/lib/storefront";
import { productJsonLd } from "@/lib/structured-data";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getProductPage((await params).slug);
  if (!product) return {};
  const description = product.description || `${product.name} da Cake 67, em Campo Grande (MS).`;
  const cover = product.images[0];
  return {
    title: product.name,
    description,
    alternates: { canonical: `/produto/${product.slug}` },
    openGraph: {
      ...OG_DEFAULTS,
      title: `${product.name} · Cake 67`,
      description,
      url: `/produto/${product.slug}`,
      ...(cover ? { images: [{ url: cover.url, alt: cover.alt }] } : {}),
    },
  };
}

const UNIT = { vitrine: "", vitrine_kg: " o kg", bolo_kg: " o kg", cento: " o cento", kit: "" } as const;

export default async function ProductPage({ params }: Props) {
  const product = await getProductPage((await params).slug);
  if (!product) notFound();

  const [cover, ...others] = product.images;

  return (
    <div className="bg-linen text-cocoa">
      <JsonLd data={productJsonLd(product, siteUrl())} />
      <section className="mx-auto grid max-w-[1100px] gap-8 px-4 py-12 sm:px-8 md:grid-cols-2">
        <div className="space-y-3">
          <div className="grid aspect-square place-items-center rounded-3xl bg-olive p-6">
            {cover ? (
              <Image src={cover.url} alt={cover.alt} width={520} height={520} priority className="aspect-square w-full object-contain" />
            ) : (
              <span className="text-linen/70">Sem foto</span>
            )}
          </div>
          {others.length > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {others.map((image) => (
                <Image key={image.url} src={image.url} alt={image.alt} width={120} height={120} className="aspect-square rounded-xl bg-olive object-contain p-1" />
              ))}
            </div>
          )}
        </div>

        <div className="space-y-5">
          <h1 className="text-4xl text-olive">{product.name}</h1>
          {product.delivery && (
            <p className="text-sm tracking-[0.12em] text-cocoa-soft uppercase">Delivery · entrega em Campo Grande</p>
          )}
          {product.seasonal && (
            <p className="text-sm tracking-[0.12em] text-cocoa-soft uppercase">
              <Link href="/natal" className="underline">
                Natal
              </Link>{" "}
              · receba em casa ou retire na loja
            </p>
          )}
          {product.description && <p className="text-cocoa-soft">{product.description}</p>}
          <p className="text-2xl tabular-nums text-olive">
            {formatBRL(product.priceCents)}
            <span className="text-base text-cocoa-soft">{UNIT[product.type]}</span>
          </p>

          {product.type === "vitrine" ? (
            <ul className="space-y-2">
              {product.stores.map((store) => (
                <li key={store.id} className="flex items-center justify-between gap-3 rounded-2xl bg-olive p-4 text-linen">
                  <span>{store.name}</span>
                  {store.availableQty ? (
                    <AddToCart
                      productId={product.id}
                      name={product.name}
                      imageUrl={cover?.url ?? "/placeholder-product.svg"}
                      availableQty={store.availableQty}
                      storeSlug={store.slug}
                      delivery={product.delivery}
                      seasonal={product.seasonal}
                    />
                  ) : (
                    <span className="text-xs tracking-[0.12em] text-peach uppercase">Esgotado</span>
                  )}
                </li>
              ))}
            </ul>
          ) : product.type === "vitrine_kg" ? (
            <ul className="space-y-2">
              {product.stores.map((store) => (
                <li key={store.id} className="space-y-3 rounded-2xl bg-olive p-4 text-linen">
                  <span className="block">{store.name}</span>
                  <PiecePicker
                    productId={product.id}
                    name={product.name}
                    imageUrl={cover?.url ?? "/placeholder-product.svg"}
                    pieces={store.pieces ?? []}
                    storeSlug={store.slug}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <Link href="/encomendas" className="btn btn-primary">
              Montar encomenda
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
