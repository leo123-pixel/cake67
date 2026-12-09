import { HomeHighlights } from "@/components/site/home-highlights";
import { Assistant } from "@/components/site/home/assistant";
import { CakesShowcase } from "@/components/site/home/cakes-showcase";
import { Hero, Intro, Marquee } from "@/components/site/home/hero";
import { HomeBuilder } from "@/components/site/home/home-builder";
import { HomeVitrine } from "@/components/site/home/home-vitrine";
import { Cakelovers, StoresSection } from "@/components/site/home/stores-section";
import { JsonLd } from "@/components/site/json-ld";
import { NatalBanner } from "@/components/site/natal/natal-banner";
import type { AssistantData } from "@/lib/assistant";
import {
  listDeliveryMenu,
  listHomeHighlights,
  listSeasonalMenus,
  listStores,
  listVitrineMenu,
  withoutWeighed,
} from "@/lib/catalog";
import { siteUrl } from "@/lib/env";
import { describeHours } from "@/lib/store-hours";
import { getOwnDelivery } from "@/lib/delivery/own";
import { listCakeShowcase, listMadeToOrder } from "@/lib/storefront";
import { parseStoredHours } from "@/lib/validators/store";
import { bakeryJsonLd } from "@/lib/structured-data";

// The approved prototype home (prototipo/index.html) on real data (AD-012).
export default async function HomePage() {
  const [stores, highlights, showcase, madeToOrder, ownDelivery] = await Promise.all([
    listStores(),
    listHomeHighlights(),
    listCakeShowcase(),
    listMadeToOrder(),
    getOwnDelivery(),
  ]);
  // Weighed whole cakes (stage 10) stay on /cardapio only; the home vitrine
  // and the assistant sell by unit.
  const menus = Object.fromEntries(
    await Promise.all(
      stores.map(async (store) => [store.slug, withoutWeighed(await listVitrineMenu(store.id))] as const),
    ),
  );
  // Stage 13 (AD-022): the delivery menu, sold only for delivery.
  const deliveryMenus = Object.fromEntries(
    await Promise.all(stores.map(async (store) => [store.slug, await listDeliveryMenu(store.id)] as const)),
  );

  // Stage 18 (AD-033): the season banner, while seasonal products are on sale.
  const seasonal = await listSeasonalMenus(stores);
  const natalPhotos = seasonal
    .flatMap((menu) => menu.categories.flatMap((category) => category.products))
    .filter((product, i, all) => all.findIndex((p) => p.id === product.id) === i)
    .map((product) => ({ url: product.imageUrl, alt: product.imageAlt }));

  const cakes = showcase.filter((cake) => cake.weightsKg.length > 0 && cake.formats.length > 0);
  // Loja 3 (Jeribá) does not take made-to-order orders.
  const cakeStores = stores.filter((store) => store.accepts_made_to_order);
  // The cake of the month shows up as a tag on the cakes; other highlights keep their cards.
  const otherHighlights = highlights.filter((h) => !(h.slot === "bolo_do_mes" && h.productId));
  // Public contact is the SAC (spec 08, D2).
  const supportWhatsapp = stores[0]?.whatsapp_support ?? null;

  const assistantData: AssistantData = {
    stores: stores.map((store) => ({ name: store.name, address: store.address, hours: describeHours(store.hours) })),
    vitrine: stores.map((store) => ({
      storeName: store.name,
      items: (menus[store.slug] ?? []).flatMap((category) =>
        category.products.map((product) => ({
          name: product.name,
          category: category.name,
          priceCents: product.priceCents,
          available: product.available && product.availableQty > 0,
        })),
      ),
    })),
    cakes: cakes.map((cake) => ({
      name: cake.name,
      priceCents: cake.priceCents,
      leadTimeHours: cake.leadTimeHours,
      weightsKg: cake.weightsKg,
      formats: cake.formats,
    })),
  };

  return (
    <>
      {stores.map((store) => (
        <JsonLd key={store.id} data={bakeryJsonLd(store, siteUrl())} />
      ))}
      <Intro />
      <Hero stores={stores} cakesHref={cakes.length > 0 ? "#encomendas" : "/encomendas"} />
      {seasonal.length > 0 && <NatalBanner photos={natalPhotos} />}
      <Marquee />
      <HomeHighlights highlights={otherHighlights} />
      <CakesShowcase cakes={cakes} />
      {cakes.length > 0 && cakeStores.length > 0 && (
        <HomeBuilder
          cakes={cakes}
          stores={cakeStores.map(({ id, slug, name, address, whatsapp_made_to_order, hours }) => ({
            id,
            slug,
            name,
            address,
            whatsapp: whatsapp_made_to_order,
            hours: parseStoredHours(hours),
          }))}
          ownDeliveryStoreId={ownDelivery?.storeId ?? null}
          now={new Date().toISOString()}
          hasBulk={madeToOrder.some((product) => product.type !== "bolo_kg")}
        />
      )}
      <HomeVitrine stores={stores.map(({ slug, address }) => ({ slug, address }))} menus={menus} />
      <HomeVitrine
        variant="delivery"
        stores={stores.map(({ slug, address }) => ({ slug, address }))}
        menus={deliveryMenus}
      />
      <StoresSection stores={stores} />
      <Cakelovers />
      <Assistant data={assistantData} whatsapp={supportWhatsapp} />
    </>
  );
}
