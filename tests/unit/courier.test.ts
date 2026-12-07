import { describe, expect, it, vi } from "vitest";
import {
  cancelReasonLabel,
  courierBadge,
  courierCost,
  courierHistory,
  customerStage,
  isAccepted,
  latestCall,
  panelLabel,
  parseCustomerCourier,
  stateForStatus,
} from "@/lib/delivery/courier-status";
import {
  cancelDelivery,
  dispatchBody,
  getTrackingLink,
  jumaPhone,
  openDelivery,
  parseCancel,
  parseDetails,
  parseOpen,
  parseStatus,
  parseTrackingLink,
  readPaymentMethod,
  type DispatchInput,
  type MachineConfig,
} from "@/lib/delivery/machine";

const config: MachineConfig = {
  url: "https://api.taximachine.com.br/api/v2/integracao",
  apiKey: "mch_api_test",
  username: "integracao@example.com",
  password: "s3cret",
};

const input: DispatchInput = {
  paymentMethod: "F",
  categoryId: "39792",
  from: { street: "Rua Estiva", number: "200", district: "Universitário" },
  to: { street: "Rua 14 de Julho", number: "1500", district: "Centro", complement: "apto 4", reference: null },
  customer: { name: "Maria", phone: "5567999990001" },
  orderCode: "C67-000123",
  externalId: "C67-000123",
};

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

describe("readPaymentMethod", () => {
  it("accepts only the documented codes", () => {
    expect(readPaymentMethod({ MACHINE_PAYMENT_METHOD: "f" })).toBe("F");
    expect(readPaymentMethod({ MACHINE_PAYMENT_METHOD: "Z" })).toBeNull();
    expect(readPaymentMethod({})).toBeNull();
  });
});

describe("dispatchBody", () => {
  it("nests the start and uses _parada fields", () => {
    expect(dispatchBody(input)).toEqual({
      forma_pagamento: "F",
      categoria_id: 39792,
      partida: { endereco: "Rua Estiva, 200", bairro: "Universitário", cidade: "Campo Grande", estado: "MS" },
      paradas: [
        {
          endereco_parada: "Rua 14 de Julho, 1500",
          bairro_parada: "Centro",
          complemento_parada: "apto 4",
          cidade_parada: "Campo Grande",
          estado_parada: "MS",
          nome_cliente_parada: "Maria",
          telefone_cliente_parada: "67999990001",
          observacao_parada: "Pedido C67-000123",
          id_externo: "C67-000123",
        },
      ],
      retorno: false,
    });
  });

  it("sends the phone in national format", () => {
    expect(jumaPhone("5567999990001")).toBe("67999990001");
    expect(jumaPhone("67999990001")).toBe("67999990001");
  });
});

describe("parseOpen", () => {
  it("opened with id_mch", () => {
    expect(parseOpen(200, { success: true, data: { id_mch: "140" } })).toEqual({ kind: "opened", machineId: "140" });
  });

  it("200 without id_mch is a refusal", () => {
    expect(parseOpen(200, { success: true, data: { erros: ["Sem condutores"] } })).toEqual({
      kind: "refused",
      error: "Sem condutores",
    });
    expect(parseOpen(200, { success: true, data: { mensagens: "Fora da área" } }).kind).toBe("refused");
  });

  it("400 errors", () => {
    expect(parseOpen(400, { success: false, errors: [{ code: 234, message: "fora da área" }] })).toEqual({
      kind: "refused",
      error: "234: fora da área",
    });
    expect(parseOpen(400, { success: false, errors: [{ code: 8, message: "id_externo usado" }] }).kind).toBe("duplicate");
  });

  it("429 waits, 500 or code 0 is uncertain", () => {
    expect(parseOpen(429, { success: false }, 12)).toEqual({ kind: "busy", retryAfter: 12 });
    expect(parseOpen(500, { success: false, errors: [{ code: 0, message: "falha" }] }).kind).toBe("uncertain");
    expect(parseOpen(400, { success: false, errors: [{ code: 0, message: "falha" }] }).kind).toBe("uncertain");
  });

  it("timeout is uncertain and the request goes to POST /entregas", async () => {
    const timeout = vi.fn().mockRejectedValue(Object.assign(new Error("t"), { name: "TimeoutError" }));
    expect(await openDelivery(config, input, timeout)).toEqual({ kind: "uncertain", error: "timeout" });

    const ok = vi.fn().mockResolvedValue(reply(200, { success: true, data: { id_mch: "141" } }));
    expect(await openDelivery(config, input, ok)).toEqual({ kind: "opened", machineId: "141" });
    const [url, init] = ok.mock.calls[0];
    expect(url).toBe(`${config.url}/entregas`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body).paradas[0].id_externo).toBe("C67-000123");
  });

  it("reads Retry-After on 429", async () => {
    const busy = vi.fn().mockResolvedValue(reply(429, { success: false }, { "Retry-After": "30" }));
    expect(await openDelivery(config, input, busy)).toEqual({ kind: "busy", retryAfter: 30 });
  });
});

describe("parseStatus", () => {
  it("reads status and fase", () => {
    expect(parseStatus(200, { success: true, data: { status: "A", fase: "a_caminho" } })).toEqual({
      ok: true,
      status: "A",
      phase: "a_caminho",
    });
    expect(parseStatus(200, { success: true, data: { status: "G" } })).toEqual({ ok: true, status: "G", phase: null });
    expect(parseStatus(404, { success: false, errors: [{ code: 25, message: "não encontrada" }] }).ok).toBe(false);
    expect(parseStatus(200, { success: true, data: { status: "<script>" } }).ok).toBe(false);
  });
});

describe("parseDetails", () => {
  const body = {
    success: true,
    data: {
      request_id: 140,
      driver: {
        id: 9,
        name: "Carlos",
        phone: "(67) 99999-8888",
        cpf: "12345678900",
        vehicle_plate: "ABC1D23",
        vehicle_model: "CG 160",
      },
      progress: { accepted_at: "2026-12-07T15:02:00-03:00", estimated_value: 12.4 },
      finished: { finished_at: "2026-12-07T15:40:00-03:00", final_value: 13.1, traveled_distance_km: 4.236 },
      stops: [{ comprovante: { url: "https://temp/photo.jpg" } }],
    },
  };

  it("keeps the driver without the CPF and converts values to cents", () => {
    const details = parseDetails(200, body);
    expect(details).toMatchObject({
      ok: true,
      driver: { name: "Carlos", phone: "(67) 99999-8888", plate: "ABC1D23", model: "CG 160" },
      estimatedCents: 1240,
      finalCents: 1310,
      finalKm: 4.24,
      acceptedAt: "2026-12-07T18:02:00.000Z",
    });
    expect(JSON.stringify(details)).not.toContain("12345678900");
    expect(JSON.stringify(details)).not.toContain("photo.jpg");
  });

  it("reads the situation from the details (empresa login, D15)", () => {
    expect(parseDetails(200, { success: true, data: { short_code: "E", full_code: "ACCEPTED", progress: {} } })).toMatchObject({ status: "E" });
    expect(parseDetails(200, { success: true, data: { full_code: "ACCEPTED", progress: {} } })).toMatchObject({ status: "A" });
    expect(parseDetails(200, { success: true, data: { full_code: "DISTRIBUTING", progress: {} } })).toMatchObject({ status: "D" });
    expect(parseDetails(200, { success: true, data: { short_code: "<b>", full_code: "FINISHED", progress: {} } })).toMatchObject({ status: "F" });
    // No code: falls back on what the details carry.
    expect(parseDetails(200, body)).toMatchObject({ status: "F" });
    expect(parseDetails(200, { success: true, data: { progress: {}, driver: { name: "Ana" } } })).toMatchObject({ status: "A" });
    expect(parseDetails(200, { success: true, data: { progress: {} } })).toMatchObject({ status: null });
  });

  it("reads who cancelled", () => {
    const cancelled = parseDetails(200, {
      success: true,
      data: { progress: {}, cancellation: [{ cancelled_at: "2026-12-07T15:05:00Z", cancelled_reason: "Outros", cancelled_by_name: "DRIVER" }] },
    });
    expect(cancelled).toMatchObject({ ok: true, driver: null, cancellation: { by: "entregador", reason: "Outros" } });
  });
});

describe("tracking link and cancel", () => {
  it("takes the first stop's https link", () => {
    expect(
      parseTrackingLink(200, {
        success: true,
        data: [{ parada_id: "46868", link_rastreio: "https://link-rastreio/pedido/rastreio/fd15b167", codigo_confirmacao: null }],
      }),
    ).toBe("https://link-rastreio/pedido/rastreio/fd15b167");
    expect(parseTrackingLink(200, { success: true, data: [{ link_rastreio: "javascript:alert(1)" }] })).toBeNull();
    expect(parseTrackingLink(200, { success: true })).toBeNull();
  });

  it("calls the documented paths", async () => {
    const links = vi.fn().mockResolvedValue(reply(200, { success: true, data: [{ link_rastreio: "https://x/y" }] }));
    expect(await getTrackingLink(config, "140", links)).toBe("https://x/y");
    expect(links.mock.calls[0][0]).toBe(`${config.url}/entregas/140/links-rastreio`);

    const cancel = vi.fn().mockResolvedValue(reply(200, { success: true, message: "Entrega cancelada com sucesso" }));
    expect(await cancelDelivery(config, "140", 10, cancel)).toEqual({ ok: true });
    expect(cancel.mock.calls[0][0]).toBe(`${config.url}/entregas/140/cancelar`);
    expect(JSON.parse(cancel.mock.calls[0][1].body)).toEqual({ motivo_id: 10 });
  });

  it("reads the cancel error code", () => {
    expect(parseCancel(400, { success: false, errors: [{ code: 151, message: "já finalizada" }] })).toEqual({
      ok: false,
      code: "151",
      error: "151: já finalizada",
    });
  });
});

describe("courier status", () => {
  it("maps Juma status to our state", () => {
    expect(stateForStatus("F")).toBe("finalizada");
    expect(stateForStatus("C")).toBe("cancelada");
    expect(stateForStatus("N")).toBe("nao_atendida");
    for (const status of ["L", "R", "D", "T", "G", "P", "A", "AC", "AP", "S", "E", "U", "XX"]) {
      expect(stateForStatus(status)).toBe("ativa");
    }
  });

  // Same table as courier_stage() in the migration.
  it("customer stage mirrors the database", () => {
    expect(customerStage("G")).toBe("procurando");
    expect(customerStage("T")).toBe("procurando");
    expect(customerStage("A")).toBe("a_caminho_loja");
    expect(customerStage("AP")).toBe("a_caminho_loja");
    expect(customerStage("S")).toBe("a_caminho_loja");
    expect(customerStage("AC")).toBe("saiu");
    expect(customerStage("E")).toBe("saiu");
    expect(customerStage("F")).toBe("entregue");
    expect(customerStage("C")).toBeNull();
    expect(customerStage("N")).toBeNull();
    expect(customerStage("XX")).toBe("procurando");
  });

  it("panel labels follow the spec table", () => {
    expect(panelLabel("G", null)).toBe("Procurando entregador");
    expect(panelLabel("A", "a_caminho")).toBe("Entregador a caminho da loja");
    expect(panelLabel("A", "no_local")).toBe("Entregador na loja");
    expect(panelLabel("E", null)).toBe("Saiu para entrega");
    expect(panelLabel("S", null)).toBe("Entregador em espera");
    expect(panelLabel("N", null)).toBe("Nenhum entregador aceitou");
    expect(panelLabel("U", null)).toBe("Agrupada pela Juma");
    expect(panelLabel("ZZ", null)).toBe("Situação desconhecida (ZZ)");
  });

  it("badges and cancel reasons", () => {
    expect(courierBadge(null).label).toBe("Sem entregador");
    expect(courierBadge({ state: "ativa", juma_status: "E" }).label).toBe("Saiu para entrega");
    expect(courierBadge({ state: "incerta", juma_status: null }).tone).toBe("red");
    expect(isAccepted("A")).toBe(true);
    expect(isAccepted("G")).toBe(false);
    expect(cancelReasonLabel(10)).toBe("Outros casos");
    expect(cancelReasonLabel(34)).toBe("Preciso alterar o endereço");
    expect(cancelReasonLabel(1)).toBeNull();
  });
});

describe("courier history (T8)", () => {
  const base = {
    attempt: 1,
    state: "ativa" as const,
    requested_at: "2026-12-07T15:00:00Z",
    requested_by_name: "Ana",
    accepted_at: null,
    driver_name: null,
    finished_at: null,
    cancelled_at: null,
    cancelled_by: null,
    cancelled_by_name: null,
    cancel_reason: null,
    error: null,
    updated_at: "2026-12-07T15:01:00Z",
  };

  it("lists call, acceptance and finish", () => {
    const entries = courierHistory({
      ...base,
      state: "finalizada",
      accepted_at: "2026-12-07T15:03:00Z",
      driver_name: "João",
      finished_at: "2026-12-07T15:40:00Z",
    });
    expect(entries.map((entry) => entry.text)).toEqual([
      "Entregador chamado na Juma · Ana",
      "Entregador aceitou · João",
      "Juma finalizou a entrega",
    ]);
  });

  it("names who cancelled and why", () => {
    const byStaff = courierHistory({
      ...base,
      attempt: 2,
      state: "cancelada",
      cancelled_at: "2026-12-07T15:05:00Z",
      cancelled_by: "loja",
      cancelled_by_name: "Bia",
      cancel_reason: "Outro motivo",
    });
    expect(byStaff[0].text).toBe("Entregador chamado na Juma (tentativa 2) · Ana");
    expect(byStaff[1].text).toBe("Entregador cancelado · Bia · Outro motivo");

    const byDriver = courierHistory({ ...base, state: "cancelada", cancelled_at: "2026-12-07T15:05:00Z", cancelled_by: "entregador" });
    expect(byDriver[1].text).toBe("Entregador cancelado pelo entregador");
  });

  it("flags calls to check at Juma", () => {
    const entries = courierHistory({
      ...base,
      state: "conferir",
      cancelled_at: "2026-12-07T15:05:00Z",
      cancelled_by_name: "Bia",
      error: "sem resposta",
    });
    expect(entries.map((entry) => entry.text)).toEqual([
      "Entregador chamado na Juma · Ana",
      "Cancelamento do entregador pedido · Bia",
      "Conferir no sistema da Juma · sem resposta",
    ]);
    expect(courierHistory({ ...base, state: "nao_atendida" })[1].text).toBe("Nenhum entregador aceitou");
    expect(courierHistory({ ...base, state: "recusada", error: "fora da área" })[1].text).toBe("Juma recusou a chamada · fora da área");
  });

  it("picks the latest attempt", () => {
    expect(latestCall([])).toBeNull();
    expect(latestCall([{ attempt: 1 }, { attempt: 3 }, { attempt: 2 }])).toEqual({ attempt: 3 });
  });
});

describe("customer courier (T9, D11)", () => {
  it("keeps the stage and an https tracking link", () => {
    expect(
      parseCustomerCourier({ stage: "saiu", tracking_url: "https://rastreio.example/abc", updated_at: "2026-12-07T15:00:00Z" }),
    ).toEqual({ stage: "saiu", trackingUrl: "https://rastreio.example/abc", updatedAt: "2026-12-07T15:00:00Z" });
  });

  it("drops links that are not https and the link once delivered", () => {
    expect(parseCustomerCourier({ stage: "saiu", tracking_url: "javascript:alert(1)", updated_at: "x" })?.trackingUrl).toBeNull();
    expect(parseCustomerCourier({ stage: "saiu", tracking_url: "http://a.example", updated_at: "x" })?.trackingUrl).toBeNull();
    expect(parseCustomerCourier({ stage: "entregue", tracking_url: "https://a.example", updated_at: "x" })?.trackingUrl).toBeNull();
  });

  it("treats anything else as no courier", () => {
    expect(parseCustomerCourier(null)).toBeNull();
    expect(parseCustomerCourier({ stage: "cancelada", tracking_url: null, updated_at: "x" })).toBeNull();
    expect(parseCustomerCourier({ stage: "saiu", tracking_url: null })).toBeNull();
  });
});

describe("courier cost (T10, P2)", () => {
  it("compares the fee charged with Juma's final value of the latest finished call", () => {
    const calls = [
      { attempt: 1, state: "cancelada" as const, final_cents: null },
      { attempt: 2, state: "finalizada" as const, final_cents: 1310 },
    ];
    expect(courierCost(1240, calls)).toEqual({ jumaCents: 1310, chargedCents: 1240, differenceCents: -70 });
    expect(courierCost(null, calls)).toEqual({ jumaCents: 1310, chargedCents: null, differenceCents: null });
  });

  it("has nothing without a finished call with a final value", () => {
    expect(courierCost(1240, [])).toBeNull();
    expect(courierCost(1240, [{ attempt: 1, state: "ativa", final_cents: null }])).toBeNull();
    expect(courierCost(1240, [{ attempt: 1, state: "finalizada", final_cents: null }])).toBeNull();
  });
});
