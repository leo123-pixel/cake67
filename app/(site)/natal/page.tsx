import type { Metadata } from "next";
import { natalScript } from "@/components/site/natal/fonts";
import { NatalCover } from "@/components/site/natal/natal-banner";
import { NatalMenu } from "@/components/site/natal/natal-menu";
import { BowDivider, BulkSeal, PineSprig, Ribbon } from "@/components/site/natal/ornaments";
import { listSeasonalMenus, listStores } from "@/lib/catalog";
import { NATAL_BULK_UNITS, natalBulkWhatsapp } from "@/lib/natal";

export const metadata: Metadata = {
  title: "Natal 2026",
  description:
    "Chocotones artesanais de Natal da Cake 67: Nutella, Kinder Bueno, Brigadeiro e Banhado. Receba em casa em Campo Grande ou retire na loja.",
  alternates: { canonical: "/natal" },
};

function list(names: string[]) {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ou ${names.at(-1)}`;
}

// Stage 18 (AD-033): the season page. Seasonal products are ready-made, with
// stock per store, and leave by delivery or pickup (chosen at checkout).
export default async function NatalPage() {
  const stores = await listStores();
  const menus = await listSeasonalMenus(stores);
  const shipping = menus.map((menu) => menu.store);
  const support = stores[0]?.whatsapp_support ?? null;
  const pickup = list(shipping.map((store) => store.name));
  // Stage 20 (AD-036): some product may be ordered for a date.
  const preorders = menus.some((menu) => menu.categories.some((c) => c.products.some((p) => p.preorder)));

  return (
    <div className={`nt ${natalScript.variable}`}>
      <section className="nt-hero">
        <div className="nt-lights" aria-hidden="true" />
        <Ribbon className="nt-ribbon" />
        <div className="ck-wrap nt-hero-in">
          <div className="nt-hero-text">
            <p className="nt-kicker">Cake 67 · Natal 2026</p>
            <h1>
              <span className="nt-script">Natal</span>
              <span className="nt-sub">Chocotones artesanais</span>
            </h1>
            <BowDivider className="nt-bow nt-bow-gold" />
            <p className="nt-lead">
              Massa artesanal com gotas de chocolate, recheios generosos e cobertura de chocolate ao leite. Para a ceia,
              para presentear e para dividir com quem você ama.
            </p>
            {menus.length > 0 && (
              <div className="nt-ctas">
                <a className="nt-cta" href="#chocotones">
                  Ver os chocotones
                </a>
                {support && (
                  <a className="nt-cta nt-cta-line" href={natalBulkWhatsapp(support)} target="_blank" rel="noopener noreferrer">
                    Pedidos acima de {NATAL_BULK_UNITS} unidades
                  </a>
                )}
              </div>
            )}
          </div>
          <div className="nt-hero-art">
            <NatalCover />
            <BulkSeal units={NATAL_BULK_UNITS} className="nt-hero-seal" />
          </div>
        </div>
      </section>

      <section className="nt-menu" id="chocotones">
        <div className="ck-wrap">
          <div className="nt-frame">
            <PineSprig className="nt-sprig" />
            {menus.length > 0 ? (
              <NatalMenu
                menus={menus.map(({ store, categories }) => ({
                  store: { slug: store.slug, name: store.name, address: store.address },
                  categories,
                }))}
              />
            ) : (
              <div className="nt-empty">
                <div className="nt-title">
                  <h2>Em breve</h2>
                  <BowDivider className="nt-bow" />
                </div>
                <p>Os produtos de Natal ainda não estão disponíveis. Volte em breve para fazer o seu pedido.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {menus.length > 0 && (
        <section className="nt-info" aria-label="Como receber">
          <div className="ck-wrap nt-info-grid">
            <div>
              <h3>Receba em casa</h3>
              <p>Entrega em Campo Grande. A taxa é calculada no checkout, pelo endereço.</p>
            </div>
            <div>
              <h3>Ou retire na loja</h3>
              <p>
                Pedidos enviados pela {pickup}
                {shipping.length === 1 ? ` (${shipping[0].address})` : ""}.
              </p>
            </div>
            <div>
              <h3>{preorders ? "Pronta entrega ou encomenda" : "Pronta entrega"}</h3>
              <p>
                {preorders
                  ? "Compre para hoje enquanto durar o estoque, ou encomende para a data que quiser. Você escolhe entrega ou retirada ao fechar o pedido."
                  : "Enquanto durar o estoque. Você escolhe entrega ou retirada ao fechar o pedido."}
              </p>
            </div>
            <div>
              <h3>Mais de {NATAL_BULK_UNITS} unidades?</h3>
              <p>
                Temos condições especiais para empresas e presentes.{" "}
                {support && (
                  <a href={natalBulkWhatsapp(support)} target="_blank" rel="noopener noreferrer">
                    Fale com a gente no WhatsApp
                  </a>
                )}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
