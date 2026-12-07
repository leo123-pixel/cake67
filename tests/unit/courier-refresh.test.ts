import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Stage 15, D15: the Cake 67 login is an "empresa" user, and Juma answers
// GET /status with code 67 for it. The refresh reads the details instead.
vi.mock("server-only", () => ({}));

const call = {
  id: "call-1",
  state: "ativa",
  machine_id: "802217135",
  checked_at: null,
  juma_status: null,
  driver_name: null,
  tracking_url: null,
};
const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: call, error: null }) };
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => chain, rpc }) }));

const { refreshCourierCall } = await import("@/lib/delivery/courier");

const ENV = {
  MACHINE_API_URL: "https://api.taximachine.com.br/api/v2/integracao",
  MACHINE_API_KEY: "mch_api_test",
  MACHINE_USERNAME: "integracao@example.com",
  MACHINE_PASSWORD: "s3cret",
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

const refused67 = reply(400, { success: false, errors: [{ code: 67, message: "O usuário informado não pode realizar essa operação." }] });

function patchSent(): Record<string, unknown> {
  return rpc.mock.calls.at(-1)?.[1].p_patch;
}

beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
  rpc.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("refresh with an empresa login", () => {
  it("takes the situation and the driver from the details when /status says 67", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/status")) return refused67.clone();
      if (url.endsWith("/detalhes"))
        return reply(200, {
          success: true,
          data: {
            short_code: "A",
            full_code: "ACCEPTED",
            driver: { name: "Carlos", phone: "(67) 99999-8888", cpf: "12345678900", vehicle_plate: "ABC1D23", vehicle_model: "CG 160" },
            progress: { accepted_at: "2026-12-07T23:05:00+00:00", estimated_value: 12.4 },
          },
        });
      if (url.endsWith("/links-rastreio")) return reply(200, { success: true, data: [{ link_rastreio: "https://track.example/x" }] });
      return reply(404, {});
    });
    vi.stubGlobal("fetch", fetchMock);

    await refreshCourierCall("call-1", { force: true });

    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls.filter((url) => url.endsWith("/detalhes"))).toHaveLength(1);
    expect(patchSent()).toMatchObject({
      juma_status: "A",
      juma_phase: null,
      error: null,
      driver_name: "Carlos",
      driver_phone: "(67) 99999-8888",
      vehicle_plate: "ABC1D23",
      accepted_at: "2026-12-07T23:05:00.000Z",
      estimated_cents: 1240,
      tracking_url: "https://track.example/x",
    });
    expect(JSON.stringify(patchSent())).not.toContain("12345678900");
  });

  it("closes the call when the details say it was delivered", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/status")
          ? refused67.clone()
          : reply(200, { success: true, data: { full_code: "FINISHED", progress: {}, finished: { finished_at: "2026-12-07T23:40:00Z", final_value: 13.1 } } }),
      ),
    );
    await refreshCourierCall("call-1", { force: true });
    expect(patchSent()).toMatchObject({ juma_status: "F", state: "finalizada", final_cents: 1310 });
  });

  it("records the error when the details fail too", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.endsWith("/status") ? refused67.clone() : reply(404, { success: false, errors: [{ code: 25, message: "não encontrada" }] }))),
    );
    await refreshCourierCall("call-1", { force: true });
    expect(patchSent()).toMatchObject({ error: "situação: 25: não encontrada" });
    expect(patchSent()).not.toHaveProperty("juma_status");
  });

  it("does not read the details for other /status errors", async () => {
    const fetchMock = vi.fn(async () => reply(500, {}));
    vi.stubGlobal("fetch", fetchMock);
    await refreshCourierCall("call-1", { force: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(patchSent()).toMatchObject({ error: "situação: HTTP 500" });
  });
});
