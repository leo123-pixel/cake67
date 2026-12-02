import { describe, expect, it, vi } from "vitest";
import { formatCep, lookupCep, normalizeCep, readViaCep } from "@/lib/cep";
import { settingsSchema } from "@/lib/validators/settings";
import { splitCheckoutSchema } from "@/lib/validators/order";

describe("CEP (stage 14)", () => {
  it("normalizes and formats", () => {
    expect(normalizeCep("79002-170")).toBe("79002170");
    expect(normalizeCep(" 79.002-170 ")).toBe("79002170");
    expect(normalizeCep("7900217")).toBeNull();
    expect(formatCep("79002170")).toBe("79002-170");
  });

  it("reads street and district in Campo Grande", () => {
    const result = readViaCep("79002170", {
      logradouro: "Avenida Afonso Pena",
      bairro: "Centro",
      localidade: "Campo Grande",
      uf: "MS",
    });
    expect(result).toEqual({
      ok: true,
      cep: "79002-170",
      street: "Avenida Afonso Pena",
      district: "Centro",
    });
  });

  it("refuses other cities, unknown CEPs and odd answers", () => {
    expect(readViaCep("78000000", { localidade: "Cuiabá", uf: "MT" })).toEqual({
      ok: false,
      reason: "outside",
    });
    expect(readViaCep("79000000", { localidade: "Campo Grande", uf: "PB" })).toEqual({ ok: false, reason: "outside" });
    expect(readViaCep("79999999", { erro: "true" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(readViaCep("79999999", null)).toEqual({
      ok: false,
      reason: "failed",
    });
  });

  it("keeps a city-wide CEP with blank street", () => {
    expect(
      readViaCep("79000000", {
        logradouro: "",
        bairro: "",
        localidade: "Campo Grande",
        uf: "ms",
      }),
    ).toEqual({
      ok: true,
      cep: "79000-000",
      street: "",
      district: "",
    });
  });

  it("looks up through the fetcher and survives failures", async () => {
    const ok = vi.fn(async () =>
      Response.json({
        logradouro: "Rua X",
        bairro: "Y",
        localidade: "Campo Grande",
        uf: "MS",
      }),
    );
    await expect(lookupCep("79002-170", ok as unknown as typeof fetch)).resolves.toMatchObject({ ok: true, street: "Rua X" });
    expect(ok).toHaveBeenCalledWith("https://viacep.com.br/ws/79002170/json/", expect.anything());

    const never = vi.fn();
    await expect(lookupCep("123", never as unknown as typeof fetch)).resolves.toEqual({ ok: false, reason: "invalid" });
    expect(never).not.toHaveBeenCalled();

    const down = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(lookupCep("79002170", down as unknown as typeof fetch)).resolves.toEqual({ ok: false, reason: "failed" });
    const bad = vi.fn(async () => new Response("", { status: 500 }));
    await expect(lookupCep("79002170", bad as unknown as typeof fetch)).resolves.toEqual({ ok: false, reason: "failed" });
  });
});

describe("splitCheckoutSchema", () => {
  const base = { name: " Carla ", whatsapp: "(67) 99999-8888", privacy: "on" };
  const address = {
    delivery_street: "Rua A",
    delivery_number: "10",
    delivery_district: "Centro",
  };

  it("takes both parts with pickup and no address", () => {
    const parsed = splitCheckoutSchema.parse({
      ...base,
      ready_fulfillment: "retirada",
      made_fulfillment: "retirada",
      made_scheduled_for: "2026-12-05T15:00:00-04:00",
      ...address,
    });
    expect(parsed.customer).toMatchObject({
      name: "Carla",
      whatsapp: "5567999998888",
    });
    expect(parsed.address).toBeUndefined();
    expect(parsed.readyFulfillment).toBe("retirada");
    expect(parsed.madeFulfillment).toBe("retirada");
    expect(parsed.madeScheduledFor).toBe("2026-12-05T15:00:00-04:00");
  });

  it("asks for the address when either part is delivered", () => {
    const result = splitCheckoutSchema.safeParse({
      ...base,
      ready_fulfillment: "retirada",
      made_fulfillment: "entrega",
    });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((issue) => issue.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["delivery_street", "delivery_number"]));

    const parsed = splitCheckoutSchema.parse({
      ...base,
      ready_fulfillment: "entrega",
      ...address,
    });
    expect(parsed.address).toMatchObject({
      delivery_street: "Rua A",
      delivery_number: "10",
    });
    expect(parsed.customer).toMatchObject({ delivery_street: "Rua A" });
    expect(parsed.madeFulfillment).toBeUndefined();
  });

  it("drops an empty date", () => {
    const parsed = splitCheckoutSchema.parse({
      ...base,
      ready_fulfillment: "retirada",
      made_scheduled_for: "",
    });
    expect(parsed.madeScheduledFor).toBeUndefined();
  });
});

describe("settingsSchema own delivery", () => {
  const base = {
    reservation_minutes: "120",
    order_whatsapp_template: "Pedido {codigo}\n{itens}",
    confirmation_whatsapp_template: "Pedido {codigo} {link}",
    privacy_text: "",
    own_delivery_store_id: "",
    own_delivery_base_km: "4",
    own_delivery_base_cents: "20,00",
    own_delivery_km_cents: "5",
    own_delivery_max_km: "7",
  };

  it("parses the fee table", () => {
    const result = settingsSchema.safeParse(base);
    if (!result.success) throw new Error(JSON.stringify(result.error.issues));
    expect(result.data).toMatchObject({
      own_delivery_store_id: null,
      own_delivery_base_km: 4,
      own_delivery_base_cents: 2000,
      own_delivery_km_cents: 500,
      own_delivery_max_km: 7,
    });
    expect(settingsSchema.parse({ ...base, own_delivery_base_km: "4,55" }).own_delivery_base_km).toBe(4.6);
  });

  it("refuses a limit below the fixed distance and bad distances", () => {
    const below = settingsSchema.safeParse({
      ...base,
      own_delivery_max_km: "3",
    });
    expect(below.error?.issues.map((issue) => issue.path.join("."))).toContain("own_delivery_max_km");
    expect(settingsSchema.safeParse({ ...base, own_delivery_base_km: "0" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...base, own_delivery_max_km: "abc" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...base, own_delivery_km_cents: "x" }).success).toBe(false);
  });
});
