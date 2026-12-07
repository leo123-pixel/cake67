import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { handleCourierWebhook } from "@/lib/delivery/courier";
import { checkWebhookSignature, parseStatusWebhook, readMachineConfig } from "@/lib/delivery/machine";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

// The status webhook carries one delivery; anything bigger is not from Juma.
const MAX_BODY_BYTES = 64 * 1024;

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

function reply(outcome: string, status = 200) {
  return NextResponse.json({ ok: status === 200, outcome }, { status });
}

// Juma status webhook (stage 15). Only a nudge: the call is looked up by Juma's
// id and asked again through the API; nothing in the body is stored or logged
// (it has the driver's CPF, photo link and Pix key).
//   MACHINE_WEBHOOK_TOKEN: when set, the URL must carry ?t=<token>.
//   MACHINE_WEBHOOK_SIGNATURE=enforce: refuse a Signature-V2 that does not match.
//   Until then the check is only logged, to learn the recipe from real events.
// 200 = handled or nothing to do (Juma blocks a webhook after repeated failures).
export async function POST(request: Request) {
  const config = readMachineConfig();
  if (!config) return reply("disabled");

  const token = process.env.MACHINE_WEBHOOK_TOKEN?.trim();
  if (token && !sameText(new URL(request.url).searchParams.get("t") ?? "", token)) return reply("forbidden", 401);

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return reply("too_large", 413);

  const signature = checkWebhookSignature(raw, request.headers.get("signature-v2"), config.apiKey);
  if (signature === "mismatch" || signature === "missing") {
    console.warn(`juma webhook: signature ${signature}`);
    if (process.env.MACHINE_WEBHOOK_SIGNATURE === "enforce") return reply("bad_signature", 401);
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    console.warn("juma webhook: body is not JSON");
    return reply("ignored");
  }
  const event = parseStatusWebhook(body);
  if (!event) return reply("ignored");

  try {
    const outcome = await handleCourierWebhook(event);
    console.info(`juma webhook ${event.requestId} ${event.statusCode}: ${outcome} (signature ${signature})`);
    return reply(outcome);
  } catch (error) {
    console.error(`juma webhook ${event.requestId}: ${String(error).slice(0, 300)}`);
    // Our side failed (database): let Juma send it again.
    return reply("error", 500);
  }
}
