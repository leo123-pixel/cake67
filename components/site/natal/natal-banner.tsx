import Image from "next/image";
import Link from "next/link";
import { natalScript } from "./fonts";

// Stage 18 (AD-033): home highlight of the season, a slim strip right after
// the hero (a second full banner competed with it). Shown only while a
// seasonal product is on sale.
export function NatalBanner({ photos }: { photos: { url: string; alt: string }[] }) {
  return (
    <section className={`nt-strip ${natalScript.variable}`} aria-labelledby="nt-strip-title">
      <div className="nt-lights" aria-hidden="true" />
      <Link className="ck-wrap nt-strip-in" href="/natal">
        {photos.length > 0 && (
          <span className="nt-strip-photos" aria-hidden="true">
            {photos.slice(0, 3).map((photo) => (
              <span key={photo.url} className="nt-sp">
                <Image src={photo.url} alt="" fill sizes="72px" />
              </span>
            ))}
          </span>
        )}
        <span className="nt-strip-text">
          <span className="nt-kicker">Natal 2026</span>
          <span id="nt-strip-title" className="nt-strip-title">
            <span className="nt-script">Chocotones</span> artesanais
          </span>
          <span className="nt-strip-note">Receba em casa ou retire na loja</span>
        </span>
        <span className="nt-cta">Ver os chocotones</span>
      </Link>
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
