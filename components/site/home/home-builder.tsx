"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  formatOptions,
  GRAMS_PER_PERSON,
  keepWeight,
  MAX_GUESTS,
  minimumChargeNote,
  peopleText,
  sizeFor,
  sizeName,
  suggestCake,
  weightChoices,
  type CakeOption,
} from "@/lib/cake";
import { cakeDays, cakeWhatsappMessage } from "@/lib/cake-order";
import { formatWeekdayDate } from "@/lib/datetime";
import { formatBRL } from "@/lib/money";
import { flyToCart, PICK_CAKE_EVENT, prefersReducedMotion, scrollToId, showToast } from "@/lib/site-events";
import type { ShowcaseCake } from "@/lib/storefront";
import type { StoreHours } from "@/lib/validators/store";
import { whatsappLink } from "@/lib/whatsapp";
import { CakeSizePicker } from "../cake-size-art";
import { useCart } from "../use-cart";

// whatsapp: the made-to-order number, for cakes still without a price (spec 08, D3).
export type BuilderStore = { id: string; slug: string; name: string; address: string; whatsapp: string; hours: StoreHours };

const DELIVERY = "entrega";
// Up to this many cakes the flavors are chips (prototype); more than that, a list.
const CHIP_LIMIT = 6;

function flavorName(cake: ShowcaseCake) {
  return cake.name.replace(/^Bolo /, "");
}

function kgPrice(cake: ShowcaseCake) {
  return cake.priceCents === null ? "preço em breve" : `${formatBRL(cake.priceCents)}/kg`;
}

function kgLabel(weight: number) {
  return `${String(weight).replace(".", ",")} kg`;
}

function shortStore(store: BuilderStore) {
  return `${store.name} · ${store.address.split(",")[0]}`;
}

// The total counts up to the new value, like the prototype.
function useTween(target: number) {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    if (prefersReducedMotion()) {
      current.current = target;
      setShown(target);
      return;
    }
    const from = current.current;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 400);
      const value = from + (target - from) * (1 - Math.pow(1 - k, 3));
      current.current = value;
      setShown(value);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return Math.round(shown);
}

type Props = { cakes: ShowcaseCake[]; stores: BuilderStore[]; ownDeliveryStoreId: string | null; now: string; hasBulk: boolean };

export function HomeBuilder({ cakes, stores, ownDeliveryStoreId, now: renderedAt, hasBulk }: Props) {
  const { add, setPreferred } = useCart();
  const [cakeId, setCakeId] = useState(cakes[0].id);
  const cake = cakes.find((c) => c.id === cakeId) ?? cakes[0];
  const [guests, setGuests] = useState(24);
  const [format, setFormat] = useState(cake.formats[0] ?? "");
  const [weight, setWeight] = useState(weightChoices(format, cake.weightsKg)[0]);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const cakeStores = stores.filter((s) => cake.storeIds.length === 0 || cake.storeIds.includes(s.id));
  const [chosenPlace, setPlace] = useState(stores[0]?.slug ?? DELIVERY);
  // A store that does not sell the newly picked cake falls back to the first one that does.
  const place =
    chosenPlace === DELIVERY || cakeStores.some((s) => s.slug === chosenPlace) ? chosenPlace : (cakeStores[0]?.slug ?? DELIVERY);
  // Server time on the first render (same HTML), the browser clock after.
  const [now, setNow] = useState(renderedAt);
  useEffect(() => setNow(new Date().toISOString()), []);
  const [date, setDate] = useState("");
  const addButton = useRef<HTMLButtonElement>(null);
  const byName = [...cakes].sort((a, b) => flavorName(a).localeCompare(flavorName(b), "pt-BR"));

  const suggestion = suggestCake(guests, cake.weightsKg, cake.formats);
  const suggested = suggestion?.fits ? suggestion.options : [];
  const size = sizeFor(format, weight);
  const addons = cake.addons.filter((a) => addonIds.includes(a.id));
  const price =
    cake.priceCents === null ? null : Math.round(cake.priceCents * weight) + addons.reduce((sum, a) => sum + a.priceCents, 0);
  const shownPrice = useTween(price ?? 0);
  const store = cakeStores.find((s) => s.slug === place);
  // Delivery leaves from the store with the car (stage 14); days follow its hours.
  const scheduleStore = store ?? stores.find((s) => s.id === ownDeliveryStoreId) ?? stores[0];
  const days = scheduleStore ? cakeDays(scheduleStore.hours, now, cake.leadTimeHours) : [];
  const pickupDate = days.includes(date) ? date : (days[0] ?? "");

  function chooseCake(id: string) {
    const next = cakes.find((c) => c.id === id);
    if (!next) return;
    setCakeId(id);
    const nextFormat = next.formats.includes(format) ? format : (next.formats[0] ?? "");
    setFormat(nextFormat);
    setWeight(keepWeight(nextFormat, next.weightsKg, weight));
    setAddonIds((ids) => ids.filter((addonId) => next.addons.some((a) => a.id === addonId)));
  }

  // "Montar este" in the showcase selects the cake here.
  useEffect(() => {
    const onPick = (event: Event) => chooseCake((event as CustomEvent<string>).detail);
    window.addEventListener(PICK_CAKE_EVENT, onPick);
    return () => window.removeEventListener(PICK_CAKE_EVENT, onPick);
  });

  function chooseFormat(next: string) {
    setFormat(next);
    setWeight(keepWeight(next, cake.weightsKg, weight));
  }

  function applySuggestion(option: CakeOption) {
    setFormat(cake.formats.find((f) => sizeFor(f, option.weightKg) === option.size) ?? option.size.format);
    setWeight(option.weightKg);
    scrollToId("ck-cfg", "center");
    showToast("Peso e formato preenchidos");
  }

  function addToCart() {
    const label = [kgLabel(weight), format, ...addons.map((a) => a.name)].join(" · ");
    const added = add(
      {
        productId: cake.id,
        type: "bolo_kg",
        name: cake.name,
        imageUrl: cake.imageUrl,
        qty: 1,
        label,
        options: { weight_kg: String(weight), format, addon_ids: addonIds.length ? addonIds : undefined },
      },
      store?.slug,
    );
    if (!added) return;
    setPreferred({ fulfillment: place === DELIVERY ? "entrega" : "retirada", day: pickupDate });
    flyToCart(addButton.current, cake.imageUrl);
    showToast(`${cake.name} entrou no pedido`);
  }

  const whatsappStore = store ?? stores[0];
  const whatsappHref = whatsappStore
    ? whatsappLink(
        whatsappStore.whatsapp,
        cakeWhatsappMessage({
          name: cake.name,
          weightKg: weight,
          format,
          addons: addons.map((a) => a.name),
          fulfillment: store ? `Retirada na ${store.name} · ${store.address}` : "Entrega em casa (taxa a combinar)",
          date: pickupDate,
        }),
      )
    : null;

  return (
    <section className="ck-sec ck-build" id="encomendas">
      <div className="ck-wrap">
        <p className="ck-eyebrow">Encomendas</p>
        <h2 className="ck-h">Quantos convidados? A gente faz a conta.</h2>
        <p className="ck-intro-t">
          Diga o tamanho da festa e veja o peso e o formato ideais. Depois escolha o sabor e os adicionais, com o preço
          atualizando na hora.
        </p>
        <div className="ck-grid2">
          <div className="ck-card ck-rv" id="ck-calc" aria-labelledby="ck-calc-t">
            <p className="ck-eyebrow">Passo 1</p>
            <h3 className="ck-h" id="ck-calc-t">
              Calculadora de convidados
            </h3>
            <label className="ck-label" htmlFor="ck-guests">
              Número de convidados
            </label>
            <div className="ck-guests">
              <input id="ck-guests" type="range" min={6} max={MAX_GUESTS} step={1} value={guests} onChange={(e) => setGuests(Number(e.target.value))} />
              <output htmlFor="ck-guests">{guests}</output>
            </div>
            <div className="ck-result">
              <div>
                <b>{suggested.length ? `${suggested.map((o) => kgLabel(o.weightKg).replace(" kg", "")).join("/")} kg` : "—"}</b>
                <span>peso</span>
              </div>
              <div>
                <b>{suggested.length ? suggested.map((o) => o.size.format).join("/") : "—"}</b>
                <span>formato</span>
              </div>
              <div>
                <b>{suggestion?.fits ? `${suggestion.people.min} a ${suggestion.people.max}` : "—"}</b>
                <span>pessoas</span>
              </div>
            </div>
            {suggested.length > 0 && (
              <CakeSizePicker
                label="Tamanhos"
                options={formatOptions(suggested[0].size.format, cake.weightsKg)}
                active={suggested[0].size}
                onPick={applySuggestion}
              />
            )}
            {suggestion?.fits ? (
              suggested.map((o) => (
                <p key={sizeName(o.size)} className="ck-small">
                  <strong>
                    {sizeName(o.size)} ({o.size.measure}), {peopleText(o.size)}.
                  </strong>{" "}
                  {minimumChargeNote(o.size, o.weightKg)}
                </p>
              ))
            ) : suggestion ? (
              <p className="ck-small">
                Este sabor serve até {suggestion.maxPeople} pessoas no maior tamanho. Para mais gente, fale com a loja.
              </p>
            ) : (
              <p className="ck-small">Este sabor não tem tamanho do cardápio para essa quantidade. Fale com a loja.</p>
            )}
            <p className="ck-small">
              Contamos de {GRAMS_PER_PERSON.min} a {GRAMS_PER_PERSON.max} g de bolo por pessoa. Para mais de {MAX_GUESTS} pessoas,
              fale com a loja.
            </p>
            {suggested.map((o) => (
              <button key={sizeName(o.size)} type="button" className="ck-btn ck-btn-olive" style={{ marginTop: 20, marginRight: 8 }} onClick={() => applySuggestion(o)}>
                {suggested.length > 1 ? `Usar ${o.size.format}` : "Usar esta sugestão"}
              </button>
            ))}
          </div>

          <div className="ck-card ck-rv" id="ck-cfg" aria-labelledby="ck-cfg-t">
            <p className="ck-eyebrow">Passo 2</p>
            <h3 className="ck-h" id="ck-cfg-t">
              Monte seu bolo
            </h3>
            {cakes.length <= CHIP_LIMIT ? (
              <>
                <span className="ck-label">Sabor</span>
                <div className="ck-chips" role="group" aria-label="Sabor">
                  {cakes.map((c) => (
                    <button key={c.id} type="button" className="ck-chip" aria-pressed={c.id === cake.id} onClick={() => chooseCake(c.id)}>
                      {flavorName(c)}
                      <small>{kgPrice(c)}</small>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <label className="ck-label" htmlFor="ck-flavor">
                  Sabor <span className="ck-label-n">· {cakes.length} opções</span>
                </label>
                <select id="ck-flavor" className="ck-field" value={cake.id} onChange={(e) => chooseCake(e.target.value)}>
                  {byName.map((c) => (
                    <option key={c.id} value={c.id}>
                      {flavorName(c)} · {kgPrice(c)}
                    </option>
                  ))}
                </select>
                <div className="ck-flavor">
                  <Image src={cake.imageUrl} alt="" width={72} height={108} sizes="72px" />
                  <div>
                    <b>{flavorName(cake)}</b>
                    <span className="ck-flavor-p">{kgPrice(cake)}</span>
                    {cake.description && <p>{cake.description}</p>}
                  </div>
                </div>
              </>
            )}
            <div className="ck-row2">
              <div>
                <label className="ck-label" htmlFor="ck-kg">
                  Peso
                </label>
                <select id="ck-kg" className="ck-field" value={String(weight)} onChange={(e) => setWeight(Number(e.target.value))}>
                  {weightChoices(format, cake.weightsKg).map((w) => {
                    const choice = sizeFor(format, w);
                    return (
                      <option key={w} value={String(w)}>
                        {choice?.size ? `${choice.size} · ${kgLabel(w)}` : kgLabel(w)}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="ck-label" htmlFor="ck-fmt">
                  Formato
                </label>
                <select id="ck-fmt" className="ck-field" value={format} onChange={(e) => chooseFormat(e.target.value)}>
                  {cake.formats.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </div>
            </div>
            <p className="ck-small">
              {size
                ? `${sizeName(size)} (${size.measure}), ${peopleText(size)}. ${minimumChargeNote(size, weight)}`
                : "O valor final depende da pesagem; se passar do peso escolhido, a diferença é cobrada na retirada."}
            </p>
            {cake.addons.length > 0 && (
              <>
                <span className="ck-label">Adicionais</span>
                <div className="ck-chips" role="group" aria-label="Adicionais">
                  {cake.addons.map((addon) => (
                    <button
                      key={addon.id}
                      type="button"
                      className="ck-chip"
                      aria-pressed={addonIds.includes(addon.id)}
                      onClick={() =>
                        setAddonIds((ids) => (ids.includes(addon.id) ? ids.filter((x) => x !== addon.id) : [...ids, addon.id]))
                      }
                    >
                      {addon.name}
                      <small>+{formatBRL(addon.priceCents)}</small>
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="ck-row2">
              <div>
                <label className="ck-label" htmlFor="ck-store">
                  Retirada
                </label>
                <select id="ck-store" className="ck-field" value={place} onChange={(e) => setPlace(e.target.value)}>
                  {cakeStores.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {shortStore(s)}
                    </option>
                  ))}
                  <option value={DELIVERY}>Entrega em casa</option>
                </select>
              </div>
              <div>
                <label className="ck-label" htmlFor="ck-date">
                  Data
                </label>
                <select id="ck-date" className="ck-field" value={pickupDate} onChange={(e) => setDate(e.target.value)}>
                  {days.map((day) => (
                    <option key={day} value={day}>
                      {formatWeekdayDate(day)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="ck-small">
              Encomendas com pelo menos {cake.leadTimeHours} h de antecedência. O horário você escolhe ao finalizar o pedido.
            </p>
            <div className="ck-total">
              <div>
                <div className="ck-l">Total estimado</div>
                {price === null ? (
                  <div className="ck-v ck-soon">Preço em breve</div>
                ) : (
                  <div className="ck-v">{formatBRL(shownPrice)}</div>
                )}
              </div>
              {price === null ? (
                whatsappHref && (
                  <a className="ck-btn ck-btn-olive" href={whatsappHref} target="_blank" rel="noopener noreferrer">
                    Pedir pelo WhatsApp
                  </a>
                )
              ) : (
                <button ref={addButton} type="button" className="ck-btn ck-btn-olive" onClick={addToCart}>
                  Adicionar ao pedido
                </button>
              )}
            </div>
          </div>
        </div>
        {hasBulk && (
          <p className="ck-more">
            Também fazemos salgados e doces por cento e kits festa. <Link href="/encomendas">Ver encomendas</Link>
          </p>
        )}
      </div>
    </section>
  );
}
