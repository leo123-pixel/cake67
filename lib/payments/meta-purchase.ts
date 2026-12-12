import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { siteUrl } from "@/lib/env";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

const CONTEXT = "meta_purchase_context";
const SENT = "meta_purchase_sent";
const MAX_AGE_MS = 48 * 60 * 60 * 1000;

const browserId = z.string().max(500).regex(/^fb\.\d+\.\d+\.[A-Za-z0-9_-]+$/);
const attributionSchema = z.object({
  client_user_agent: z.string().min(1).max(500),
  fbp: browserId.optional(),
  fbc: browserId.optional(),
}).refine((data) => data.fbp || data.fbc);

export type MetaAttribution = z.infer<typeof attributionSchema>;

export function metaAttribution(userAgent: string | null, fbp?: string, fbc?: string): MetaAttribution | null {
  const result = attributionSchema.safeParse({
    client_user_agent: userAgent?.slice(0, 500),
    fbp: browserId.safeParse(fbp).data,
    fbc: browserId.safeParse(fbc).data,
  });
  return result.success ? result.data : null;
}

export function metaPurchaseConfig() {
  const token = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  const dataset = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim();
  const testCode = process.env.META_CAPI_TEST_EVENT_CODE?.trim();
  return token && dataset && /^\d+$/.test(dataset) ? { token, dataset, testCode } : null;
}

export async function savePurchaseContext(
  supabase: Admin, orderId: string, amountCents: number, attribution: MetaAttribution | null,
): Promise<void> {
  const { error } = await supabase.from("payment_events").insert({
    source: "checkout",
    order_id: orderId,
    kind: CONTEXT,
    payload: attribution ? { amountCents, attribution } : {},
  });
  if (error) console.warn("Meta purchase: could not save checkout context", error.code);
}

const contextSchema = z.object({
  amountCents: z.number().int().positive(),
  attribution: attributionSchema,
});

export async function sendConfirmedPurchase(
  supabase: Admin,
  config: NonNullable<ReturnType<typeof metaPurchaseConfig>>,
  orderId: string,
  transactionNsu: string,
  source: "webhook" | "return",
): Promise<void> {
  const sentKind = config.testCode ? "meta_purchase_test_sent" : SENT;
  const [orderResult, contextResult, sentResult, amountsResult] = await Promise.all([
    supabase.from("orders").select("paid_at, payment_status")
      .eq("id", orderId).eq("transaction_nsu", transactionNsu).maybeSingle(),
    supabase.from("payment_events").select("created_at, payload")
      .eq("order_id", orderId).eq("kind", CONTEXT).order("id", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("payment_events").select("id")
      .eq("order_id", orderId).eq("transaction_nsu", transactionNsu).eq("kind", sentKind).limit(1).maybeSingle(),
    // Stage 22 (AD-038): Pix with a Pix-only coupon lowers the amount of each
    // part paid in the link, so the value comes from them after settling.
    supabase.from("orders").select("amount_cents").or(`id.eq.${orderId},payment_lead_id.eq.${orderId}`),
  ]);
  if (orderResult.error || contextResult.error || sentResult.error) {
    console.warn("Meta purchase: could not load payment or attribution");
    return;
  }

  const order = orderResult.data;
  const context = contextResult.data;
  if (sentResult.data || order?.payment_status !== "pago" || !order.paid_at || !context) return;

  const paidAt = Date.parse(order.paid_at);
  if (Date.now() - paidAt >= MAX_AGE_MS || Date.parse(context.created_at) > paidAt) return;

  const parsed = contextSchema.safeParse(context.payload);
  if (!parsed.success) return;
  const { attribution } = parsed.data;
  const settled = (amountsResult.data ?? []).reduce((sum, row) => sum + (row.amount_cents ?? 0), 0);
  const amountCents = !amountsResult.error && settled > 0 ? Math.min(settled, parsed.data.amountCents) : parsed.data.amountCents;
  // Webhook and return may arrive together. Meta receives the same ID for both
  // attempts, including a retry after an ambiguous network failure.
  const eventId = createHash("sha256").update(`cake67:purchase:${orderId}:${transactionNsu}`).digest("hex");
  const body = JSON.stringify({
    access_token: config.token,
    ...(config.testCode ? { test_event_code: config.testCode } : {}),
    data: [{
      event_name: "Purchase",
      event_id: eventId,
      event_time: Math.floor(paidAt / 1000),
      action_source: "website",
      event_source_url: `${siteUrl()}/checkout`,
      user_data: attribution,
      custom_data: { currency: "BRL", value: amountCents / 100 },
    }],
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(`https://graph.facebook.com/v25.0/${config.dataset}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(1800),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.events_received === 1) {
        const { error } = await supabase.from("payment_events").insert({
          source,
          order_id: orderId,
          transaction_nsu: transactionNsu,
          kind: sentKind,
        });
        if (error) console.warn("Meta purchase: could not record event delivery", error.code);
        return;
      }
      if (response.status === 429 || response.status >= 500) continue;
      console.warn("Meta purchase: event rejected", response.status, result?.error?.code);
      return;
    } catch {
      // Retry request failures with the same ID and original payment timestamp.
    }
  }
  console.warn("Meta purchase: delivery failed after retry");
}
