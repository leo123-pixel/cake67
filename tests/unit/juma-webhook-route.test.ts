import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const handle = vi.fn();
vi.mock("@/lib/delivery/courier", () => ({ handleCourierWebhook: (...args: unknown[]) => handle(...args) }));

const { POST } = await import("@/app/api/webhooks/juma/route");

const ENV = {
  MACHINE_API_URL: "https://api.taximachine.com.br/api/v2/integracao",
  MACHINE_API_KEY: "mch_api_test",
  MACHINE_USERNAME: "integracao@example.com",
  MACHINE_PASSWORD: "s3cret",
};

const body = JSON.stringify({ request_id: "140", status_code: "A", source_event_id: "s1", driver: { cpf: "000" } });
const sign = (message: string) => createHmac("sha512", ENV.MACHINE_API_KEY).update(message, "utf8").digest("hex");

function post(text: string, { query = "", signature }: { query?: string; signature?: string } = {}) {
  return POST(
    new Request(`https://cake67.example/api/webhooks/juma${query}`, {
      method: "POST",
      body: text,
      headers: signature ? { "Signature-V2": signature } : {},
    }),
  );
}

describe("POST /api/webhooks/juma", () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    vi.stubEnv("MACHINE_WEBHOOK_TOKEN", "");
    vi.stubEnv("MACHINE_WEBHOOK_SIGNATURE", "");
    handle.mockReset().mockResolvedValue("refreshed");
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("refreshes the call and never logs the body", async () => {
    const res = await post(body, { signature: sign(body) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, outcome: "refreshed" });
    expect(handle).toHaveBeenCalledWith({ requestId: "140", statusCode: "A", sourceEventId: "s1", willReopen: null });
    const logged = vi.mocked(console.info).mock.calls.flat().join(" ");
    expect(logged).toContain("signature raw");
    expect(logged).not.toContain("cpf");
  });

  it("does nothing while Juma is not configured", async () => {
    vi.stubEnv("MACHINE_API_KEY", "");
    const res = await post(body);
    expect(await res.json()).toEqual({ ok: true, outcome: "disabled" });
    expect(handle).not.toHaveBeenCalled();
  });

  it("requires the URL token when one is set", async () => {
    vi.stubEnv("MACHINE_WEBHOOK_TOKEN", "tok123");
    expect((await post(body)).status).toBe(401);
    expect((await post(body, { query: "?t=wrong" })).status).toBe(401);
    expect((await post(body, { query: "?t=tok123" })).status).toBe(200);
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it("only logs a bad signature until enforcement is on", async () => {
    expect((await post(body, { signature: "abc" })).status).toBe(200);
    expect(console.warn).toHaveBeenCalledWith("juma webhook: signature mismatch");

    vi.stubEnv("MACHINE_WEBHOOK_SIGNATURE", "enforce");
    expect((await post(body, { signature: "abc" })).status).toBe(401);
    expect((await post(body)).status).toBe(401);
    expect((await post(body, { signature: sign(body) })).status).toBe(200);
    expect(handle).toHaveBeenCalledTimes(2);
  });

  it("ignores other payloads and oversized bodies", async () => {
    expect(await (await post("not json")).json()).toEqual({ ok: true, outcome: "ignored" });
    expect(await (await post(JSON.stringify({ request_id: "140", lat: 1 }))).json()).toEqual({ ok: true, outcome: "ignored" });
    expect((await post("x".repeat(70_000))).status).toBe(413);
    expect(handle).not.toHaveBeenCalled();
  });

  it("asks Juma to retry when the database fails", async () => {
    handle.mockRejectedValueOnce(new Error("db down"));
    expect((await post(body)).status).toBe(500);
  });
});
