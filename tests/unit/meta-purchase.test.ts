import { afterEach, describe, expect, it, vi } from "vitest";
import { metaAttribution, sendConfirmedPurchase } from "@/lib/payments/meta-purchase";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ siteUrl: () => "https://www.cake67.com.br" }));

const config = { token: "test-token", dataset: "1160065319742168", testCode: undefined };
const attribution = { client_user_agent: "Test browser", fbp: "fb.1.123.456" };

function mockDatabase({
  status = "pago",
  sent = false,
  consent = true,
  paidAt = new Date().toISOString(),
  amounts = [{ amount_cents: 12345 }],
} = {}) {
  const insert = vi.fn().mockResolvedValue({ error: null });
  const db = {
    from: (table: string) => {
      let kind = "";
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (column === "kind") kind = value;
          return query;
        },
        limit: () => query,
        order: () => query,
        // Stage 22: amounts of the parts paid in the link, after settling.
        or: () => Promise.resolve({ error: null, data: amounts }),
        maybeSingle: () => Promise.resolve({
          error: null,
          data: table === "orders" ? { paid_at: paidAt, payment_status: status }
            : kind === "meta_purchase_context" ? {
              created_at: new Date(Date.parse(paidAt) - 1000).toISOString(),
              payload: consent ? { amountCents: 12345, attribution } : {},
            } : sent ? { id: 1 } : null,
        }),
        insert,
      };
      return query;
    },
  };
  return { db: db as unknown as Parameters<typeof sendConfirmedPurchase>[0], insert };
}

afterEach(() => vi.unstubAllGlobals());

describe("Meta purchase", () => {
  it("keeps valid browser attribution and drops invalid or missing tracking cookies", () => {
    expect(metaAttribution("Test browser", "fb.1.123.456", "bad")).toEqual(attribution);
    expect(metaAttribution("Test browser", "bad")).toBeNull();
    expect(metaAttribution(null, "fb.1.123.456")).toBeNull();
  });

  it.each([
    { status: "conferir" },
    { status: "aguardando_pagamento" },
    { consent: false },
    { sent: true },
    { paidAt: new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString() },
  ])("skips ineligible or already sent purchases (%o)", async (setup) => {
    const { db, insert } = mockDatabase(setup);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    await sendConfirmedPurchase(db, config, "order", "nsu", "webhook");

    expect(fetch).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("sends the checkout total in BRL and retries with the same purchase ID", async () => {
    const { db, insert } = mockDatabase();
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(Response.json({ events_received: 1 }));
    vi.stubGlobal("fetch", fetch);

    await sendConfirmedPurchase(db, config, "order", "nsu", "webhook");

    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, firstRequest] = fetch.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v25.0/1160065319742168/events");
    expect(firstRequest.body).toBe(fetch.mock.calls[1][1].body);
    expect(JSON.parse(firstRequest.body)).toEqual({
      access_token: "test-token",
      data: [{
        event_name: "Purchase",
        event_id: expect.stringMatching(/^[a-f0-9]{64}$/),
        event_time: expect.any(Number),
        action_source: "website",
        event_source_url: "https://www.cake67.com.br/checkout",
        user_data: attribution,
        custom_data: { currency: "BRL", value: 123.45 },
      }],
    });
    expect(insert).toHaveBeenCalledWith({
      source: "webhook", order_id: "order", transaction_nsu: "nsu", kind: "meta_purchase_sent",
    });
  });

  it("sends what was charged when Pix took the Pix-only coupon (stage 22)", async () => {
    const { db } = mockDatabase({ amounts: [{ amount_cents: 10000 }, { amount_cents: 1111 }] });
    const fetch = vi.fn().mockResolvedValue(Response.json({ events_received: 1 }));
    vi.stubGlobal("fetch", fetch);

    await sendConfirmedPurchase(db, config, "order", "nsu", "webhook");

    expect(JSON.parse(fetch.mock.calls[0][1].body).data[0].custom_data).toEqual({ currency: "BRL", value: 111.11 });
  });
});
