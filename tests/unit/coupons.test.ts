// Stage 21 (AD-037): coupon form, checkout field and how the discount shows in
// the order message. The discount itself is computed by the database
// (tests/integration/coupons.test.ts).
import { describe, expect, it } from "vitest";
import { couponProblemText, couponStatus, formatCouponValue, normalizeCouponCode } from "@/lib/coupons";
import { couponSchema } from "@/lib/validators/coupon";
import { splitCheckoutSchema } from "@/lib/validators/order";
import { describeDeliveryFee, renderOrderMessage, type OrderSummary } from "@/lib/whatsapp";

const base = {
  code: "natal10",
  kind: "percentual",
  value: "10",
  channels: ["natal", "vitrine"],
  active: "on",
};

describe("couponSchema", () => {
  it("normalizes the code and keeps the channels in a fixed order", () => {
    const parsed = couponSchema.parse(base);
    expect(parsed).toMatchObject({ code: "NATAL10", kind: "percentual", value: 10, channels: ["vitrine", "natal"], active: true });
    expect(parsed).toMatchObject({ max_uses: null, min_subtotal_cents: null, once_per_customer: false, starts_at: null, ends_at: null });
  });

  it("reads a percentage with or without the sign", () => {
    expect(couponSchema.parse({ ...base, value: "15%" }).value).toBe(15);
    expect(couponSchema.safeParse({ ...base, value: "0" }).success).toBe(false);
    expect(couponSchema.safeParse({ ...base, value: "101" }).success).toBe(false);
    expect(couponSchema.safeParse({ ...base, value: "10,5" }).success).toBe(false);
  });

  it("reads a fixed value in reais", () => {
    expect(couponSchema.parse({ ...base, kind: "valor", value: "15,00" }).value).toBe(1500);
    expect(couponSchema.parse({ ...base, kind: "valor", value: "R$ 7,50" }).value).toBe(750);
    expect(couponSchema.safeParse({ ...base, kind: "valor", value: "" }).success).toBe(false);
  });

  it("checks the code, the channels and the limits", () => {
    const errors = (input: object) => {
      const result = couponSchema.safeParse({ ...base, ...input });
      return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
    };
    expect(errors({ code: "ab" })).toContain("code");
    expect(errors({ code: "promoção" })).toContain("code");
    expect(errors({ channels: [] })).toContain("channels");
    expect(errors({ channels: ["frete"] })).toContain("channels.0");
    expect(errors({ max_uses: "0" })).toContain("max_uses");
    expect(errors({ max_uses: "1,5" })).toContain("max_uses");
    expect(errors({ min_subtotal: "abc" })).toContain("min_subtotal");
    expect(errors({ starts_at: "2026-12-20T10:00", ends_at: "2026-12-19T10:00" })).toContain("ends_at");
  });

  it("keeps optional limits", () => {
    const parsed = couponSchema.parse({ ...base, max_uses: "50", min_subtotal: "80,00", once_per_customer: "on", ends_at: "2026-12-25T23:59" });
    expect(parsed).toMatchObject({ max_uses: 50, min_subtotal_cents: 8000, once_per_customer: true });
    expect(parsed.ends_at).toBe("2026-12-26T03:59:00.000Z");
  });
});

describe("checkout coupon field", () => {
  const form = { name: "Ana", whatsapp: "(67) 99999-0000", privacy: "on", ready_fulfillment: "retirada" };

  it("sends the coupon normalized, or nothing", () => {
    expect(splitCheckoutSchema.parse({ ...form, coupon_code: " natal 10 " }).couponCode).toBe("NATAL10");
    expect(splitCheckoutSchema.parse({ ...form, coupon_code: "" }).couponCode).toBeUndefined();
    expect(splitCheckoutSchema.parse(form).couponCode).toBeUndefined();
  });

  it("refuses a code the database would never match", () => {
    expect(splitCheckoutSchema.safeParse({ ...form, coupon_code: "x" }).success).toBe(false);
  });
});

describe("coupon texts", () => {
  it("normalizes like the database", () => {
    expect(normalizeCouponCode(" Natal 10\t")).toBe("NATAL10");
  });

  it("formats the value", () => {
    expect(formatCouponValue("percentual", 10)).toBe("10%");
    expect(formatCouponValue("valor", 1500)).toMatch(/^R\$\s15,00$/);
  });

  it("explains each problem", () => {
    expect(couponProblemText("esgotado")).toBe("Este cupom chegou ao limite de usos.");
    expect(couponProblemText("minimo", 8000)).toMatch(/a partir de R\$\s80,00 em produtos participantes/);
    expect(couponProblemText("minimo")).toBe("O pedido não chegou ao valor mínimo do cupom.");
    expect(couponProblemText("qualquer")).toBe("Cupom não encontrado.");
    expect(couponProblemText(null)).toBe("Cupom não encontrado.");
  });
});

describe("couponStatus", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  const coupon = { active: true, starts_at: null, ends_at: null, max_uses: null };

  it("follows activity, period and uses", () => {
    expect(couponStatus(coupon, 0, now)).toBe("vigente");
    expect(couponStatus({ ...coupon, active: false }, 0, now)).toBe("inativo");
    expect(couponStatus({ ...coupon, starts_at: "2026-12-12T00:00:00Z" }, 0, now)).toBe("agendado");
    expect(couponStatus({ ...coupon, ends_at: "2026-12-11T11:00:00Z" }, 0, now)).toBe("encerrado");
    expect(couponStatus({ ...coupon, max_uses: 2 }, 2, now)).toBe("esgotado");
    expect(couponStatus({ ...coupon, max_uses: 2 }, 1, now)).toBe("vigente");
  });
});

describe("order message with a coupon", () => {
  const order: OrderSummary = {
    code: "C67-000123",
    fulfillment: "retirada",
    delivery_address: null,
    scheduled_for: null,
    customer_name: "Ana",
    customer_whatsapp: "5567999990000",
    notes: null,
    subtotal_cents: 5000,
    delivery_fee_cents: null,
    total_cents: 4500,
    discount_cents: 500,
    coupon_code: "NATAL10",
    store: { name: "Estiva", address: "Rua X", whatsapp: "5567999999999", support_whatsapp: "5567999999998" },
    items: [{ name: "Fatia Karen", type: "vitrine", qty: 2, total_cents: 5000, options: null }],
  };
  const template = "Pedido {codigo}\n{itens}\n\nSubtotal: {subtotal}\n{taxa_entrega}\nNome: {nome}";

  it("shows the coupon under the subtotal and the total on pickup", () => {
    const text = renderOrderMessage(template, order, 120);
    expect(text).toMatch(/Subtotal: R\$\s50,00\nCupom NATAL10: -R\$\s5,00\nTotal: R\$\s45,00\nNome: Ana/);
  });

  it("keeps the fee out of the discount on delivery", () => {
    const delivery = { ...order, fulfillment: "entrega" as const, delivery_fee_cents: 1200, total_cents: 5700 };
    expect(describeDeliveryFee(delivery)).toMatch(/^Entrega: R\$\s12,00\nTotal: R\$\s57,00$/);
    expect(describeDeliveryFee({ ...delivery, delivery_fee_cents: null, total_cents: 4500 })).toMatch(
      /^Entrega: taxa a combinar\nTotal sem a entrega: R\$\s45,00$/,
    );
  });

  it("is unchanged without a coupon", () => {
    const plain = { ...order, discount_cents: 0, coupon_code: null, total_cents: 5000 };
    expect(renderOrderMessage(template, plain, 120)).toMatch(/Subtotal: R\$\s50,00\nNome: Ana/);
    expect(describeDeliveryFee(plain)).toBe("");
  });
});
