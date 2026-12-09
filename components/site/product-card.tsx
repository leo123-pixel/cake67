import Image from "next/image";
import Link from "next/link";
import type { MenuProduct } from "@/lib/catalog";
import { formatBRL } from "@/lib/money";
import { AddToCart } from "./add-to-cart";
import { PiecePicker } from "./piece-picker";

export function ProductCard({ product, storeSlug }: { product: MenuProduct; storeSlug: string }) {
  return (
    <article className="grid grid-cols-[88px_1fr] items-center gap-4 bg-olive p-5 sm:grid-cols-[110px_1fr] sm:p-6">
      {/* Sold out dims only the photo; the text stays readable (contrast). */}
      <Link
        href={`/produto/${product.slug}`}
        className={`grid size-[88px] place-items-center sm:size-[110px] ${product.available ? "" : "opacity-50"}`}
      >
        {/* Square and object-contain: max-h-full did not bind here, so tall photos (drinks) overflowed the card. */}
        <Image
          src={product.imageUrl}
          alt={product.imageAlt}
          width={110}
          height={110}
          unoptimized={product.imageUrl.endsWith(".svg")}
          className="aspect-square w-full object-contain drop-shadow-[0_8px_10px_rgba(0,0,0,0.25)]"
        />
      </Link>
      <div>
        <h3 className="text-lg tracking-wide text-linen">
          <Link href={`/produto/${product.slug}`}>{product.name}</Link>
        </h3>
        {product.description && (
          <p className="mt-1 text-xs leading-snug text-linen/85">{product.description}</p>
        )}
        {product.pieces ? (
          // Weighed whole cake (stage 10): price per kg, pick a cake by weight.
          <div className="mt-2.5 space-y-2.5">
            <span className="font-medium tabular-nums text-peach">{formatBRL(product.priceCents)} o kg</span>
            <PiecePicker
              productId={product.id}
              name={product.name}
              imageUrl={product.imageUrl}
              pieces={product.pieces}
              storeSlug={storeSlug}
            />
          </div>
        ) : (
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="font-medium tabular-nums text-peach">
              {formatBRL(product.priceCents)}
            </span>
            {product.available ? (
              <AddToCart
                productId={product.id}
                name={product.name}
                imageUrl={product.imageUrl}
                availableQty={product.availableQty}
                storeSlug={storeSlug}
              />
            ) : (
              <span className="rounded-full border border-peach/60 px-3 py-1 text-[0.68rem] font-semibold tracking-[0.12em] text-peach uppercase">
                Esgotado
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
