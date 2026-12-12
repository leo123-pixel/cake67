"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { readMarketingConsent } from "@/lib/marketing-consent";
import { lookupCep, placeCheckout, type PlacedOrder, type Quote } from "@/app/(site)/actions";
import { madeToOrderStores, readyFulfillment, splitCart, toOrderItems, type CartLine } from "@/lib/cart/cart";
import { formatCouponValue, normalizeCouponCode, pixPrice } from "@/lib/coupons";
import { formatWeekdayDate } from "@/lib/datetime";
import { formatBRL } from "@/lib/money";
import { buildSlots } from "@/lib/schedule";
import type { CheckoutStore } from "@/lib/storefront";
import type { FieldErrors } from "@/lib/validators/common";
import { PART_TEXT, resolveStore } from "./cart-view";
import { useCart } from "./use-cart";
import { useCoupon, type CouponParts } from "./use-coupon";
import { useDeliveryFee, type DeliveryAddressFields, type DeliveryFeeState } from "./use-delivery-fee";
import { useQuote } from "./use-quote";

const EMPTY_ADDRESS: DeliveryAddressFields = {
  delivery_street: "",
  delivery_number: "",
  delivery_complement: "",
  delivery_district: "",
  delivery_reference: "",
};

// Stage 11: address in fields; city is always Campo Grande - MS. Stage 14:
// the CEP (ViaCEP) fills street and district.
const ADDRESS_FIELDS = [
  { name: "delivery_street", label: "Rua", autoComplete: "address-line1", maxLength: 120, required: true, wide: true },
  { name: "delivery_number", label: "Número", autoComplete: "off", maxLength: 20, required: true },
  { name: "delivery_complement", label: "Complemento", autoComplete: "address-line2", maxLength: 60, required: false },
  { name: "delivery_district", label: "Bairro", autoComplete: "address-level3", maxLength: 80, required: true, wide: true },
  { name: "delivery_reference", label: "Ponto de referência", autoComplete: "off", maxLength: 120, required: false, wide: true },
] as const;

const CEP_PROBLEMS = {
  invalid: "CEP inválido. Use 8 números.",
  not_found: "CEP não encontrado. Confira ou preencha o endereço.",
  outside: "Entregamos só em Campo Grande - MS.",
  failed: "Não conseguimos buscar o CEP agora. Preencha o endereço.",
} as const;

function FieldError({ errors, name }: { errors: FieldErrors; name: string }) {
  const message = errors[name]?.[0];
  return message ? (
    <p id={`${name}-error`} className="text-sm text-raspberry">
      {message}
    </p>
  ) : null;
}

// Opens the InfinitePay link of a just-created order; null = stay on the order
// page, which offers "Pagar agora" again and WhatsApp.
async function openPayment(code: string, token: string): Promise<string | null> {
  try {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, token, marketingConsent: readMarketingConsent() === "accepted" }),
    });
    const result = (await response.json()) as { ok: boolean; url?: string };
    return result.ok && result.url ? result.url : null;
  } catch {
    return null;
  }
}

function formatKm(km: number): string {
  return `${km.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}

function feeText(fee: DeliveryFeeState): string {
  if (fee.status === "ok") return fee.km !== undefined ? `${formatKm(fee.km)} · ${formatBRL(fee.feeCents)}` : formatBRL(fee.feeCents);
  if (fee.status === "loading") return "calculando…";
  if (fee.status === "idle") return "informe o endereço";
  return "a combinar no WhatsApp";
}

// What the customer saw; the server only compares it with its own quote.
function feeSeen(fee: DeliveryFeeState): string {
  return fee.status === "ok" ? String(fee.feeCents) : "a_combinar";
}

type PartSummaryProps = {
  title: string;
  lines: CartLine[];
  quote: Quote | null;
  store: CheckoutStore;
  delivery: boolean;
  fee: DeliveryFeeState;
  // Stage 21 (AD-037): coupon discount of this part, over the products only.
  discountCents: number;
  // Stage 22 (AD-038): discount of a Pix-only coupon, given only with Pix.
  // The Pix price of the part shows only when there are two parts (with one,
  // the summary already shows it under the total).
  pixDiscountCents: number;
  showPixPrice: boolean;
  couponCode: string | null;
};

function PartSummary({
  title,
  lines,
  quote,
  store,
  delivery,
  fee,
  discountCents,
  pixDiscountCents,
  showPixPrice,
  couponCode,
}: PartSummaryProps) {
  const feeCents = delivery && fee.status === "ok" ? fee.feeCents : 0;
  const partTotal = quote ? quote.subtotal_cents - discountCents + feeCents : null;
  const toAgree = delivery && fee.status === "a_combinar" && <span className="font-normal"> + entrega</span>;
  return (
    <div className="space-y-2">
      <p className="font-medium text-olive">{title}</p>
      <ul className="space-y-1 text-sm">
        {lines.map((line, index) => (
          <li key={line.key} className="flex justify-between gap-3">
            <span>
              {line.type === "cento" ? `${line.qty} un.` : `${line.qty}x`} {line.name}
              {line.label && <span className="text-cocoa-soft"> · {line.label}</span>}
            </span>
            <span className="shrink-0 tabular-nums">
              {quote?.lines[index] && !quote.lines[index].problem ? formatBRL(quote.lines[index].total_cents) : "—"}
            </span>
          </li>
        ))}
      </ul>
      {discountCents > 0 && (
        <p className="flex justify-between text-sm text-olive">
          <span>Cupom {couponCode}</span>
          <span className="tabular-nums">-{formatBRL(discountCents)}</span>
        </p>
      )}
      {pixDiscountCents > 0 && (
        <p className="flex justify-between text-sm text-olive">
          <span>Cupom {couponCode}, só no Pix</span>
          <span className="tabular-nums">-{formatBRL(pixDiscountCents)}</span>
        </p>
      )}
      {delivery && (
        <p className="flex justify-between text-sm">
          <span>Entrega</span>
          <span className="tabular-nums" aria-live="polite">
            {feeText(fee)}
          </span>
        </p>
      )}
      <p className="flex justify-between text-sm font-medium">
        <span>{store.name}</span>
        <span className="tabular-nums">
          {partTotal !== null ? formatBRL(partTotal) : "…"}
          {toAgree}
        </span>
      </p>
      {showPixPrice && pixDiscountCents > 0 && partTotal !== null && (
        <p className="flex justify-between text-sm font-medium text-olive">
          <span>No Pix</span>
          <span className="tabular-nums">
            {formatBRL(pixPrice(partTotal, pixDiscountCents))}
            {toAgree}
          </span>
        </p>
      )}
    </div>
  );
}

type Props = {
  stores: CheckoutStore[];
  // Stage 14: the store that delivers made-to-order cakes (settings).
  ownDeliveryStoreId: string | null;
};

// Not a <form action>: a failed submit must keep everything the customer typed.
export function CheckoutForm({ stores, ownDeliveryStoreId }: Props) {
  const router = useRouter();
  const { cart, clear } = useCart();
  const parts = splitCart(cart);
  const ready = parts.ready;
  const made = parts.made.length > 0 ? parts.made : null;
  // Stage 20 (AD-036): a Natal preorder leaves by Juma from its own store, or
  // is picked up there; cake orders keep the store car (stage 14).
  const madeNatal = parts.madeKind === "encomenda_natal";
  const madeText = PART_TEXT[parts.madeKind ?? "encomenda"];

  const readyStore = resolveStore(stores, cart.storeSlug);
  const [chosenMade, setMadeFulfillment] = useState<"retirada" | "entrega" | null>(null);
  const ownStore = stores.find((s) => s.id === ownDeliveryStoreId) ?? null;
  // Without a store for the own delivery, a cake order is pickup only.
  const madeFulfillment = madeNatal
    ? (chosenMade ?? "entrega")
    : ownStore
      ? (chosenMade ?? cart.preferred?.fulfillment ?? "retirada")
      : "retirada";
  // Loja 3 (Jeribá) does not take cake orders; it takes Natal preorders.
  const madeStores = madeNatal ? stores : madeToOrderStores(stores);
  const pickupMadeStore = resolveStore(madeStores, cart.madeStoreSlug ?? cart.storeSlug);
  const madeStore = madeFulfillment === "entrega" && ownStore && !madeNatal ? ownStore : pickupMadeStore;
  // Stage 18 (AD-033): the natal part leaves as the customer picks.
  const [readyChoice, setReadyChoice] = useState<"retirada" | "entrega">("entrega");
  const readyDelivery = ready?.kind === "delivery" || (ready?.kind === "natal" && readyChoice === "entrega");
  const readyLabel = ready?.kind === "natal" ? "Entrega" : "Delivery";
  const madeDelivery = made !== null && madeFulfillment === "entrega";

  const readyQuote = useQuote(ready ? (readyStore?.id ?? null) : null, ready?.lines ?? []);
  const madeQuote = useQuote(made ? (madeStore?.id ?? null) : null, made ?? []);

  const [chosenDay, setDay] = useState("");
  const day = chosenDay || cart.preferred?.day || "";
  const [slot, setSlot] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [needsCart, setNeedsCart] = useState(false);
  const [pending, startTransition] = useTransition();
  const [address, setAddress] = useState<DeliveryAddressFields>(EMPTY_ADDRESS);
  const [cep, setCep] = useState("");
  const [cepState, setCepState] = useState<{ status: "idle" | "loading" | "ok" } | { status: "error"; message: string }>({
    status: "idle",
  });
  const [readyFee, overrideReadyFee] = useDeliveryFee(readyStore?.id ?? null, readyDelivery, address, "juma");
  const [madeFee, overrideMadeFee] = useDeliveryFee(madeStore?.id ?? null, madeDelivery, address, madeNatal ? "juma" : "propria");

  // Stage 21 (AD-037): the coupon is checked by the database for the parts as
  // they leave (a product in the vitrine and in the Delivery follows how its
  // part leaves), and again when the orders are placed.
  const [couponCode, setCouponCode] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const couponParts: CouponParts = {
    ...(ready && readyStore
      ? { ready: { storeId: readyStore.id, items: toOrderItems(ready.lines), fulfillment: readyDelivery ? "entrega" : "retirada" } }
      : {}),
    ...(made && madeStore ? { made: { storeId: madeStore.id, items: toOrderItems(made), fulfillment: madeFulfillment } } : {}),
  };
  const coupon = useCoupon(couponCode, couponParts);
  // Stage 22 (AD-038): a Pix-only coupon leaves the total whole and shows the
  // Pix price next to it; InfinitePay takes the discount only on Pix.
  const pixOnly = coupon.status === "ok" && coupon.quote.pixOnly;
  const readyCoupon = coupon.status === "ok" ? (coupon.quote.discounts.ready ?? 0) : 0;
  const madeCoupon = coupon.status === "ok" ? (coupon.quote.discounts.made ?? 0) : 0;
  const readyDiscount = pixOnly ? 0 : readyCoupon;
  const madeDiscount = pixOnly ? 0 : madeCoupon;
  const readyPix = pixOnly ? readyCoupon : 0;
  const madePix = pixOnly ? madeCoupon : 0;

  if (cart.lines.length === 0) {
    return (
      <div className="space-y-4 rounded-3xl border border-cocoa/10 bg-white p-8">
        <p className="text-lg">Seu pedido está vazio.</p>
        <Link href="/cardapio" className="btn btn-primary">
          Ver a vitrine
        </Link>
      </div>
    );
  }
  if (!readyStore || !madeStore) return <p>Nenhuma loja disponível no momento.</p>;

  const quotes = [ready ? readyQuote.quote : null, made ? madeQuote.quote : null];
  const loading = (ready !== null && (readyQuote.loading || !readyQuote.quote)) || (made !== null && (madeQuote.loading || !madeQuote.quote));
  const problems = quotes.some((q) => q?.lines.some((l) => l.problem) || q?.store_available === false);
  const days =
    made && madeQuote.quote?.has_made_to_order && madeQuote.quote.earliest_schedule
      ? buildSlots(madeStore.hours, madeQuote.quote.earliest_schedule)
      : [];
  const selectedDay = days.find((d) => d.date === day) ?? days[0];
  // The cake builder picks a day without the store hours; say so when it has
  // no slot left with the lead time instead of moving it silently.
  const preferredDay = chosenDay ? null : (cart.preferred?.day ?? null);
  const lostDay = preferredDay && days.length > 0 && !days.some((d) => d.date === preferredDay) ? preferredDay : null;
  const reservationMinutes = (readyQuote.quote ?? madeQuote.quote)?.reservation_minutes ?? 120;
  const hours = reservationMinutes / 60;
  const reservation = Number.isInteger(hours) ? `${hours} h` : `${reservationMinutes} min`;
  const needsAddress = readyDelivery || madeDelivery;
  const feeLoading = (readyDelivery && readyFee.status === "loading") || (madeDelivery && madeFee.status === "loading");

  // Stage 12/14: each part pays on the site when its store has an account and
  // the delivery fee (if any) is calculated. Otherwise it goes to WhatsApp.
  const readyTotal = ready
    ? (readyQuote.quote?.subtotal_cents ?? 0) - readyDiscount + (readyDelivery && readyFee.status === "ok" ? readyFee.feeCents : 0)
    : 0;
  const madeTotal = made
    ? (madeQuote.quote?.subtotal_cents ?? 0) - madeDiscount + (madeDelivery && madeFee.status === "ok" ? madeFee.feeCents : 0)
    : 0;
  // A part under R$ 1,00 (a coupon over all the products, pickup) cannot be
  // paid online (the database refuses it); it goes to WhatsApp. Stage 22: the
  // same for its Pix price.
  const readyOnline =
    ready !== null &&
    readyStore.onlinePayment &&
    (!readyDelivery || readyFee.status === "ok") &&
    (!readyQuote.quote || pixPrice(readyTotal, readyPix) >= 100);
  const madeOnline =
    made !== null &&
    madeStore.onlinePayment &&
    (!madeDelivery || madeFee.status === "ok") &&
    (!madeQuote.quote || pixPrice(madeTotal, madePix) >= 100);
  const payOnline = readyOnline || madeOnline;
  const samePayment = ready !== null && made !== null && readyOnline && madeOnline && readyStore.id === madeStore.id;
  const total = readyTotal + madeTotal;
  const pixDiscount = readyPix + madePix;
  const couponPending = coupon.status === "loading";

  function applyCoupon() {
    const code = normalizeCouponCode(couponInput);
    if (!code) return;
    setCouponCode(code);
    setCouponInput("");
  }

  function removeCoupon() {
    setCouponInput(couponCode ?? "");
    setCouponCode(null);
  }

  async function findCep(value: string) {
    const digits = value.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setCepState({ status: "loading" });
    try {
      const result = await lookupCep(digits);
      if (!result.ok) {
        setCepState({ status: "error", message: CEP_PROBLEMS[result.reason] });
        return;
      }
      setCep(result.cep);
      setAddress((a) => ({
        ...a,
        delivery_street: result.street || a.delivery_street,
        delivery_district: result.district || a.delivery_district,
      }));
      setCepState({ status: "ok" });
    } catch {
      setCepState({ status: "error", message: CEP_PROBLEMS.failed });
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const online = payOnline && submitter?.value !== "whatsapp";
    setMessage(null);
    setErrors({});
    startTransition(async () => {
      try {
        const result = await placeCheckout(
          {
            ...(ready ? { ready: { storeId: readyStore!.id, items: toOrderItems(ready.lines) } } : {}),
            ...(made ? { made: { storeId: madeStore!.id, items: toOrderItems(made) } } : {}),
          },
          form,
        );
        if (result.ok) {
          clear();
          await finish(result.orders, online);
          return;
        }
        setMessage(result.message);
        setErrors(result.fieldErrors ?? {});
        if (result.fees?.ready) overrideReadyFee(result.fees.ready);
        if (result.fees?.made) overrideMadeFee(result.fees.made);
        // The coupon stopped applying (limit reached, expired…): drop it so
        // the total shown is the one that will be sent.
        if (result.coupon) {
          setCouponCode(null);
          setMessage(`${result.message} O pedido não foi enviado: confira o total e envie de novo.`);
        }
        setNeedsCart(Boolean(result.soldOut?.length || result.unavailable?.length));
      } catch {
        setMessage("Não foi possível enviar agora. Seu carrinho continua salvo.");
      }
    });
  }

  // Opens the payment of the first part that pays online; the order page
  // shows what is left (the other part, or WhatsApp).
  async function finish(orders: PlacedOrder[], online: boolean) {
    const first = orders[0];
    const payable = orders.find((order) => (order.made ? madeOnline : readyOnline));
    const target = online && payable ? payable : first;
    const orderUrl = `/pedido/${target.code}?t=${target.token}`;
    if (!online || !payable) {
      router.push(orderUrl);
      return;
    }
    const url = await openPayment(payable.code, payable.token);
    if (url) window.location.assign(url);
    else router.push(`${orderUrl}&pagamento=falhou`);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-8">
      <section className="space-y-4 rounded-3xl border border-cocoa/10 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl text-olive">Resumo</h2>
          <Link href="/carrinho" className="text-sm text-olive underline">
            Editar
          </Link>
        </div>
        {ready && (
          <PartSummary
            title={PART_TEXT[ready.kind].title}
            lines={ready.lines}
            quote={readyQuote.quote}
            store={readyStore}
            delivery={readyDelivery}
            fee={readyFee}
            discountCents={readyDiscount}
            pixDiscountCents={readyPix}
            showPixPrice={made !== null}
            couponCode={couponCode}
          />
        )}
        {made && (
          <PartSummary
            title={madeText.title}
            lines={made}
            quote={madeQuote.quote}
            store={madeStore}
            delivery={madeDelivery}
            fee={madeFee}
            discountCents={madeDiscount}
            pixDiscountCents={madePix}
            showPixPrice={ready !== null}
            couponCode={couponCode}
          />
        )}
        <div className="space-y-2 border-t border-cocoa/10 pt-3">
          {couponCode ? (
            <div className="flex items-center justify-between gap-3 text-sm">
              <span>
                Cupom <strong>{couponCode}</strong>
                {coupon.status === "ok" &&
                  ` · ${formatCouponValue(coupon.quote.kind, coupon.quote.value)} de desconto nos produtos${pixOnly ? ", só no Pix" : ""}`}
                {coupon.status === "loading" && " · conferindo…"}
              </span>
              <button type="button" onClick={removeCoupon} className="min-h-11 shrink-0 text-olive underline">
                Remover
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <label htmlFor="coupon" className="sr-only">
                Cupom de desconto
              </label>
              <input
                id="coupon"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyCoupon();
                  }
                }}
                placeholder="Cupom de desconto"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={20}
                className="field-input"
              />
              <button type="button" onClick={applyCoupon} disabled={!couponInput.trim()} className="btn btn-secondary shrink-0">
                Aplicar
              </button>
            </div>
          )}
          {coupon.status === "error" && (
            <p role="alert" className="text-sm text-raspberry">
              {coupon.message}
            </p>
          )}
          <FieldError errors={errors} name="coupon_code" />
          {coupon.status === "ok" && <input type="hidden" name="coupon_code" value={coupon.code} />}
          {couponCode && (
            <p className="text-xs text-cocoa-soft">
              {pixOnly
                ? "Desconto só no pagamento com Pix e só nos produtos, nunca na entrega. No cartão, vale o preço cheio."
                : "O desconto vale só para os produtos, nunca para a entrega."}
            </p>
          )}
        </div>
        <p className="flex justify-between border-t border-cocoa/10 pt-2 text-lg font-medium">
          <span>Total</span>
          <span className="tabular-nums">{loading ? "…" : formatBRL(total)}</span>
        </p>
        {pixDiscount > 0 && (
          <p className="flex justify-between text-lg font-medium text-olive">
            <span>No Pix, com o cupom</span>
            <span className="tabular-nums">{loading ? "…" : formatBRL(pixPrice(total, pixDiscount))}</span>
          </p>
        )}
        <p className="text-sm text-cocoa-soft">
          {!payOnline
            ? `Pagamento combinado no WhatsApp.${pixDiscount > 0 ? " Pague no Pix para ter o desconto do cupom." : ""}`
            : ready && made && !(readyOnline && madeOnline)
              ? "Uma parte paga pelo site (Pix ou cartão); a outra é combinada no WhatsApp."
              : ready && made && !samePayment
                ? "Pagamento pelo site, um para cada loja (Pix ou cartão)."
                : "Pagamento pelo site, com Pix ou cartão."}
        </p>
        {problems && (
          <p role="alert" className="text-sm text-raspberry">
            Há itens com problema. <Link href="/carrinho" className="underline">Revise o carrinho</Link>.
          </p>
        )}
      </section>

      <fieldset className="space-y-4">
        <legend className="mb-2 text-xl text-olive">Seus dados</legend>
        <label className="block space-y-1.5 text-sm font-medium">
          Nome
          <input name="name" autoComplete="name" required maxLength={80} aria-invalid={Boolean(errors.name)} className="field-input" />
          <FieldError errors={errors} name="name" />
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          WhatsApp
          <input
            name="whatsapp"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="(67) 99999-9999"
            required
            aria-invalid={Boolean(errors.whatsapp)}
            className="field-input"
          />
          <FieldError errors={errors} name="whatsapp" />
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          CPF ou CNPJ na nota <span className="font-normal text-cocoa-soft">(opcional)</span>
          <input name="tax_id" inputMode="numeric" autoComplete="off" aria-invalid={Boolean(errors.tax_id)} className="field-input" />
          <FieldError errors={errors} name="tax_id" />
        </label>
      </fieldset>

      {ready && (
        <fieldset className="space-y-3 rounded-3xl border border-cocoa/10 bg-white p-5">
          <legend className="sr-only">{PART_TEXT[ready.kind].title}</legend>
          <p className="text-xl text-olive">{PART_TEXT[ready.kind].title}</p>
          {ready.kind === "natal" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {(["entrega", "retirada"] as const).map((value) => (
                <label
                  key={value}
                  className="flex min-h-11 items-center gap-3 rounded-2xl border border-cocoa/15 bg-white px-4 has-checked:border-olive has-checked:bg-olive/5"
                >
                  <input
                    type="radio"
                    name="ready_fulfillment"
                    value={value}
                    checked={readyChoice === value}
                    onChange={() => setReadyChoice(value)}
                    className="accent-olive"
                  />
                  {value === "entrega" ? "Receber em casa" : `Retirar na loja (${readyStore.name})`}
                </label>
              ))}
            </div>
          ) : (
            <input type="hidden" name="ready_fulfillment" value={readyFulfillment(ready.kind)} />
          )}
          <p className="rounded-2xl bg-peach-light p-4 text-sm">
            {readyDelivery
              ? readyOnline
                ? `${readyLabel} da loja ${readyStore.name}, entregue no seu endereço pela Juma Entregas. Pague pelo site e a loja confirma a entrega.`
                : `${readyLabel} da loja ${readyStore.name}. Separamos seus itens por até ${reservation}; finalize no WhatsApp para a loja confirmar a entrega.`
              : readyOnline
                ? `Retirada na loja ${readyStore.name} (${readyStore.address}). Pague pelo site e a loja confirma a retirada.`
                : `Retirada na loja ${readyStore.name} (${readyStore.address}). Retire em até ${reservation} depois de finalizar no WhatsApp.`}
          </p>
          <FieldError errors={errors} name="ready_fulfillment" />
        </fieldset>
      )}

      {made && (
        <fieldset className="space-y-4 rounded-3xl border border-cocoa/10 bg-white p-5">
          <legend className="sr-only">{madeText.title}</legend>
          <p className="text-xl text-olive">{madeText.title}</p>
          {madeNatal ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {(["entrega", "retirada"] as const).map((value) => (
                <label
                  key={value}
                  className="flex min-h-11 items-center gap-3 rounded-2xl border border-cocoa/15 bg-white px-4 has-checked:border-olive has-checked:bg-olive/5"
                >
                  <input
                    type="radio"
                    name="made_fulfillment"
                    value={value}
                    checked={madeFulfillment === value}
                    onChange={() => setMadeFulfillment(value)}
                    className="accent-olive"
                  />
                  {value === "entrega" ? "Receber em casa" : `Retirar na loja (${madeStore.name})`}
                </label>
              ))}
            </div>
          ) : ownStore ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {(["retirada", "entrega"] as const).map((value) => (
                <label
                  key={value}
                  className="flex min-h-11 items-center gap-3 rounded-2xl border border-cocoa/15 bg-white px-4 has-checked:border-olive has-checked:bg-olive/5"
                >
                  <input
                    type="radio"
                    name="made_fulfillment"
                    value={value}
                    checked={madeFulfillment === value}
                    onChange={() => setMadeFulfillment(value)}
                    className="accent-olive"
                  />
                  {value === "retirada" ? `Retirar na loja (${pickupMadeStore?.name ?? madeStore.name})` : "Quero entrega"}
                </label>
              ))}
            </div>
          ) : (
            <input type="hidden" name="made_fulfillment" value="retirada" />
          )}
          <FieldError errors={errors} name="made_fulfillment" />
          {madeDelivery && (
            <p className="text-sm text-cocoa-soft">
              {madeNatal
                ? `Entregue no seu endereço pela Juma Entregas, a partir da loja ${madeStore.name}. Taxa calculada pelo endereço.`
                : `Entrega feita de carro pela loja ${madeStore.name}. Taxa pela distância até o seu endereço.`}
            </p>
          )}

          <div className="space-y-3">
            <p className="text-sm font-medium">{madeDelivery ? "Data e horário da entrega" : "Data e horário da retirada"}</p>
            {days.length === 0 ? (
              <p className="text-sm text-raspberry">
                {madeQuote.quote ? "A loja não tem horários nos próximos dias. Fale com ela pelo WhatsApp." : "Carregando horários…"}
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  aria-label="Dia"
                  value={selectedDay?.date ?? ""}
                  onChange={(e) => {
                    setDay(e.target.value);
                    setSlot("");
                  }}
                  className="field-input"
                >
                  {days.map((d) => (
                    <option key={d.date} value={d.date}>
                      {formatWeekdayDate(d.date)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Horário"
                  name="made_scheduled_for"
                  value={slot || selectedDay?.slots[0]?.iso || ""}
                  onChange={(e) => setSlot(e.target.value)}
                  aria-invalid={Boolean(errors.made_scheduled_for)}
                  className="field-input"
                >
                  {selectedDay?.slots.map((s) => (
                    <option key={s.iso} value={s.iso}>
                      {s.time}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {lostDay && selectedDay && (
              <p className="text-sm text-cocoa-soft" role="status">
                {formatWeekdayDate(lostDay)} não tem mais horário com a antecedência da encomenda em {madeStore.name}. O primeiro
                dia possível é {formatWeekdayDate(selectedDay.date)}.
              </p>
            )}
            <FieldError errors={errors} name="made_scheduled_for" />
          </div>
        </fieldset>
      )}

      {needsAddress && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-xl text-olive">Endereço de entrega</legend>
          {readyDelivery && madeDelivery && (
            <p className="text-sm text-cocoa-soft">O mesmo endereço vale para o delivery e para a encomenda.</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5 text-sm font-medium">
              CEP
              <input
                name="delivery_cep"
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="79000-000"
                maxLength={9}
                value={cep}
                onChange={(e) => {
                  setCep(e.target.value);
                  if (e.target.value.replace(/\D/g, "").length === 8) void findCep(e.target.value);
                }}
                aria-describedby="cep-status"
                className="field-input"
              />
              <span id="cep-status" aria-live="polite" className="block text-sm font-normal">
                {cepState.status === "loading" && <span className="text-cocoa-soft">Buscando o CEP…</span>}
                {cepState.status === "error" && <span className="text-raspberry">{cepState.message}</span>}
              </span>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {ADDRESS_FIELDS.map((field) => (
              <label key={field.name} className={`block space-y-1.5 text-sm font-medium ${"wide" in field ? "sm:col-span-2" : ""}`}>
                {field.label}
                {!field.required && <span className="font-normal text-cocoa-soft"> (opcional)</span>}
                <input
                  name={field.name}
                  value={address[field.name]}
                  onChange={(e) => setAddress((a) => ({ ...a, [field.name]: e.target.value }))}
                  autoComplete={field.autoComplete}
                  maxLength={field.maxLength}
                  required={field.required}
                  aria-invalid={Boolean(errors[field.name])}
                  className="field-input"
                />
                <FieldError errors={errors} name={field.name} />
              </label>
            ))}
          </div>
          <p className="text-sm text-cocoa-soft">Campo Grande - MS.</p>
          {readyDelivery && readyFee.status === "a_combinar" && (
            <p role="status" className="rounded-2xl bg-peach-light p-4 text-sm">
              Não conseguimos calcular a entrega do delivery para esse endereço agora. Você pode enviar o pedido e combinar a
              taxa no WhatsApp.
            </p>
          )}
          {madeDelivery && madeFee.status === "a_combinar" && (
            <p role="status" className="rounded-2xl bg-peach-light p-4 text-sm">
              {madeFee.km !== undefined
                ? `Para essa distância (${formatKm(madeFee.km)}), a entrega da encomenda é combinada no WhatsApp.`
                : "Não conseguimos calcular a entrega da encomenda para esse endereço agora. A taxa será combinada no WhatsApp."}
            </p>
          )}
          {readyDelivery && <input type="hidden" name="ready_fee_seen" value={feeSeen(readyFee)} />}
          {madeDelivery && <input type="hidden" name="made_fee_seen" value={feeSeen(madeFee)} />}
        </fieldset>
      )}

      <label className="block space-y-1.5 text-sm font-medium">
        Observações <span className="font-normal text-cocoa-soft">(opcional)</span>
        <textarea name="notes" rows={3} maxLength={500} className="field-input" />
      </label>

      <div className="space-y-2 rounded-2xl border border-cocoa/10 bg-white p-4 text-sm">
        <p>
          Usamos seu nome, WhatsApp e, se informados, endereço e CPF/CNPJ só para atender este pedido e emitir a nota. No
          delivery, o endereço vai para a Juma Entregas, que calcula a taxa e faz a entrega; o CEP é consultado no ViaCEP. No
          pagamento pelo site, nome e WhatsApp vão para a InfinitePay, que processa o pagamento. Para falar sobre seus dados,
          chame a loja no WhatsApp. <Link href="/privacidade" className="underline">Política de privacidade</Link>.
        </p>
        <label className="flex min-h-11 items-center gap-3 font-medium">
          <input type="checkbox" name="privacy" required className="size-5 accent-olive" />
          Li e concordo com o aviso de privacidade
        </label>
        <FieldError errors={errors} name="privacy" />
      </div>

      {message && (
        <p role="alert" className="rounded-2xl bg-raspberry/10 p-4 text-raspberry">
          {message} {needsCart && <Link href="/carrinho" className="underline">Revisar carrinho</Link>}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="submit"
          value={payOnline ? "online" : "whatsapp"}
          disabled={pending || loading || problems || feeLoading || couponPending}
          className="btn w-full bg-olive text-linen hover:bg-olive-dark sm:w-auto"
        >
          {pending ? "Enviando…" : payOnline ? "Pagar agora" : "Fazer pedido"}
        </button>
        {payOnline && (
          <button
            type="submit"
            value="whatsapp"
            disabled={pending || loading || problems || feeLoading || couponPending}
            className="btn btn-secondary w-full sm:w-auto"
          >
            Prefiro combinar no WhatsApp
          </button>
        )}
      </div>
      {payOnline && (
        <p className="text-sm text-cocoa-soft">
          Você vai para a página segura da InfinitePay (Pix ou cartão de crédito).
          {pixDiscount > 0 && " Escolha Pix para ter o desconto do cupom."} Parcelamento no cartão tem juros da operadora.
          {ready && made && !samePayment && readyOnline && madeOnline && " Depois do primeiro pagamento, a página do pedido mostra o segundo."}
        </p>
      )}
    </form>
  );
}
