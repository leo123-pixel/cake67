import Image from "next/image";
import type { Store } from "@/lib/catalog";
import { pickupPlaces } from "@/lib/store-address";
import { Parallax } from "./parallax";

// Brand fact given by the client for the prototype (AD-012 keeps it).
const BRAND_YEARS = "15 anos";
// The follower count changed every day, so the hero links the profile instead.
const INSTAGRAM_HANDLE = "cake67cg";

const FLOATS = [
  { className: "ck-f1", src: "/home/croissant-ninho.webp", depth: 18, width: 440, height: 439 },
  { className: "ck-f2", src: "/home/brigadeiro.webp", depth: -14, width: 440, height: 432 },
  { className: "ck-f3", src: "/home/coxinha-pistache.webp", depth: 22, width: 440, height: 414 },
];

export function Intro() {
  return (
    <div className="ck-intro" aria-hidden="true">
      <div className="ck-in">
        <span className="ck-mark" />
        <span className="ck-word" />
      </div>
    </div>
  );
}

export function Hero({ stores, cakesHref }: { stores: Store[]; cakesHref: string }) {
  return (
    <section className="ck-hero">
      <div className="ck-wrap">
        <div>
          <p className="ck-eyebrow" style={{ color: "var(--color-peach)" }}>
            Doceria · Campo Grande · MS
          </p>
          <h1 className="ck-h">
            Bolos, fatias e docinhos <em>feitos pra celebrar.</em>
          </h1>
          <p className="ck-lead">
            Encomende seu bolo com antecedência, peça o delivery para receber em casa ou passe na loja para levar o que
            está na vitrine.{stores.length > 0 && ` Retirada ${pickupPlaces(stores.map((store) => store.address))}.`}
          </p>
          <div className="ck-ctas">
            <a className="ck-btn ck-btn-peach" href={cakesHref}>
              Encomendar um bolo
            </a>
            <a className="ck-btn ck-btn-line" href="#delivery">
              Pedir delivery
            </a>
            <a className="ck-btn ck-btn-line" href="#vitrine">
              Ver a vitrine de hoje
            </a>
          </div>
          <div className="ck-meta">
            <span>
              <b>
                {stores.length} {stores.length === 1 ? "loja" : "lojas"}
              </b>{" "}
              em Campo Grande
            </span>
            <span>
              <b>{BRAND_YEARS}</b> de marca
            </span>
            <a href={`https://www.instagram.com/${INSTAGRAM_HANDLE}/`} target="_blank" rel="noopener noreferrer">
              <b>@{INSTAGRAM_HANDLE}</b> no Instagram
            </a>
          </div>
        </div>
        <div className="ck-stage" id="ck-stage">
          <div className="ck-arch">
            <Image
              src="/home/bolo-ninho-morango.webp"
              alt="Bolo retangular de Ninho com morangos e farofa caramelizada numa travessa branca"
              width={725}
              height={900}
              priority
              sizes="(max-width: 860px) 380px, 520px"
            />
          </div>
          <span className="ck-cap">Imagem ilustrativa</span>
          {FLOATS.map((float) => (
            <div key={float.src} className={`ck-float ${float.className}`} data-depth={float.depth}>
              <Image src={float.src} alt="" width={float.width} height={float.height} sizes="170px" />
            </div>
          ))}
          <div className="ck-seal" aria-hidden="true">
            <svg viewBox="0 0 120 120">
              <defs>
                <path id="ck-ring" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
              </defs>
              {/* next/font renames the family, so it comes from the CSS variable; textLength keeps the ring closed. */}
              <text style={{ fontFamily: "var(--font-montserrat), sans-serif" }} fontSize="9.4" fontWeight="600" letterSpacing="3.1" fill="#5F6340">
                <textPath href="#ck-ring" textLength={289} lengthAdjust="spacing">
                  FEITO À MÃO · CAMPO GRANDE · CAKE67 ·{" "}
                </textPath>
              </text>
            </svg>
            <span className="ck-mark" />
          </div>
          <Parallax />
        </div>
      </div>
    </section>
  );
}

const MARQUEE = ["Bolos sob encomenda", "Fatias da semana", "Croissants montados na hora", "Coxinha de morango", "Copo da Felicidade", "Cakelovers"];

export function Marquee() {
  const run = (copy: number) =>
    MARQUEE.flatMap((text) => [<span key={`${copy}-${text}`}>{text}</span>, <span key={`${copy}-${text}-m`} className="ck-mark" />]);
  return (
    <div className="ck-marquee" aria-hidden="true">
      <div className="ck-track">
        {run(1)}
        {run(2)}
      </div>
    </div>
  );
}
