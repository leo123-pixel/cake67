// Short street name for running text: "Rua Estiva, 200" -> "Rua Estiva",
// "Av. Afonso Pena, 2716" -> "Afonso Pena", "Rua Jeribá nº 454" -> "Rua Jeribá".
export function streetName(address: string) {
  return address
    .split(/,|\s+n[º°o.]?\s*\d/i)[0]
    .replace(/^Av(enida)?\.?\s+/i, "")
    .trim();
}

// "na Rua Estiva, na Afonso Pena ou na Rua Jeribá".
export function pickupPlaces(addresses: string[]) {
  const places = addresses.map((address) => `na ${streetName(address)}`);
  return new Intl.ListFormat("pt-BR", { type: "disjunction" }).format(places);
}
