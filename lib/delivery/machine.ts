// Juma Entregas runs on the Machine platform (API v2, "Entregas"):
// https://docs.machine.global/llms.txt. Every call needs the api-key header
// and Basic auth with the login of a "Gestor" user of the Cake 67 company.
// This file has no secrets of its own and no "server-only" import so the
// pure helpers can be unit tested; the env is read only on the server.
import { createHmac, timingSafeEqual } from "node:crypto";

export type MachineConfig = { url: string; apiKey: string; username: string; password: string };

export type DeliveryAddress = { street: string; number: string; district: string };

export type Category = { id: string; name: string };

export type EstimateResult =
  | { ok: true; feeCents: number; km: number | null; minutes: number | null }
  | { ok: false; error: string };

export type CategoriesResult = { ok: true; categories: Category[] } | { ok: false; error: string };

// Deliveries are only in Campo Grande - MS (spec 11, out of scope otherwise).
export const CITY = "Campo Grande";
export const STATE = "MS";
// Center of Campo Grande, to list the categories of the central that serves it.
export const CITY_CENTER = { lat: -20.4697, lng: -54.6201 };

export const TIMEOUT_MS = 8000;
// Above this the estimate is treated as an error (spec 11, edge cases).
export const MAX_FEE_CENTS = 30000;

type Env = Record<string, string | undefined>;

// Null when any variable is missing: delivery then falls back to "a combinar".
export function readMachineConfig(env: Env = process.env): MachineConfig | null {
  const url = env.MACHINE_API_URL?.trim().replace(/\/+$/, "");
  const apiKey = env.MACHINE_API_KEY?.trim();
  const username = env.MACHINE_USERNAME?.trim();
  const password = env.MACHINE_PASSWORD;
  if (!url || !/^https:\/\//.test(url) || !apiKey || !username || !password) return null;
  return { url, apiKey, username, password };
}

export function machineHeaders(config: MachineConfig): Record<string, string> {
  const basic = Buffer.from(`${config.username}:${config.password}`, "utf8").toString("base64");
  return {
    "api-key": config.apiKey,
    Authorization: `Basic ${basic}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

export function estimateBody(from: DeliveryAddress, to: DeliveryAddress, categoryId: string) {
  return {
    endereco_partida: `${from.street}, ${from.number}`,
    bairro_partida: from.district,
    cidade_partida: CITY,
    estado_partida: STATE,
    endereco_desejado: `${to.street}, ${to.number}`,
    bairro_desejado: to.district,
    cidade_desejado: CITY,
    estado_desejado: STATE,
    categoria_id: Number(categoryId),
  };
}

// Stage 15: forma_pagamento of the ride (D5). The company pays Juma, so the
// code comes from the server, never from the browser; without it the panel
// keeps "Chamar entregador" disabled.
export const PAYMENT_METHODS = ["D", "B", "C", "X", "P", "H", "F", "R"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function readPaymentMethod(env: Env = process.env): PaymentMethod | null {
  const value = env.MACHINE_PAYMENT_METHOD?.trim().toUpperCase();
  return (PAYMENT_METHODS as readonly string[]).includes(value ?? "") ? (value as PaymentMethod) : null;
}

function describeErrors(body: unknown, status: number): string {
  const errors = (body as { errors?: unknown } | null)?.errors;
  if (Array.isArray(errors) && errors.length) {
    return errors
      .map((e) => {
        const item = e as { code?: unknown; message?: unknown };
        return `${String(item.code ?? "?")}: ${String(item.message ?? "")}`.trim();
      })
      .join("; ")
      .slice(0, 500);
  }
  return `HTTP ${status}`;
}

// estimativa_valor is in reais (e.g. 12.4); the site works in cents.
export function parseEstimate(status: number, body: unknown): EstimateResult {
  const data = (body as { success?: unknown; data?: Record<string, unknown> } | null) ?? null;
  if (status !== 200 || data?.success !== true || !data.data) return { ok: false, error: describeErrors(body, status) };

  const value = Number(data.data.estimativa_valor);
  if (!Number.isFinite(value)) return { ok: false, error: "estimativa_valor is not a number" };
  const feeCents = Math.round(value * 100);
  if (feeCents <= 0 || feeCents > MAX_FEE_CENTS) return { ok: false, error: `estimativa_valor out of range: ${value}` };

  const km = Number(data.data.estimativa_km);
  const minutes = Number(data.data.estimativa_minutos);
  return {
    ok: true,
    feeCents,
    km: Number.isFinite(km) ? Math.round(km * 100) / 100 : null,
    minutes: Number.isInteger(minutes) ? minutes : null,
  };
}

export function parseCategories(status: number, body: unknown): CategoriesResult {
  const data = (body as { success?: unknown; data?: unknown } | null) ?? null;
  if (status !== 200 || data?.success !== true) return { ok: false, error: describeErrors(body, status) };
  // "Quando não há nenhuma, o campo data não vem na resposta."
  const list = Array.isArray(data.data) ? data.data : [];
  const categories = list
    .map((item) => item as { id?: unknown; nome?: unknown })
    .filter((item) => /^\d{1,12}$/.test(String(item.id ?? "")) && typeof item.nome === "string")
    .map((item) => ({ id: String(item.id), name: String(item.nome).slice(0, 80) }));
  return { ok: true, categories };
}

type Fetch = typeof fetch;

type Reply = { status: number; body: unknown; retryAfter: number | null };

async function call(fetchImpl: Fetch, url: string, init: RequestInit): Promise<Reply | { error: string }> {
  try {
    const response = await fetchImpl(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body: unknown = await response.json().catch(() => null);
    const retry = Number(response.headers.get("retry-after"));
    return { status: response.status, body, retryAfter: Number.isFinite(retry) && retry > 0 ? Math.ceil(retry) : null };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return { error: name === "TimeoutError" || name === "AbortError" ? "timeout" : `network: ${String(error).slice(0, 200)}` };
  }
}

export async function estimateDelivery(
  config: MachineConfig,
  from: DeliveryAddress,
  to: DeliveryAddress,
  categoryId: string,
  fetchImpl: Fetch = fetch,
): Promise<EstimateResult> {
  const result = await call(fetchImpl, `${config.url}/entregas/estimativas`, {
    method: "POST",
    headers: machineHeaders(config),
    body: JSON.stringify(estimateBody(from, to, categoryId)),
  });
  if ("error" in result) return { ok: false, error: result.error };
  return parseEstimate(result.status, result.body);
}

export async function listCategories(config: MachineConfig, fetchImpl: Fetch = fetch): Promise<CategoriesResult> {
  const query = new URLSearchParams({ lat: String(CITY_CENTER.lat), lng: String(CITY_CENTER.lng) });
  const result = await call(fetchImpl, `${config.url}/configuracoes/categorias?${query}`, {
    method: "GET",
    headers: machineHeaders(config),
  });
  if ("error" in result) return { ok: false, error: result.error };
  return parseCategories(result.status, result.body);
}

// --- stage 15: open, follow and cancel a delivery --------------------------------

export type DispatchInput = {
  paymentMethod: PaymentMethod;
  categoryId: string;
  from: DeliveryAddress;
  to: DeliveryAddress & { complement: string | null; reference: string | null };
  customer: { name: string; phone: string };
  orderCode: string;
  externalId: string;
};

// Juma wants a national phone ("67999990001"); orders keep "5567999990001".
export function jumaPhone(whatsapp: string): string {
  const digits = whatsapp.replace(/\D/g, "");
  return digits.length >= 12 && digits.startsWith("55") ? digits.slice(2) : digits;
}

// POST /entregas: unlike the estimate, the start is an object and the stop
// fields end in _parada (docs, "Abrir entrega").
export function dispatchBody(input: DispatchInput) {
  const stop: Record<string, string> = {
    endereco_parada: `${input.to.street}, ${input.to.number}`,
    bairro_parada: input.to.district,
    cidade_parada: CITY,
    estado_parada: STATE,
    nome_cliente_parada: input.customer.name.slice(0, 80),
    telefone_cliente_parada: jumaPhone(input.customer.phone),
    observacao_parada: `Pedido ${input.orderCode}`,
    id_externo: input.externalId,
  };
  if (input.to.complement) stop.complemento_parada = input.to.complement;
  if (input.to.reference) stop.referencia_parada = input.to.reference;
  return {
    forma_pagamento: input.paymentMethod,
    categoria_id: Number(input.categoryId),
    partida: {
      endereco: `${input.from.street}, ${input.from.number}`,
      bairro: input.from.district,
      cidade: CITY,
      estado: STATE,
    },
    paradas: [stop],
    retorno: false,
  };
}

export type OpenResult =
  | { kind: "opened"; machineId: string }
  // Juma said no: nothing was opened, the team may try again.
  | { kind: "refused"; error: string }
  // id_externo already used in the central (code 8): try the next suffix.
  | { kind: "duplicate"; error: string }
  // 429: nothing was opened; wait.
  | { kind: "busy"; retryAfter: number | null }
  // Timeout, network or 500 code 0: Juma may have opened it.
  | { kind: "uncertain"; error: string };

function errorCodes(body: unknown): string[] {
  const errors = (body as { errors?: unknown } | null)?.errors;
  return Array.isArray(errors) ? errors.map((e) => String((e as { code?: unknown }).code ?? "")) : [];
}

export function parseOpen(status: number, body: unknown, retryAfter: number | null = null): OpenResult {
  if (status === 429) return { kind: "busy", retryAfter };
  const data = (body as { success?: unknown; data?: Record<string, unknown> } | null) ?? null;
  if (status === 200 && data?.success === true) {
    const id = String(data.data?.id_mch ?? "");
    if (/^\d{1,20}$/.test(id)) return { kind: "opened", machineId: id };
    // Refused with 200: data.erros (strings) or data.mensagens, and no id_mch.
    const erros = data.data?.erros;
    const text = Array.isArray(erros) ? erros.map(String).join("; ") : String(data.data?.mensagens ?? "sem id_mch");
    return { kind: "refused", error: text.slice(0, 500) };
  }
  const codes = errorCodes(body);
  if (status >= 500 || (codes.length > 0 && codes.every((code) => code === "0"))) {
    return { kind: "uncertain", error: describeErrors(body, status) };
  }
  if (codes.includes("8")) return { kind: "duplicate", error: describeErrors(body, status) };
  return { kind: "refused", error: describeErrors(body, status) };
}

export type StatusResult =
  | { ok: true; status: string; phase: string | null }
  | { ok: false; error: string; retryAfter: number | null };

export function parseStatus(status: number, body: unknown, retryAfter: number | null = null): StatusResult {
  const data = (body as { success?: unknown; data?: Record<string, unknown> } | null) ?? null;
  const code = data?.data?.status;
  if (status !== 200 || data?.success !== true || typeof code !== "string" || !/^[A-Z]{1,4}$/.test(code)) {
    return { ok: false, error: status === 429 ? "HTTP 429" : describeErrors(body, status), retryAfter };
  }
  const phase = data.data?.fase;
  return { ok: true, status: code, phase: typeof phase === "string" && phase.length <= 40 ? phase : null };
}

export type CancelledBy = "loja" | "entregador" | "juma";

export type Details = {
  // Situation code (A, E, F, C...) read from the details: an "empresa" login
  // cannot call GET /status (code 67), so this is where it learns it (D15).
  status: string | null;
  driver: { name: string | null; phone: string | null; plate: string | null; model: string | null } | null;
  acceptedAt: string | null;
  estimatedCents: number | null;
  finishedAt: string | null;
  finalCents: number | null;
  finalKm: number | null;
  cancellation: { by: CancelledBy; reason: string | null; at: string | null } | null;
};

export type DetailsResult = ({ ok: true } & Details) | { ok: false; error: string };

function text(value: unknown, max: number): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

function instant(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

// Values come as decimal numbers (reais, by the examples).
function cents(value: unknown): number | null {
  const number = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(number)) return null;
  const result = Math.round(number * 100);
  return result >= 0 && result <= 100000 ? result : null;
}

function cancelledBy(name: unknown): CancelledBy {
  // CLIENT and COMPANY are us (the company that asked for the delivery).
  if (name === "CLIENT" || name === "COMPANY") return "loja";
  if (name === "DRIVER") return "entregador";
  return "juma";
}

// full_code -> the letter GET /status would give. ON_HOLD, WAITING_PAYMENT,
// GROUPED and UNKNOWN have no documented letter and are left out.
const FULL_CODE_STATUS: Record<string, string> = {
  WAITING_RELEASE: "L",
  DISTRIBUTING: "D",
  WAITING_ACCEPTANCE: "G",
  PENDING: "P",
  NOT_SERVED: "N",
  ACCEPTED: "A",
  IN_PROGRESS: "E",
  CANCELED: "C",
  FINISHED: "F",
};

function detailsStatus(d: Record<string, unknown>, progress: Record<string, unknown>, hasDriver: boolean): string | null {
  if (typeof d.short_code === "string" && /^[A-Z]{1,4}$/.test(d.short_code)) return d.short_code;
  if (typeof d.full_code === "string" && FULL_CODE_STATUS[d.full_code]) return FULL_CODE_STATUS[d.full_code];
  // Last resort: the timestamps the details always carry.
  if (d.finished) return "F";
  if (Array.isArray(d.cancellation) && d.cancellation.length) return "C";
  if (instant(progress.start_trip)) return "E";
  if (instant(progress.accepted_at) || hasDriver) return "A";
  return null;
}

// GET /entregas/{id}/detalhes. Only what the panel shows is kept: the CPF and
// the proof photo (30-minute URL) are dropped here (spec 15, edge cases).
export function parseDetails(status: number, body: unknown): DetailsResult {
  const data = (body as { success?: unknown; data?: Record<string, unknown> } | null) ?? null;
  if (status !== 200 || data?.success !== true || !data.data) return { ok: false, error: describeErrors(body, status) };
  const d = data.data;
  const driver = (d.driver ?? null) as Record<string, unknown> | null;
  const progress = (d.progress ?? {}) as Record<string, unknown>;
  const finished = (d.finished ?? null) as Record<string, unknown> | null;
  const cancellations = Array.isArray(d.cancellation) ? d.cancellation : [];
  const lastCancel = (cancellations[cancellations.length - 1] ?? null) as Record<string, unknown> | null;
  const km = Number(finished?.traveled_distance_km ?? finished?.finalized_distance_km);

  const hasDriver = Boolean(driver && typeof driver === "object");

  return {
    ok: true,
    status: detailsStatus(d, progress, hasDriver),
    driver:
      hasDriver && driver
        ? {
            name: text(driver.name, 120),
            phone: text(driver.phone, 30),
            plate: text(driver.vehicle_plate, 12),
            model: text(driver.vehicle_model, 80),
          }
        : null,
    acceptedAt: instant(progress.accepted_at),
    estimatedCents: cents(progress.estimated_value),
    finishedAt: instant(finished?.finished_at),
    finalCents: cents(finished?.final_value),
    finalKm: finished && Number.isFinite(km) && km >= 0 ? Math.round(km * 100) / 100 : null,
    cancellation: lastCancel
      ? {
          by: cancelledBy(lastCancel.cancelled_by_name),
          reason: text(lastCancel.cancelled_reason, 200),
          at: instant(lastCancel.cancelled_at),
        }
      : null,
  };
}

// GET /entregas/{id}/links-rastreio: one link per stop; ours have one stop.
export function parseTrackingLink(status: number, body: unknown): string | null {
  const data = (body as { success?: unknown; data?: unknown } | null) ?? null;
  if (status !== 200 || data?.success !== true || !Array.isArray(data.data)) return null;
  const link = (data.data[0] as { link_rastreio?: unknown } | undefined)?.link_rastreio;
  return typeof link === "string" && /^https:\/\/\S+$/.test(link) && link.length <= 500 ? link : null;
}

export type CancelResult = { ok: true } | { ok: false; code: string | null; error: string };

export function parseCancel(status: number, body: unknown): CancelResult {
  const data = (body as { success?: unknown } | null) ?? null;
  if (status === 200 && data?.success === true) return { ok: true };
  return { ok: false, code: errorCodes(body)[0] ?? (status === 429 ? "429" : null), error: describeErrors(body, status) };
}

export async function openDelivery(config: MachineConfig, input: DispatchInput, fetchImpl: Fetch = fetch): Promise<OpenResult> {
  const result = await call(fetchImpl, `${config.url}/entregas`, {
    method: "POST",
    headers: machineHeaders(config),
    body: JSON.stringify(dispatchBody(input)),
  });
  // No answer: Juma may have opened it (docs: a timeout after 5 s may have completed).
  if ("error" in result) return { kind: "uncertain", error: result.error };
  return parseOpen(result.status, result.body, result.retryAfter);
}

export async function getDeliveryStatus(config: MachineConfig, machineId: string, fetchImpl: Fetch = fetch): Promise<StatusResult> {
  const result = await call(fetchImpl, `${config.url}/entregas/${encodeURIComponent(machineId)}/status`, {
    method: "GET",
    headers: machineHeaders(config),
  });
  if ("error" in result) return { ok: false, error: result.error, retryAfter: null };
  return parseStatus(result.status, result.body, result.retryAfter);
}

export async function getDeliveryDetails(config: MachineConfig, machineId: string, fetchImpl: Fetch = fetch): Promise<DetailsResult> {
  const result = await call(fetchImpl, `${config.url}/entregas/${encodeURIComponent(machineId)}/detalhes`, {
    method: "GET",
    headers: machineHeaders(config),
  });
  if ("error" in result) return { ok: false, error: result.error };
  return parseDetails(result.status, result.body);
}

export async function getTrackingLink(config: MachineConfig, machineId: string, fetchImpl: Fetch = fetch): Promise<string | null> {
  const result = await call(fetchImpl, `${config.url}/entregas/${encodeURIComponent(machineId)}/links-rastreio`, {
    method: "GET",
    headers: machineHeaders(config),
  });
  return "error" in result ? null : parseTrackingLink(result.status, result.body);
}

export async function cancelDelivery(
  config: MachineConfig,
  machineId: string,
  reasonId: number,
  fetchImpl: Fetch = fetch,
): Promise<CancelResult> {
  const result = await call(fetchImpl, `${config.url}/entregas/${encodeURIComponent(machineId)}/cancelar`, {
    method: "POST",
    headers: machineHeaders(config),
    body: JSON.stringify({ motivo_id: reasonId }),
  });
  if ("error" in result) return { ok: false, code: null, error: result.error };
  return parseCancel(result.status, result.body);
}

// --- stage 15: status webhook ------------------------------------------------------
// Docs: /pages/v2/entregas/webhooks/sobre.md and endpoint/*.md. The panel only
// uses the webhook as a nudge: it asks the API again and keeps nothing from the
// body, which carries the driver's CPF, photo link and Pix key.

export type StatusWebhook = {
  requestId: string;
  statusCode: string;
  sourceEventId: string | null;
  // Only on status C: true = Juma puts the same delivery back in distribution.
  willReopen: boolean | null;
};

export function parseStatusWebhook(body: unknown): StatusWebhook | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;
  const requestId = String(raw.request_id ?? "");
  const statusCode = raw.status_code;
  if (!/^\d{1,20}$/.test(requestId) || typeof statusCode !== "string" || !/^[A-Z]{1,2}$/.test(statusCode)) return null;
  const source = raw.source_event_id;
  return {
    requestId,
    statusCode,
    sourceEventId: typeof source === "string" && source.length <= 200 ? source : null,
    willReopen: typeof raw.will_reopen === "boolean" ? raw.will_reopen : null,
  };
}

// "Signature-V2": HMAC-SHA-512 with the API key. The docs do not spell out the
// message for the status webhook (for the position one it is the whole body), so
// this says which reading matched: the raw body or the body re-serialized.
export type SignatureCheck = "raw" | "reserialized" | "mismatch" | "missing";

function sameHex(expected: string, given: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function checkWebhookSignature(rawBody: string, header: string | null, apiKey: string): SignatureCheck {
  if (!header || !apiKey) return "missing";
  const sign = (message: string) => createHmac("sha512", apiKey).update(message, "utf8").digest("hex");
  if (sameHex(sign(rawBody), header)) return "raw";
  try {
    const reserialized = JSON.stringify(JSON.parse(rawBody));
    if (reserialized !== rawBody && sameHex(sign(reserialized), header)) return "reserialized";
  } catch {
    // Not JSON: only the raw reading applies.
  }
  return "mismatch";
}

export type WebhookInfo = { id: string; type: string; url: string; responsible: string | null };
export type WebhookAdminResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseWebhookList(status: number, body: unknown): WebhookAdminResult<WebhookInfo[]> {
  const data = (body as { success?: unknown; data?: { webhooks?: unknown } } | null) ?? null;
  if (status !== 200 || data?.success !== true) return { ok: false, error: describeErrors(body, status) };
  const list = Array.isArray(data.data?.webhooks) ? data.data.webhooks : [];
  return {
    ok: true,
    value: list.map((item) => {
      const w = item as Record<string, unknown>;
      return {
        id: String(w.id ?? ""),
        type: String(w.tipo ?? ""),
        url: String(w.url ?? ""),
        responsible: typeof w.responsavel === "string" ? w.responsavel : null,
      };
    }),
  };
}

export async function listWebhooks(config: MachineConfig, fetchImpl: Fetch = fetch): Promise<WebhookAdminResult<WebhookInfo[]>> {
  const result = await call(fetchImpl, `${config.url}/webhooks`, { method: "GET", headers: machineHeaders(config) });
  if ("error" in result) return { ok: false, error: result.error };
  return parseWebhookList(result.status, result.body);
}

// A company user ("empresa") gets the responsible set by Juma; a central user
// must send "solicitante" or "corrida" (lowercase only, code 100 otherwise).
export async function registerStatusWebhook(
  config: MachineConfig,
  url: string,
  responsible: "solicitante" | "corrida" | null = null,
  fetchImpl: Fetch = fetch,
): Promise<WebhookAdminResult<string>> {
  if (!/^https:\/\//.test(url)) return { ok: false, error: "a URL precisa ser https" };
  const result = await call(fetchImpl, `${config.url}/webhooks`, {
    method: "POST",
    headers: machineHeaders(config),
    body: JSON.stringify({ tipo: "status", url, ...(responsible ? { responsavel: responsible } : {}) }),
  });
  if ("error" in result) return { ok: false, error: result.error };
  const data = result.body as { success?: unknown; message?: unknown } | null;
  if (result.status !== 200 || data?.success !== true) return { ok: false, error: describeErrors(result.body, result.status) };
  return { ok: true, value: String(data.message ?? "ok") };
}

export async function getWebhookStatus(config: MachineConfig, id: string, fetchImpl: Fetch = fetch): Promise<WebhookAdminResult<unknown>> {
  if (!/^\d{1,12}$/.test(id)) return { ok: false, error: "id inválido" };
  const result = await call(fetchImpl, `${config.url}/webhooks/${id}/status`, { method: "GET", headers: machineHeaders(config) });
  if ("error" in result) return { ok: false, error: result.error };
  const data = result.body as { success?: unknown; data?: unknown } | null;
  if (result.status !== 200 || data?.success !== true) return { ok: false, error: describeErrors(result.body, result.status) };
  return { ok: true, value: data.data };
}

export async function deleteWebhook(config: MachineConfig, id: string, fetchImpl: Fetch = fetch): Promise<WebhookAdminResult<string>> {
  if (!/^\d{1,12}$/.test(id)) return { ok: false, error: "id inválido" };
  const result = await call(fetchImpl, `${config.url}/webhooks/${id}`, { method: "DELETE", headers: machineHeaders(config) });
  if ("error" in result) return { ok: false, error: result.error };
  const data = result.body as { success?: unknown; message?: unknown } | null;
  if (result.status !== 200 || data?.success !== true) return { ok: false, error: describeErrors(result.body, result.status) };
  return { ok: true, value: String(data.message ?? "ok") };
}

// --- stage 15: company payment methods (juma:check -- empresa) -----------------
// GET /empresas lists the companies the login sees, with the payment methods
// enabled for each (`tipos_pagamento`). Code 43 on POST /entregas means
// MACHINE_PAYMENT_METHOD is not among them. Read-only.

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  D: "Dinheiro",
  B: "Débito",
  C: "Crédito",
  X: "Pix",
  P: "Picpay",
  H: "Whatsapp",
  F: "Faturado",
  R: "Carteira de créditos",
};

export type CompanyInfo = { id: string; name: string; status: string | null; paymentMethods: string[] };

export function parseCompanies(status: number, body: unknown): WebhookAdminResult<CompanyInfo[]> {
  const data = (body as { success?: unknown; data?: unknown } | null) ?? null;
  if (status !== 200 || data?.success !== true) return { ok: false, error: describeErrors(body, status) };
  // No companies on the page: `data` is left out.
  const list = Array.isArray(data.data) ? data.data : [];
  return {
    ok: true,
    value: list.map((item) => {
      const c = item as Record<string, unknown>;
      return {
        id: String(c.id ?? ""),
        name: String(c.nome ?? ""),
        status: typeof c.status_empresa === "string" ? c.status_empresa : null,
        paymentMethods: Array.isArray(c.tipos_pagamento) ? c.tipos_pagamento.map((t) => String(t).toUpperCase()) : [],
      };
    }),
  };
}

export async function listCompanies(config: MachineConfig, fetchImpl: Fetch = fetch): Promise<WebhookAdminResult<CompanyInfo[]>> {
  const result = await call(fetchImpl, `${config.url}/empresas?limite=100`, { method: "GET", headers: machineHeaders(config) });
  if ("error" in result) return { ok: false, error: result.error };
  return parseCompanies(result.status, result.body);
}
