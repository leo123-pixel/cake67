// Stage 22 (AD-038): Pix-only coupons. InfinitePay always keeps the card on a
// link, so the discount goes as options.discounts.pix and the order shows the
// Pix price beside the whole total until Pix is paid. The rules in the
// database (pix_discount_percent, settle_online_payment) are checked in
// tests/integration/pix-only-coupons.test.ts.
import { describe, expect, it } from "vitest";
import { pixPrice } from "@/lib/coupons";
import { linkBody, type InfinitePayAccount, type LinkRequest } from "@/lib/infinitepay";
import { couponSchema } from "@/lib/validators/coupon";
import { describeDeliveryFee, describeSubtotal, renderOrderMessage, type OrderSummary } from "@/lib/whatsapp";

const account: InfinitePayAccount = { handle: "cake-zsf", apiKey: "inchk_test" };
const request: LinkRequest = {
  orderNsu: "6f1c2b9e-6a39-4b8a-9d0e-0f4d7f3f5a11",
  items: [{ description: "Fatia Karen", quantity: 2, price: 2200 }],
  redirectUrl: "https://www.cake67.com.br/api/pagamento/retorno/C67-000123/abc",
  webhookUrl: "https://www.cake67.com.br/api/webhooks/infinitepay",
  validUntil: "2026-12-11T21:00:00.000Z",
  customer: { name: "Ana", whatsapp: "5567999887766" },
};

describe("coupon form", () => {
  const base = { code: "pix10", kind: "percentual", value: "10", channels: ["vitrine"], active: "on" };

  it("reads the Pix-only box, off by default", () => {
    expect(couponSchema.parse(base).pix_only).toBe(false);
    expect(couponSchema.parse({ ...base, pix_only: "on" }).pix_only).toBe(true);
  });
});

describe("payment link", () => {
  it("sends the Pix discount only when there is one, and keeps the card", () => {
    expect(linkBody(account, request).options).not.toHaveProperty("discounts");
    expect(linkBody(account, { ...request, pixDiscountPercent: null }).options).not.toHaveProperty("discounts");

    const options = linkBody(account, { ...request, pixDiscountPercent: 12.41 }).options;
    expect(options).toMatchObject({ discounts: { pix: 12.41 }, payment_methods_enabled: ["credit_card", "pix"] });
  });

  it("never sends a percentage InfinitePay refuses", () => {
    for (const value of [0, -1, 100, 150, Number.NaN]) {
      expect(linkBody(account, { ...request, pixDiscountPercent: value }).options).not.toHaveProperty("discounts");
    }
    expect(linkBody(account, { ...request, pixDiscountPercent: 33.333 }).options).toMatchObject({ discounts: { pix: 33.33 } });
  });
});

describe("Pix price", () => {
  it("takes the waiting discount off the total, never below zero", () => {
    expect(pixPrice(4400, 440)).toBe(3960);
    expect(pixPrice(4400, 0)).toBe(4400);
    expect(pixPrice(100, 500)).toBe(0);
  });
});

describe("order message with a Pix-only coupon", () => {
  const order: OrderSummary = {
    code: "C67-000123",
    fulfillment: "retirada",
    delivery_address: null,
    scheduled_for: null,
    customer_name: "Ana",
    customer_whatsapp: "5567999990000",
    notes: null,
    subtotal_cents: 4400,
    delivery_fee_cents: null,
    total_cents: 4400,
    discount_cents: 0,
    pix_discount_cents: 440,
    coupon_code: "PIX10",
    store: { name: "Estiva", address: "Rua X", whatsapp: "5567999999999", support_whatsapp: "5567999999998" },
    items: [{ name: "Fatia Karen", type: "vitrine", qty: 2, total_cents: 4400, options: null }],
  };
  const template = "Pedido {codigo}\n{itens}\n\nSubtotal: {subtotal}\n{taxa_entrega}\nNome: {nome}";

  it("says the coupon is only on Pix and shows both prices on pickup", () => {
    expect(renderOrderMessage(template, order, 120)).toMatch(
      /Subtotal: R\$\s44,00\nCupom PIX10 \(só no Pix\): -R\$\s4,40\nTotal: R\$\s44,00\nNo Pix: R\$\s39,60\nNome: Ana/,
    );
  });

  it("adds the fee to both prices on delivery, and says when it is still to agree", () => {
    const delivery = { ...order, fulfillment: "entrega" as const, delivery_fee_cents: 1200, total_cents: 5600 };
    expect(describeDeliveryFee(delivery)).toMatch(/^Entrega: R\$\s12,00\nTotal: R\$\s56,00\nNo Pix: R\$\s51,60$/);
    expect(describeDeliveryFee({ ...delivery, delivery_fee_cents: null, total_cents: 4400 })).toMatch(
      /^Entrega: taxa a combinar\nTotal sem a entrega: R\$\s44,00\nNo Pix: R\$\s39,60 \+ entrega$/,
    );
  });

  it("shows the discount given once Pix was paid on the site", () => {
    const paid = { ...order, pix_discount_cents: 0, discount_cents: 440, total_cents: 3960 };
    expect(describeSubtotal(paid)).toMatch(/^R\$\s44,00\nCupom PIX10: -R\$\s4,40$/);
    expect(describeDeliveryFee(paid)).toMatch(/^Total: R\$\s39,60$/);
  });
});
