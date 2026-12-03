// Home cake builder helpers (stage 07). The database checks the real schedule.
import { buildSlots } from "@/lib/schedule";
import type { StoreHours } from "@/lib/validators/store";

// Days the store can hand over a cake ordered now: the same slots the checkout
// offers (lead time counted from now, inside the store hours).
export function cakeDays(hours: StoreHours, nowIso: string, leadTimeHours: number, days = 14): string[] {
  const earliest = new Date(Date.parse(nowIso) + leadTimeHours * 60 * 60 * 1000).toISOString();
  return buildSlots(hours, earliest, days).map((day) => day.date);
}

export type CakeRequest = {
  name: string;
  weightKg: number;
  format: string;
  addons: string[];
  fulfillment: string;
  date: string;
};

// WhatsApp text for a cake whose price is still pending (AD-012).
export function cakeWhatsappMessage(request: CakeRequest): string {
  const [year, month, day] = request.date.split("-");
  const details = [`${String(request.weightKg).replace(".", ",")} kg`, request.format, ...request.addons].join(" · ");
  return [
    "Olá, Cake 67! Quero encomendar um bolo:",
    `${request.name} · ${details}`,
    `${request.fulfillment}${request.date ? ` · ${day}/${month}/${year}` : ""}`,
    "Pode me passar o valor?",
  ].join("\n");
}
