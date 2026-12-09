// Stage 18 (AD-033): helpers of the season page (/natal).

// The catalog prints the average weight apart from the description. The
// product keeps it at the end of its description ("... Peso médio 1 kg."), so
// the panel needs no new field; the page shows it on its own line.
const AVERAGE_WEIGHT = /\s*Peso médio:?\s*([^.]+?)\.?\s*$/i;

export function splitAverageWeight(description: string): { text: string; weight: string | null } {
  const match = AVERAGE_WEIGHT.exec(description);
  if (!match) return { text: description.trim(), weight: null };
  return { text: description.slice(0, match.index).trim(), weight: match[1].trim() };
}

// Orders above this many units get special terms, arranged by WhatsApp.
export const NATAL_BULK_UNITS = 10;
const NATAL_BULK_WHATSAPP_PHONE = "5567996258783";

export function natalBulkWhatsapp(): string {
  const text = `Olá! Quero fazer um pedido de mais de ${NATAL_BULK_UNITS} chocotones de Natal da Cake 67.`;
  return `https://wa.me/${NATAL_BULK_WHATSAPP_PHONE}?text=${encodeURIComponent(text)}`;
}
