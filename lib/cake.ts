// Cake sizes from the bakery's menu (SPEC §7). refKg is the weight in the
// 2026 catalog ("Escolha o tamanho do seu bolo", up to 10% more or less): the
// order is charged at it and any extra found on the scale is paid at pickup.
// It also gives how many people a size serves. minKg/maxKg only map a weight
// a cake still offers outside the catalog (and older orders) to its size.
// widthCm (diameter or longest side) scales the size drawing.

export type CakeSize = {
  format: string;
  size: string | null;
  measure: string;
  minKg: number;
  maxKg: number;
  refKg: number;
  widthCm: number;
};

export const CAKE_SIZES: CakeSize[] = [
  { format: "Redondo", size: "Mini", measure: "13 cm", minKg: 1, maxKg: 1.4, refKg: 1.3, widthCm: 13 },
  { format: "Redondo", size: "P", measure: "15 cm", minKg: 1.5, maxKg: 1.9, refKg: 1.6, widthCm: 15 },
  { format: "Redondo", size: "M", measure: "17 cm", minKg: 2, maxKg: 2.4, refKg: 2.2, widthCm: 17 },
  { format: "Redondo", size: "G", measure: "20 cm", minKg: 2.5, maxKg: 3, refKg: 2.6, widthCm: 20 },
  { format: "Redondo", size: "GG", measure: "25 cm", minKg: 3.5, maxKg: 4, refKg: 3.7, widthCm: 25 },
  { format: "Régua", size: null, measure: "25×10 cm", minKg: 2.3, maxKg: 2.5, refKg: 2.5, widthCm: 25 },
  { format: "Retangular", size: "P", measure: "20×30 cm", minKg: 4, maxKg: 4.5, refKg: 4.5, widthCm: 30 },
  { format: "Retangular", size: "M", measure: "26×35 cm", minKg: 5.5, maxKg: 6.5, refKg: 6, widthCm: 35 },
  { format: "Retangular", size: "G", measure: "26×37 cm", minKg: 7.5, maxKg: 8, refKg: 8, widthCm: 37 },
];

// Weights of the catalog sizes, lightest first: what the panel offers for a cake.
export const CATALOG_WEIGHTS = [...new Set(CAKE_SIZES.map((size) => size.refKg))].sort((a, b) => a - b);

// The catalog's suggestion: 100 g to 150 g of cake per person.
export const GRAMS_PER_PERSON = { min: 100, max: 150 };

export type People = { min: number; max: number };

// A 150 g slice gives the fewest people, a 100 g slice the most.
export function peopleFor(size: CakeSize): People {
  const grams = Math.round(size.refKg * 1000);
  return { min: Math.floor(grams / GRAMS_PER_PERSON.max), max: Math.floor(grams / GRAMS_PER_PERSON.min) };
}

export function peopleText(size: CakeSize) {
  const { min, max } = peopleFor(size);
  return `serve de ${min} a ${max} pessoas`;
}

// Most people the biggest menu size serves: the guest slider stops here.
export const MAX_GUESTS = Math.max(...CAKE_SIZES.map((size) => peopleFor(size).max));

// A size the cake can be ordered in: weightKg is what the order is charged at.
export type CakeOption = { size: CakeSize; weightKg: number };

// fits false: no size this cake offers serves that many; maxPeople is the most it does.
export type CakeSuggestion = { fits: true; options: CakeOption[]; people: People } | { fits: false; maxPeople: number };

function normalize(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

export function kgText(weight: number) {
  return String(weight).replace(".", ",");
}

export function sizeName(size: CakeSize) {
  return size.size ? `${size.format} ${size.size}` : size.format;
}

// The catalog weight when the cake offers it; otherwise the lightest offered
// weight inside the size's range (the Régua's 2.5 kg also falls in Redondo G).
function chargedWeight(size: CakeSize, weights: number[]): number | null {
  if (weights.includes(size.refKg)) return size.refKg;
  const inRange = weights.filter((w) => w >= size.minKg && w <= size.maxKg);
  return inRange.length ? Math.min(...inRange) : null;
}

// Sizes of one format this cake can be ordered in, smallest first.
export function formatOptions(format: string, weights: number[]): CakeOption[] {
  return CAKE_SIZES.filter((size) => normalize(size.format) === normalize(format))
    .map((size) => ({ size, weightKg: chargedWeight(size, weights) }))
    .filter((option): option is CakeOption => option.weightKg !== null);
}

// Weights to offer for a format: one per menu size, or every weight when the
// format has no size in the menu.
export function weightChoices(format: string, weights: number[]): number[] {
  const options = formatOptions(format, weights);
  return options.length ? options.map((o) => o.weightKg) : weights;
}

export function keepWeight(format: string, weights: number[], current: number): number {
  const choices = weightChoices(format, weights);
  return choices.includes(current) ? current : choices[0];
}

export function sizeFor(format: string, weightKg: number): CakeSize | null {
  return (
    CAKE_SIZES.find((s) => normalize(s.format) === normalize(format) && weightKg >= s.minKg && weightKg <= s.maxKg) ?? null
  );
}

// Lightest size that serves everyone with a 100 g slice; sizes of the same
// catalog weight are alternatives. Past the biggest, no suggestion: the page
// sends the customer to the store instead of promising one cake for everyone.
export function suggestCake(guests: number, weights: number[], formats: string[]): CakeSuggestion | null {
  if (!Number.isFinite(guests) || guests < 1) return null;

  const options = formats.flatMap((format) => formatOptions(format, weights));
  if (options.length === 0) return null;

  const serving = options.filter((o) => peopleFor(o.size).max >= guests);
  if (serving.length === 0) return { fits: false, maxPeople: Math.max(...options.map((o) => peopleFor(o.size).max)) };

  const refKg = Math.min(...serving.map((o) => o.size.refKg));
  const chosen = serving.filter((o) => o.size.refKg === refKg).sort((a, b) => a.weightKg - b.weightKg);
  return { fits: true, options: chosen, people: peopleFor(chosen[0].size) };
}

export function chargeNote(weightKg: number) {
  return `Cobramos ${kgText(weightKg)} kg no pedido. O bolo pode variar até 10% e, se na pesagem passar disso, a diferença é cobrada na retirada.`;
}
