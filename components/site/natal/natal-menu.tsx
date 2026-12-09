"use client";

import Image from "next/image";
import { useState } from "react";
import { lineKey, MAX_VITRINE_QTY, rememberedStore } from "@/lib/cart/cart";
import type { MenuCategory, MenuProduct } from "@/lib/catalog";
import { formatBRL } from "@/lib/money";
import { splitAverageWeight } from "@/lib/natal";
import { flyToCart, showToast } from "@/lib/site-events";
import { useCart } from "../use-cart";
import { BowDivider } from "./ornaments";

export type NatalStoreMenu = {
  store: { slug: string; name: string; address: string };
  categories: MenuCategory[];
};

function NatalCard({ product, storeSlug, priority }: { product: MenuProduct; storeSlug: string; priority: boolean }) {
  const { cart, add } = useCart();
  const { text, weight } = splitAverageWeight(product.description);
  const inCart = cart.storeSlug === storeSlug ? (cart.lines.find((l) => l.key === product.id)?.qty ?? 0) : 0;
  const limit = Math.min(product.availableQty, MAX_VITRINE_QTY);
  const out = !product.available || product.availableQty <= 0;
  const full = inCart >= limit;
  // Stage 20 (AD-036): the preorder line of this store (its own cart line).
  const preorderKey = lineKey(product.id, { preorder: true });
  const madeSlug = cart.madeStoreSlug ?? cart.storeSlug;
  const ordered = madeSlug === storeSlug ? (cart.lines.find((l) => l.key === preorderKey)?.qty ?? 0) : 0;
  const orderedFull = ordered >= MAX_VITRINE_QTY;

  function onAdd(event: React.MouseEvent<HTMLButtonElement>, preorder: boolean) {
    const added = add(
      {
        productId: product.id,
        type: "vitrine",
        name: product.name,
        imageUrl: product.imageUrl,
        qty: 1,
        channel: "natal",
        ...(preorder ? { options: { preorder: true as const }, label: "Encomenda para outra data" } : {}),
      },
      storeSlug,
    );
    if (!added) return;
    flyToCart(event.currentTarget.closest(".nt-card")?.querySelector("img") ?? null, product.imageUrl);
    showToast(preorder ? `${product.name} entrou na encomenda` : `${product.name} entrou no pedido`);
  }

  const preorderButton = product.preorder ? (
    <button
      type="button"
      className={out ? "nt-add" : "nt-add nt-add-line"}
      disabled={orderedFull}
      onClick={(event) => onAdd(event, true)}
    >
      {ordered > 0 ? (orderedFull ? `${ordered} na encomenda` : `Encomendar mais (${ordered})`) : "Encomendar para outra data"}
    </button>
  ) : null;

  return (
    <article className={`nt-card${out ? " nt-out" : ""}`}>
      <a className="nt-photo" href={`/produto/${product.slug}`} tabIndex={-1} aria-hidden="true">
        <Image
          src={product.imageUrl}
          alt={product.imageAlt}
          fill
          sizes="(max-width: 760px) 92vw, (max-width: 1100px) 44vw, 300px"
          priority={priority}
          unoptimized={product.imageUrl.endsWith(".svg")}
        />
        {out && <span className="nt-sold">{product.preorder ? "Esgotado hoje" : "Esgotado"}</span>}
      </a>
      <div className="nt-body">
        <h3 className="nt-name">
          <a href={`/produto/${product.slug}`}>{product.name}</a>
        </h3>
        {text && <p className="nt-desc">{text}</p>}
        <div className="nt-foot">
          {weight && (
            <span className="nt-weight">
              Peso médio <b>{weight}</b>
            </span>
          )}
          <span className="nt-price">{formatBRL(product.priceCents)}</span>
        </div>
        <div className="nt-actions">
          {out ? (
            !preorderButton && (
              <button type="button" className="nt-add" disabled aria-disabled="true">
                Esgotado
              </button>
            )
          ) : (
            <button type="button" className="nt-add" disabled={full} onClick={(event) => onAdd(event, false)}>
              {inCart > 0 ? (full ? `${inCart} no pedido` : `Adicionar mais (${inCart})`) : "Adicionar ao pedido"}
            </button>
          )}
          {preorderButton}
        </div>
      </div>
    </article>
  );
}

// The chocotones of each store that ships them. Today only the Jeribá store
// does; with more stores the customer picks one first (the cart holds a
// single store).
export function NatalMenu({ menus }: { menus: NatalStoreMenu[] }) {
  const { cart } = useCart();
  const slugs = menus.map((menu) => menu.store.slug);
  const [picked, setPicked] = useState<string | null>(null);
  const storeSlug = picked ?? rememberedStore(cart, slugs) ?? slugs[0];
  const menu = menus.find((m) => m.store.slug === storeSlug) ?? menus[0];
  if (!menu) return null;

  return (
    <>
      {menus.length > 1 && (
        <div className="nt-stores" role="radiogroup" aria-label="Loja que envia o seu pedido">
          {menus.map((m) => (
            <button
              key={m.store.slug}
              type="button"
              role="radio"
              aria-checked={m.store.slug === menu.store.slug}
              className="nt-store"
              onClick={() => setPicked(m.store.slug)}
            >
              {m.store.name}
            </button>
          ))}
        </div>
      )}
      {menu.categories.map((category, index) => (
        <div key={category.id} className="nt-category">
          <div className="nt-title">
            <h2>{category.name}</h2>
            <BowDivider className="nt-bow" />
          </div>
          <div className="nt-grid">
            {category.products.map((product, i) => (
              <NatalCard key={product.id} product={product} storeSlug={menu.store.slug} priority={index === 0 && i < 2} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
