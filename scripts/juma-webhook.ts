// Manages the Juma (Machine) status webhook of the Cake 67 account (stage 15).
//   npm run juma:webhook -- list
//   npm run juma:webhook -- register [url] [solicitante|corrida]
//     url defaults to NEXT_PUBLIC_SITE_URL + /api/webhooks/juma, with ?t=<token>
//     when MACHINE_WEBHOOK_TOKEN is set; a company login needs no responsible.
//   npm run juma:webhook -- status <id>
//   npm run juma:webhook -- delete <id>
// Registering points Juma at production: run it only once it is agreed.
// The key, the password and the URL token never show up.
import {
  deleteWebhook,
  getWebhookStatus,
  listWebhooks,
  readMachineConfig,
  registerStatusWebhook,
} from "../lib/delivery/machine";

// Hides the URL token (?t=...) wherever it shows up, in a URL or in JSON.
function mask(text: string): string {
  return text.replace(/([?&]t=)[^&"\s]+/g, "$1***");
}

function defaultUrl(): string | null {
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (!site) return null;
  const token = process.env.MACHINE_WEBHOOK_TOKEN?.trim();
  return `${site}/api/webhooks/juma${token ? `?t=${encodeURIComponent(token)}` : ""}`;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const config = readMachineConfig();
  if (!config) fail("Faltam variáveis no .env.local: MACHINE_API_URL, MACHINE_API_KEY, MACHINE_USERNAME, MACHINE_PASSWORD.");
  const [command = "list", ...args] = process.argv.slice(2);

  if (command === "list") {
    const result = await listWebhooks(config);
    if (!result.ok) fail(`Listar: falhou (${result.error})`);
    if (result.value.length === 0) console.log("Nenhum webhook cadastrado.");
    for (const w of result.value) console.log(`  ${w.id}  ${w.type}  ${mask(w.url)}${w.responsible ? `  (${w.responsible})` : ""}`);
    return;
  }

  if (command === "register") {
    const url = args[0] && /^https:\/\//.test(args[0]) ? args[0] : defaultUrl();
    const responsible = args.find((a) => a === "solicitante" || a === "corrida") ?? null;
    if (!url) fail("Informe a URL ou defina NEXT_PUBLIC_SITE_URL no .env.local.");
    const result = await registerStatusWebhook(config, url, responsible as "solicitante" | "corrida" | null);
    if (!result.ok) fail(`Cadastrar: falhou (${result.error})`);
    console.log(`Webhook de status cadastrado para ${mask(url)}: ${result.value}`);
    return;
  }

  if (command === "status" || command === "delete") {
    const id = args[0];
    if (!id) fail(`Uso: npm run juma:webhook -- ${command} <id>`);
    if (command === "status") {
      const result = await getWebhookStatus(config, id);
      if (!result.ok) fail(`Situação: falhou (${result.error})`);
      console.log(mask(JSON.stringify(result.value, null, 2)));
    } else {
      const result = await deleteWebhook(config, id);
      if (!result.ok) fail(`Remover: falhou (${result.error})`);
      console.log(`Webhook ${id} removido: ${result.value}`);
    }
    return;
  }

  fail("Comandos: list, register [url] [solicitante|corrida], status <id>, delete <id>");
}

main();
