import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { driverCancelReopens, REOPEN_GRACE_MS } from "@/lib/delivery/courier-status";
import {
  checkWebhookSignature,
  deleteWebhook,
  getWebhookStatus,
  listCompanies,
  listWebhooks,
  parseCompanies,
  parseStatusWebhook,
  parseWebhookList,
  registerStatusWebhook,
  type MachineConfig,
} from "@/lib/delivery/machine";

const config: MachineConfig = {
  url: "https://api.taximachine.com.br/api/v2/integracao",
  apiKey: "mch_api_test",
  username: "integracao@example.com",
  password: "s3cret",
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

// Shape from /pages/v2/entregas/webhooks/sobre.md (status webhook).
const event = {
  datetime: "2026-12-07T15:04:05-04:00",
  event_id: "evt-2",
  source_event_id: "src-1",
  request_id: "140",
  status_code: "C",
  status_label: "Cancelada",
  stop_id: null,
  will_reopen: true,
  driver: { driver_id: "9", name: "João", phone: "67999990000", cpf: "00000000000", pix_key: "x" },
};

describe("parseStatusWebhook", () => {
  it("keeps only what the panel needs", () => {
    expect(parseStatusWebhook(event)).toEqual({ requestId: "140", statusCode: "C", sourceEventId: "src-1", willReopen: true });
    expect(parseStatusWebhook({ ...event, request_id: 140, will_reopen: undefined, source_event_id: undefined })).toEqual({
      requestId: "140",
      statusCode: "C",
      sourceEventId: null,
      willReopen: null,
    });
  });

  it("ignores anything that is not a status event", () => {
    expect(parseStatusWebhook(null)).toBeNull();
    expect(parseStatusWebhook([event])).toBeNull();
    expect(parseStatusWebhook({ ...event, request_id: "abc" })).toBeNull();
    expect(parseStatusWebhook({ ...event, request_id: "1".repeat(21) })).toBeNull();
    expect(parseStatusWebhook({ ...event, status_code: "cancelada" })).toBeNull();
    // Position webhook: no status_code.
    expect(parseStatusWebhook({ request_id: "140", lat: -20.4, lng: -54.6 })).toBeNull();
  });
});

describe("checkWebhookSignature", () => {
  const sign = (message: string) => createHmac("sha512", config.apiKey).update(message, "utf8").digest("hex");
  const raw = '{ "request_id": "140", "status_code": "A" }';

  it("matches the raw body", () => {
    expect(checkWebhookSignature(raw, sign(raw), config.apiKey)).toBe("raw");
    expect(checkWebhookSignature(raw, ` ${sign(raw).toUpperCase()} `, config.apiKey)).toBe("raw");
  });

  it("matches the re-serialized body", () => {
    expect(checkWebhookSignature(raw, sign(JSON.stringify(JSON.parse(raw))), config.apiKey)).toBe("reserialized");
  });

  it("reports a mismatch or a missing header", () => {
    expect(checkWebhookSignature(raw, sign(raw + " "), config.apiKey)).toBe("mismatch");
    expect(checkWebhookSignature(raw, "abc", config.apiKey)).toBe("mismatch");
    expect(checkWebhookSignature("not json", sign("other"), config.apiKey)).toBe("mismatch");
    expect(checkWebhookSignature(raw, null, config.apiKey)).toBe("missing");
    expect(checkWebhookSignature(raw, "", config.apiKey)).toBe("missing");
  });
});

describe("driverCancelReopens", () => {
  const now = Date.parse("2026-12-07T15:10:00Z");
  const recent = new Date(now - 60_000).toISOString();
  const old = new Date(now - REOPEN_GRACE_MS - 1).toISOString();

  it("trusts will_reopen when Juma sends it", () => {
    expect(driverCancelReopens({ reopen: true, cancelledBy: "loja", cancelledAt: old, now })).toBe(true);
    expect(driverCancelReopens({ reopen: false, cancelledBy: "entregador", cancelledAt: recent, now })).toBe(false);
  });

  it("waits a few minutes after a driver cancel", () => {
    expect(driverCancelReopens({ reopen: null, cancelledBy: "entregador", cancelledAt: recent, now })).toBe(true);
    expect(driverCancelReopens({ reopen: undefined, cancelledBy: "entregador", cancelledAt: old, now })).toBe(false);
    expect(driverCancelReopens({ reopen: null, cancelledBy: "entregador", cancelledAt: null, now })).toBe(false);
    expect(driverCancelReopens({ reopen: null, cancelledBy: "entregador", cancelledAt: "ontem", now })).toBe(false);
  });

  it("closes a cancel by the store or by Juma", () => {
    expect(driverCancelReopens({ reopen: null, cancelledBy: "loja", cancelledAt: recent, now })).toBe(false);
    expect(driverCancelReopens({ reopen: null, cancelledBy: "juma", cancelledAt: recent, now })).toBe(false);
    expect(driverCancelReopens({ reopen: null, cancelledBy: null, cancelledAt: recent, now })).toBe(false);
  });
});

describe("webhook registration", () => {
  it("reads the list", () => {
    expect(
      parseWebhookList(200, {
        success: true,
        data: { webhooks: [{ id: 12, tipo: "status", responsavel: "solicitante", url: "https://x/api" }, { id: "13", tipo: "posicao", url: "https://y" }] },
      }),
    ).toEqual({
      ok: true,
      value: [
        { id: "12", type: "status", url: "https://x/api", responsible: "solicitante" },
        { id: "13", type: "posicao", url: "https://y", responsible: null },
      ],
    });
    expect(parseWebhookList(200, { success: true, data: {} })).toEqual({ ok: true, value: [] });
    expect(parseWebhookList(401, { success: false, errors: [{ code: 1, message: "não autorizado" }] }).ok).toBe(false);
  });

  it("posts the status webhook", async () => {
    const post = vi.fn().mockResolvedValue(reply(200, { success: true, message: "Webhook cadastrado" }));
    expect(await registerStatusWebhook(config, "https://cake67.com.br/api/webhooks/juma?t=abc", null, post)).toEqual({
      ok: true,
      value: "Webhook cadastrado",
    });
    expect(post.mock.calls[0][0]).toBe(`${config.url}/webhooks`);
    expect(post.mock.calls[0][1].method).toBe("POST");
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ tipo: "status", url: "https://cake67.com.br/api/webhooks/juma?t=abc" });

    await registerStatusWebhook(config, "https://x/y", "solicitante", post);
    expect(JSON.parse(post.mock.calls[1][1].body)).toEqual({ tipo: "status", url: "https://x/y", responsavel: "solicitante" });
  });

  it("refuses http and reports Juma's error", async () => {
    const never = vi.fn();
    expect(await registerStatusWebhook(config, "http://x/y", null, never)).toEqual({ ok: false, error: "a URL precisa ser https" });
    expect(never).not.toHaveBeenCalled();

    const full = vi.fn().mockResolvedValue(reply(400, { success: false, errors: [{ code: 101, message: "limite atingido" }] }));
    const result = await registerStatusWebhook(config, "https://x/y", null, full);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("101");
  });

  it("calls the documented paths", async () => {
    const list = vi.fn().mockResolvedValue(reply(200, { success: true, data: { webhooks: [] } }));
    expect(await listWebhooks(config, list)).toEqual({ ok: true, value: [] });
    expect(list.mock.calls[0][0]).toBe(`${config.url}/webhooks`);

    const status = vi.fn().mockResolvedValue(reply(200, { success: true, data: { situacao: "ativo" } }));
    expect(await getWebhookStatus(config, "12", status)).toEqual({ ok: true, value: { situacao: "ativo" } });
    expect(status.mock.calls[0][0]).toBe(`${config.url}/webhooks/12/status`);

    const remove = vi.fn().mockResolvedValue(reply(200, { success: true, message: "removido" }));
    expect(await deleteWebhook(config, "12", remove)).toEqual({ ok: true, value: "removido" });
    expect(remove.mock.calls[0][0]).toBe(`${config.url}/webhooks/12`);
    expect(remove.mock.calls[0][1].method).toBe("DELETE");

    expect(await deleteWebhook(config, "../entregas", remove)).toEqual({ ok: false, error: "id inválido" });
  });
});

describe("company payment methods (juma:check -- empresa)", () => {
  it("reads the company and its enabled payment methods", () => {
    expect(
      parseCompanies(200, {
        success: true,
        data: [{ id: "719", nome: "Cake 67", status_empresa: "A", tipos_pagamento: ["b", "C"], telefone: "(67) 0000-0000" }],
      }),
    ).toEqual({ ok: true, value: [{ id: "719", name: "Cake 67", status: "A", paymentMethods: ["B", "C"] }] });
    // No companies on the page: Juma leaves `data` out.
    expect(parseCompanies(200, { success: true })).toEqual({ ok: true, value: [] });
    expect(parseCompanies(400, { success: false, errors: [{ code: 68, message: "sem permissão" }] })).toEqual({
      ok: false,
      error: "68: sem permissão",
    });
  });

  it("calls the documented path", async () => {
    const get = vi.fn().mockResolvedValue(reply(200, { success: true, data: [{ id: 1, nome: "Cake 67", tipos_pagamento: ["F"] }] }));
    expect(await listCompanies(config, get)).toEqual({
      ok: true,
      value: [{ id: "1", name: "Cake 67", status: null, paymentMethods: ["F"] }],
    });
    expect(get.mock.calls[0][0]).toBe(`${config.url}/empresas?limite=100`);
    expect(get.mock.calls[0][1].method).toBe("GET");
  });
});
