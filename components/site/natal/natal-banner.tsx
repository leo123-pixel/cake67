import Image from "next/image";
import Link from "next/link";
import { natalScript } from "./fonts";
import { BowDivider, Ribbon } from "./ornaments";

// Stage 18 (AD-033): home highlight of the season, right after the hero.
// Shown only while a seasonal product is on sale.
export function NatalBanner({ photos }: { photos: { url: string; alt: string }[] }) {
  return (
    <section className={`nt-banner ${natalScript.variable}`} aria-labelledby="nt-banner-title">
      <div className="nt-lights" aria-hidden="true" />
      <Ribbon className="nt-ribbon" />
      <div className="ck-wrap nt-banner-in">
        <div className="nt-banner-text">
          <p className="nt-kicker">Cake 67 · Natal 2026</p>
          <h2 id="nt-banner-title">
            <span className="nt-script">Natal</span>
            <span className="nt-sub">Chocotones artesanais</span>
          </h2>
          <BowDivider className="nt-bow nt-bow-gold" />
          <p>Recheio generoso, cobertura de chocolate ao leite e entrega em casa ou retirada na loja.</p>
          <Link className="nt-cta" href="/natal">
            Ver os chocotones
          </Link>
        </div>
        {photos.length > 0 && (
          <Link className="nt-banner-photos" href="/natal" tabIndex={-1} aria-hidden="true">
            {photos.slice(0, 3).map((photo, i) => (
              <span key={photo.url} className={`nt-bp nt-bp${i + 1}`}>
                <Image src={photo.url} alt="" fill sizes="(max-width: 860px) 40vw, 260px" />
              </span>
            ))}
          </Link>
        )}
      </div>
    </section>
  );
}

// The catalog cover, kept for the /natal hero.
export function NatalCover() {
  return (
    <div className="nt-cover">
      <Image
        src="/natal/capa.webp"
        alt="Capa do catálogo de Natal 2026 da Cake 67"
        fill
        priority
        sizes="(max-width: 900px) 80vw, 440px"
      />
    </div>
  );
}
