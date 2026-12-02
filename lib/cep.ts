// CEP lookup with ViaCEP (stage 14, D6). Only fills street and district; the
// customer completes number, complement and reference. Campo Grande - MS only.

export type CepResult =
  | { ok: true; cep: string; street: string; district: string }
  | { ok: false; reason: "invalid" | "not_found" | "outside" | "failed" };

export function normalizeCep(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  return digits.length === 8 ? digits : null;
}

export function formatCep(digits: string): string {
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

type ViaCep = { erro?: unknown; logradouro?: unknown; bairro?: unknown; localidade?: unknown; uf?: unknown };

const plain = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

// What ViaCEP answered, as a result for the checkout.
export function readViaCep(cep: string, body: unknown): CepResult {
  const data = (body ?? {}) as ViaCep;
  if (data.erro) return { ok: false, reason: "not_found" };
  if (typeof data.localidade !== "string" || typeof data.uf !== "string") return { ok: false, reason: "failed" };
  if (plain(data.localidade) !== "campo grande" || data.uf.toUpperCase() !== "MS") return { ok: false, reason: "outside" };
  const street = typeof data.logradouro === "string" ? data.logradouro.trim().slice(0, 120) : "";
  const district = typeof data.bairro === "string" ? data.bairro.trim().slice(0, 80) : "";
  return { ok: true, cep: formatCep(cep), street, district };
}

const TIMEOUT_MS = 3000;

export async function lookupCep(value: string, fetcher: typeof fetch = fetch): Promise<CepResult> {
  const cep = normalizeCep(value);
  if (!cep) return { ok: false, reason: "invalid" };
  try {
    const response = await fetcher(`https://viacep.com.br/ws/${cep}/json/`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: "application/json" },
      cache: "force-cache",
    });
    if (response.status === 400) return { ok: false, reason: "invalid" };
    if (!response.ok) return { ok: false, reason: "failed" };
    return readViaCep(cep, await response.json());
  } catch {
    return { ok: false, reason: "failed" };
  }
}
