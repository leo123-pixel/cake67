// Checks the Juma (Machine) login and an estimate, without calling a courier.
//   npm run juma:check
//     lists the categories (checks key + login)
//   npm run juma:check -- empresa
//     shows the company of the login and the payment methods Juma enabled for
//     it (stage 15: code 43 = MACHINE_PAYMENT_METHOD not among them)
//   npm run juma:check -- "Rua Estiva" 200 "<bairro da loja>" "<rua>" <número> "<bairro>" [categoria]
//     also estimates from the store to the address (Campo Grande - MS);
//     category defaults to the first one Juma lists.
// Prints only results; the key and password never show up.
import {
  estimateDelivery,
  listCategories,
  listCompanies,
  PAYMENT_METHOD_LABELS,
  readMachineConfig,
  readPaymentMethod,
  type MachineConfig,
} from "../lib/delivery/machine";

function label(code: string): string {
  return PAYMENT_METHOD_LABELS[code as keyof typeof PAYMENT_METHOD_LABELS] ?? "?";
}

async function showCompany(config: MachineConfig) {
  const result = await listCompanies(config);
  if (!result.ok) {
    console.error(`Empresa: falhou (${result.error})`);
    process.exit(1);
  }
  const companies = result.value;
  if (companies.length !== 1) {
    // A central login sees every company of Juma: print nothing about them.
    console.error(
      companies.length === 0
        ? "A Juma não devolveu nenhuma empresa para este login."
        : `Este login enxerga ${companies.length >= 100 ? "100 ou mais" : companies.length} empresas, então não é um usuário "empresa". Nada foi listado.`,
    );
    process.exit(1);
  }
  const [company] = companies;
  console.log(`Empresa: ${company.name} (id ${company.id}, situação ${company.status ?? "?"})`);
  console.log("Formas de pagamento liberadas:");
  if (company.paymentMethods.length === 0) console.log("  nenhuma");
  for (const code of company.paymentMethods) console.log(`  ${code}  ${label(code)}`);
  const configured = readPaymentMethod();
  if (!configured) console.log("MACHINE_PAYMENT_METHOD não está no .env.local (ou não é uma letra válida).");
  else if (company.paymentMethods.includes(configured))
    console.log(`MACHINE_PAYMENT_METHOD=${configured} (${label(configured)}): liberada.`);
  else
    console.log(
      `MACHINE_PAYMENT_METHOD=${configured} (${label(configured)}): NÃO está liberada; a Juma recusa com o código 43.`,
    );
}

async function main() {
  const config = readMachineConfig();
  if (!config) {
    console.error("Faltam variáveis no .env.local: MACHINE_API_URL, MACHINE_API_KEY, MACHINE_USERNAME, MACHINE_PASSWORD.");
    process.exit(1);
  }
  console.log(`API: ${config.url}`);

  if (process.argv[2] === "empresa") {
    await showCompany(config);
    return;
  }

  const categories = await listCategories(config);
  if (!categories.ok) {
    console.error(`Categorias: falhou (${categories.error})`);
    process.exit(1);
  }
  console.log("Categorias:");
  for (const c of categories.categories) console.log(`  ${c.id}  ${c.name}`);

  const args = process.argv.slice(2);
  if (args.length < 6) {
    console.log('Para estimar: npm run juma:check -- "Rua da loja" número "Bairro da loja" "Rua" número "Bairro" [categoria]');
    return;
  }
  const [fromStreet, fromNumber, fromDistrict, street, number, district, category = categories.categories[0]?.id] = args;
  if (!category) {
    console.error("A Juma não devolveu nenhuma categoria.");
    process.exit(1);
  }
  const from = { street: fromStreet, number: fromNumber, district: fromDistrict };
  const result = await estimateDelivery(config, from, { street, number, district }, category);
  if (!result.ok) {
    console.error(`Estimativa: falhou (${result.error})`);
    process.exit(1);
  }
  console.log(
    `Estimativa (categoria ${category}) de ${from.street}, ${from.number} até ${street}, ${number} - ${district}: ` +
      `R$ ${(result.feeCents / 100).toFixed(2).replace(".", ",")} · ${result.km ?? "?"} km · ${result.minutes ?? "?"} min`,
  );
}

main();
