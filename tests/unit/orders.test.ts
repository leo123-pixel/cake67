import { describe, expect, it } from "vitest";
import {
  CAKE_SIZES,
  CATALOG_WEIGHTS,
  chargeNote,
  keepWeight,
  MAX_GUESTS,
  peopleFor,
  sizeFor,
  sizeName,
  suggestCake,
  weightChoices,
} from "@/lib/cake";
import { addLine, countItems, EMPTY_CART, lineKey, parseStoredCart, rememberedStore, removeLine, setQty, toOrderItems } from "@/lib/cart/cart";
import { formatPickup } from "@/lib/datetime";
import { buildSlots } from "@/lib/schedule";
import { formatTaxId, isValidCnpj, isValidCpf, isValidTaxId } from "@/lib/tax-id";
import { checkoutSchema, orderItemsSchema } from "@/lib/validators/order";
import type { StoreHours } from "@/lib/validators/store";
import { describeItem, renderOrderMessage, whatsappLink, type OrderSummary } from "@/lib/whatsapp";

const P = "0b7c8a5e-8f7a-4c1e-9c55-2f4d2b1a9e01";

describe("tax id", () => {
  it.each(["52998224725", "11144477735"])("accepts CPF %s", (v) => expect(isValidCpf(v)).toBe(true));
  it.each(["52998224724", "11111111111", "123"])("rejects CPF %s", (v) => expect(isValidCpf(v)).toBe(false));
  it("accepts a valid CNPJ and rejects a wrong one", () => {
    expect(isValidCnpj("11222333000181")).toBe(true);
    expect(isValidCnpj("11222333000182")).toBe(false);
  });
  it("accepts punctuation and formats back", () => {
    expect(isValidTaxId("529.982.247-25")).toBe(true);
    expect(isValidTaxId("11.222.333/0001-81")).toBe(true);
    expect(formatTaxId("52998224725")).toBe("529.982.247-25");
    expect(formatTaxId("11222333000181")).toBe("11.222.333/0001-81");
  });
});

describe("suggestCake", () => {
  // What the cakes offer in production since the catalog of 2026.
  const weights = CATALOG_WEIGHTS;
  const halfKilos = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8];
  const formats = ["Redondo", "Retangular", "Régua"];

  const pick = (guests: number, w = weights, f = formats) => {
    const suggestion = suggestCake(guests, w, f);
    return suggestion?.fits ? suggestion.options.map((o) => `${sizeName(o.size)} ${o.weightKg}`) : suggestion;
  };

  it.each([
    [8, ["Redondo Mini 1.3"]],
    [13, ["Redondo Mini 1.3"]],
    [14, ["Redondo P 1.6"]],
    [17, ["Redondo M 2.2"]],
    [24, ["Régua 2.5"]],
    [26, ["Redondo G 2.6"]],
    [30, ["Redondo GG 3.7"]],
    [40, ["Retangular P 4.5"]],
    [50, ["Retangular M 6"]],
    [80, ["Retangular G 8"]],
  ])("%i guests -> %j", (guests, expected) => {
    expect(pick(guests)).toEqual(expected);
  });

  it("sends past the biggest cake to the store instead of promising it", () => {
    expect(MAX_GUESTS).toBe(80);
    expect(suggestCake(81, weights, formats)).toEqual({ fits: false, maxPeople: 80 });
    expect(suggestCake(120, weights, formats)).toEqual({ fits: false, maxPeople: 80 });
    expect(suggestCake(40, weights, ["Redondo"])).toEqual({ fits: false, maxPeople: 37 });
  });

  it("charges the catalog weight, not the Régua's 2.5 kg that also falls in Redondo G", () => {
    expect(pick(26, [2.5, 2.6], ["Redondo"])).toEqual(["Redondo G 2.6"]);
    expect(weightChoices("Redondo", weights)).toEqual([1.3, 1.6, 2.2, 2.6, 3.7]);
  });

  it("without the catalog weight, charges the smallest offered weight inside the size's range", () => {
    expect(pick(26, halfKilos, ["Redondo"])).toEqual(["Redondo G 2.5"]);
    expect(pick(15, [2.3, 2.4], ["Régua"])).toEqual(["Régua 2.3"]);
    expect(pick(10, [1.2, 1.4], ["Redondo"])).toEqual(["Redondo Mini 1.2"]);
  });

  it("only suggests formats and weights the cake offers", () => {
    expect(pick(10, weights, ["Retangular"])).toEqual(["Retangular P 4.5"]);
    expect(pick(10, [3], ["Redondo"])).toEqual(["Redondo G 3"]);
    expect(suggestCake(10, weights, ["Coração"])).toBeNull();
    expect(suggestCake(0, weights, formats)).toBeNull();
  });

  it("matches formats ignoring accents and case", () => {
    expect(pick(15, weights, ["regua"])).toEqual(["Régua 2.5"]);
  });
});

describe("cake sizes", () => {
  it("serves 100 g to 150 g per person of the catalog weight", () => {
    const people = Object.fromEntries(CAKE_SIZES.map((size) => [sizeName(size), peopleFor(size)]));
    expect(people).toEqual({
      "Redondo Mini": { min: 8, max: 13 },
      "Redondo P": { min: 10, max: 16 },
      "Redondo M": { min: 14, max: 22 },
      "Redondo G": { min: 17, max: 26 },
      "Redondo GG": { min: 24, max: 37 },
      Régua: { min: 16, max: 25 },
      "Retangular P": { min: 30, max: 45 },
      "Retangular M": { min: 40, max: 60 },
      "Retangular G": { min: 53, max: 80 },
    });
  });

  it("offers one weight per menu size and every weight for unknown formats", () => {
    expect(weightChoices("Redondo", [1, 1.5, 2, 2.5, 3, 3.5, 4])).toEqual([1, 1.5, 2, 2.5, 3.5]);
    expect(weightChoices("Coração", [1, 2])).toEqual([1, 2]);
    expect(keepWeight("Retangular", [1, 4, 5.5], 1)).toBe(4);
    expect(keepWeight("Retangular", [1, 4, 5.5], 5.5)).toBe(5.5);
  });

  it("finds the size of a weight and explains the charge", () => {
    expect(sizeFor("Redondo", 1.2)?.size).toBe("Mini");
    expect(sizeFor("Redondo", 2.6)?.size).toBe("G");
    expect(sizeFor("Retangular", 2)).toBeNull();
    expect(CATALOG_WEIGHTS).toEqual([1.3, 1.6, 2.2, 2.5, 2.6, 3.7, 4.5, 6, 8]);
    expect(chargeNote(2.6)).toBe(
      "Cobramos 2,6 kg no pedido. O bolo pode variar até 10% e, se na pesagem passar disso, a diferença é cobrada na retirada.",
    );
  });
});

describe("buildSlots", () => {
  const hours: StoreHours = {
    mon: { open: "10:00", close: "12:00" },
    tue: { open: "10:00", close: "12:00" },
    wed: null,
    thu: { open: "10:00", close: "12:00" },
    fri: { open: "10:00", close: "12:00" },
    sat: { open: "10:00", close: "12:00" },
    sun: null,
  };

  it("skips closed days and slots before the earliest moment", () => {
    // Tuesday 2026-09-29 10:45 in Campo Grande.
    const days = buildSlots(hours, "2026-09-29T14:45:00.000Z", 3);
    expect(days.map((d) => d.date)).toEqual(["2026-09-29", "2026-10-01"]);
    expect(days[0].slots.map((s) => s.time)).toEqual(["11:00", "11:30"]);
    expect(days[1].slots.map((s) => s.time)).toEqual(["10:00", "10:30", "11:00", "11:30"]);
    expect(days[1].slots[0].iso).toBe("2026-10-01T14:00:00.000Z");
  });
});

describe("cart", () => {
  const base = { productId: P, type: "vitrine" as const, name: "Fatia Karen", imageUrl: "/x", qty: 1 };

  it("merges the same product and caps vitrine at 10", () => {
    let cart = addLine(EMPTY_CART, base);
    cart = addLine(cart, { ...base, qty: 12 });
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0].qty).toBe(10);
  });

  it("keeps different cake options as separate lines", () => {
    const cake = { ...base, type: "bolo_kg" as const };
    let cart = addLine(EMPTY_CART, { ...cake, options: { weight_kg: "2", format: "Redondo", addon_ids: ["b", "a"] } });
    cart = addLine(cart, { ...cake, options: { weight_kg: "2", format: "Redondo", addon_ids: ["a", "b"] } });
    cart = addLine(cart, { ...cake, options: { weight_kg: "3", format: "Redondo" } });
    expect(cart.lines.map((l) => l.qty)).toEqual([2, 1]);
    expect(lineKey(P, { format: "Redondo", weight_kg: "2" })).toBe(lineKey(P, { weight_kg: "2", format: "Redondo" }));
  });

  it("changes, removes and converts to order items", () => {
    let cart = addLine(EMPTY_CART, base);
    const key = cart.lines[0].key;
    cart = setQty(cart, key, 3);
    expect(countItems(cart)).toBe(3);
    expect(toOrderItems(cart)).toEqual([{ product_id: P, qty: 3 }]);
    expect(setQty(cart, key, 0).lines).toHaveLength(0);
    expect(removeLine(cart, key).lines).toHaveLength(0);
  });

  it("keeps each weighed piece as its own line with qty 1", () => {
    const piece = { ...base, type: "vitrine_kg" as const, label: "1,34 kg" };
    let cart = addLine(EMPTY_CART, { ...piece, options: { piece_id: "a" } });
    cart = addLine(cart, { ...piece, options: { piece_id: "b" }, label: "1,62 kg" });
    cart = addLine(cart, { ...piece, options: { piece_id: "a" } });
    expect(cart.lines.map((l) => [l.label, l.qty])).toEqual([["1,34 kg", 1], ["1,62 kg", 1]]);
    expect(setQty(cart, cart.lines[0].key, 5).lines[0].qty).toBe(1);
    expect(countItems(cart)).toBe(2);
    expect(toOrderItems(cart)).toEqual([
      { product_id: P, qty: 1, piece_id: "a" },
      { product_id: P, qty: 1, piece_id: "b" },
    ]);
    expect(orderItemsSchema.safeParse([{ product_id: P, qty: 1, piece_id: "x" }]).success).toBe(false);
  });

  it("remembers the store only while the cart has items for a known store", () => {
    const slugs = ["estiva", "afonso-pena"];
    const withItem = addLine({ ...EMPTY_CART, storeSlug: "estiva" }, base);
    expect(rememberedStore(withItem, slugs)).toBe("estiva");
    expect(rememberedStore({ storeSlug: "estiva", lines: [] }, slugs)).toBeNull();
    expect(rememberedStore({ ...withItem, storeSlug: "fechada" }, slugs)).toBeNull();
    expect(rememberedStore(EMPTY_CART, slugs)).toBeNull();
  });

  it("survives corrupted storage", () => {
    expect(parseStoredCart("not json")).toEqual(EMPTY_CART);
    expect(parseStoredCart('{"lines":[{"key":"x"}]}').lines).toEqual([]);
  });
});

describe("describeItem", () => {
  it("shows the weight of a weighed showcase cake", () => {
    expect(
      describeItem({ name: "Bolo Ninho com Morango", type: "vitrine_kg", qty: 1, total_cents: 14740, options: { weight_g: 1340 } }),
    ).toBe("1x Bolo Ninho com Morango 1,34 kg");
  });
});

describe("renderOrderMessage", () => {
  const template =
    "Olá, Cake 67! Pedido *{codigo}*\nLoja: {loja}\n{entrega}\n\n{itens}\n\nSubtotal: {subtotal}\nNome: {nome} · WhatsApp: {whatsapp}\n{observacoes}";
  const order: OrderSummary = {
    code: "C67-000123",
    fulfillment: "retirada",
    delivery_address: null,
    scheduled_for: "2026-09-27T19:00:00.000Z",
    customer_name: "Carla",
    customer_whatsapp: "5567999998888",
    notes: null,
    subtotal_cents: 27180,
    delivery_fee_cents: null,
    total_cents: 27180,
    store: { name: "Loja 1", address: "Rua Estiva, 200", whatsapp: "5567981519796", support_whatsapp: "5567993285925" },
    items: [
      { name: "Fatia Karen", type: "vitrine", qty: 2, total_cents: 4400, options: {} },
      {
        name: "Bolo Ninho com Morango",
        type: "bolo_kg",
        qty: 1,
        total_cents: 22780,
        options: { weight_kg: 2, format: "Retangular", addons: [{ name: "Velas" }], message: "Parabéns, Ana" },
      },
    ],
  };

  it("matches the SPEC §5 example", () => {
    expect(renderOrderMessage(template, order, 120)).toBe(
      [
        "Olá, Cake 67! Pedido *C67-000123*",
        "Loja: Rua Estiva, 200",
        "Retirada em 27/09 às 15h",
        "",
        "2x Fatia Karen – R$ 44,00",
        "1x Bolo Ninho com Morango 2 kg, Retangular, Velas – R$ 227,80",
        "",
        "Subtotal: R$ 271,80",
        "Nome: Carla · WhatsApp: (67) 99999-8888",
        'Obs.: frase "Parabéns, Ana"',
      ].join("\n"),
    );
  });

  it("describes delivery, vitrine-only pickup and cento", () => {
    const vitrineOnly = { ...order, scheduled_for: null, items: [order.items[0]], notes: null };
    expect(renderOrderMessage("{entrega}\n{observacoes}", vitrineOnly, 120)).toBe("Retirada em até 2 h");
    const delivery = { ...order, fulfillment: "entrega" as const, delivery_address: "Rua A, 1", notes: "Portão azul" };
    expect(renderOrderMessage("{entrega}", delivery, 120)).toBe("Quero entrega (taxa a combinar) em 27/09 às 15h · Endereço: Rua A, 1");
    const quoted = { ...delivery, delivery_fee_cents: 1240, total_cents: 28420 };
    expect(renderOrderMessage("{entrega}", quoted, 120)).toBe("Entrega em 27/09 às 15h · Endereço: Rua A, 1");
    const cento = { ...order, items: [{ name: "Coxinha", type: "cento" as const, qty: 50, total_cents: 6000, options: null }] };
    expect(renderOrderMessage("{itens}", cento, 120)).toBe("50 un. Coxinha – R$ 60,00");
  });

  it("adds the delivery fee and total after the subtotal (stage 11)", () => {
    const withFee = "Subtotal: {subtotal}\n{taxa_entrega}\nNome: {nome}";
    expect(renderOrderMessage(withFee, order, 120)).toBe("Subtotal: R$ 271,80\nNome: Carla");
    const delivery = { ...order, fulfillment: "entrega" as const, delivery_fee_cents: 1240, total_cents: 28420 };
    expect(renderOrderMessage(withFee, delivery, 120)).toBe("Subtotal: R$ 271,80\nEntrega: R$ 12,40\nTotal: R$ 284,20\nNome: Carla");
    const toAgree = { ...delivery, delivery_fee_cents: null, total_cents: 27180 };
    expect(renderOrderMessage(withFee, toAgree, 120)).toBe("Subtotal: R$ 271,80\nEntrega: taxa a combinar\nNome: Carla");
  });

  it("builds the wa.me link", () => {
    expect(whatsappLink("5567981519796", "Olá *x*")).toBe("https://wa.me/5567981519796?text=Ol%C3%A1%20*x*");
    expect(formatPickup("2026-09-27T19:30:00.000Z")).toBe("27/09 às 15h30");
  });
});

describe("checkoutSchema", () => {
  const base = { name: " Carla ", whatsapp: "(67) 99999-8888", fulfillment: "retirada", privacy: "on" };

  it("normalizes and drops the address on pickup", () => {
    const parsed = checkoutSchema.parse({ ...base, delivery_street: "Rua A", delivery_number: "1", tax_id: "529.982.247-25" });
    expect(parsed).toMatchObject({ name: "Carla", whatsapp: "5567999998888", tax_id: "52998224725" });
    expect(parsed.delivery_street).toBeUndefined();
    expect("delivery_address" in parsed).toBe(false);
  });

  it("requires street, number and district for delivery (stage 11)", () => {
    const result = checkoutSchema.safeParse({ ...base, fulfillment: "entrega", delivery_street: " ", delivery_number: "", delivery_district: "Centro" });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((issue) => issue.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["delivery_street", "delivery_number"]));
    expect(paths).not.toContain("delivery_district");
  });

  it("keeps the delivery fields, with spaces collapsed", () => {
    const parsed = checkoutSchema.parse({
      ...base,
      fulfillment: "entrega",
      delivery_street: "  Rua   14 de Julho ",
      delivery_number: "1500",
      delivery_complement: "",
      delivery_district: "Centro",
      delivery_reference: " perto da praça ",
    });
    expect(parsed).toMatchObject({
      delivery_street: "Rua 14 de Julho",
      delivery_number: "1500",
      delivery_district: "Centro",
      delivery_reference: "perto da praça",
    });
    expect(parsed.delivery_complement).toBeUndefined();
  });

  it("requires privacy and a valid tax id when given", () => {
    expect(checkoutSchema.safeParse({ ...base, privacy: undefined }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, tax_id: "123" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, tax_id: "" }).success).toBe(true);
  });

  it("limits order items", () => {
    expect(orderItemsSchema.safeParse([]).success).toBe(false);
    expect(orderItemsSchema.safeParse([{ product_id: P, qty: 1 }]).success).toBe(true);
    expect(orderItemsSchema.safeParse([{ product_id: P, qty: 1, message: "x".repeat(61) }]).success).toBe(false);
  });
});
