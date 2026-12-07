# 15 · Chamar o entregador da Juma pelo painel — Design

**Spec**: `.specs/features/15-juma-dispatch/spec.md`
**Status**: Draft (2026-12-07; documentação da Machine conferida na T1)

## Visão geral

```
painel (pedido em "pronto")
  │ "Chamar entregador"
  ▼
callCourier(orderId, confirmUnpaid)  ── Server Action (sessão da equipe)
  │ 1. courier_call_begin(order)  ── RPC com a sessão: confere loja, status, tipo,
  │                                   trava a chamada ativa e devolve os dados do envio
  │ 2. POST /entregas na Juma (lib/delivery/machine.ts, credenciais do servidor)
  │ 3. courier_call_record(call, resultado)  ── RPC com a service role
  ▼
courier_calls (uma linha por tentativa)
  ▲
  │ refreshCourierCall(call)  ── no máximo a cada 30 s por chamada
  │   GET /entregas/{id}/status, /detalhes e /links-rastreio
  │
  ├── painel: ao abrir o pedido, botão "Atualizar" e a cada 30 s com a aba visível
  ├── /pedido/[code]: ao abrir a página (get_order_courier só devolve situação e link)
  └── POST /api/webhooks/juma: a Juma avisa que a situação mudou (freio de 5 s)
```

As regras ficam no banco, como no resto dos pedidos (etapa 05): quem pode chamar, em que status, e "uma chamada ativa por pedido". O servidor só fala com a Juma. Os dados que vêm da Juma (número, entregador, valores, link) são gravados por uma função que só a service role executa, então a equipe não consegue forjar um entregador ou um valor final mexendo na requisição.

## Banco · `20261207183007_courier_calls.sql`

A migration só acrescenta coisas (tabela, enum, funções e um trigger de guarda), então pode ir para o projeto **antes** do deploy sem afetar o site no ar.

### `courier_call_state` (enum)

| Valor | Quando | Ativa? |
|---|---|---|
| `abrindo` | linha criada, pedido à Juma em andamento | sim |
| `incerta` | timeout ou erro 500 código 0: a Juma pode ter aberto | sim |
| `ativa` | Juma devolveu `id_mch`; procurando, aceita ou em rota | sim |
| `recusada` | Juma recusou ao abrir (erro, sem motoboy, fora da área) | não |
| `finalizada` | status `F` | não |
| `cancelada` | status `C` (pela loja, pelo entregador ou pela Juma) | não |
| `nao_atendida` | status `N` | não |
| `conferir` | cancelamento local sem confirmação da Juma, ou `incerta` abandonada com "Chamar mesmo assim" | não |

### `courier_calls` (nova)

| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid pk | |
| `order_id` | uuid fk orders | |
| `store_id` | uuid fk stores | loja de partida no momento da chamada |
| `attempt` | smallint | 1, 2, 3... por pedido |
| `external_id` | text unique | `id_externo` enviado: `C67-000123`, depois `C67-000123-2`... (até 36) |
| `machine_id` | text null | `id_mch` da Juma |
| `state` | `courier_call_state` | |
| `juma_status`, `juma_phase` | text null | último `status` e `fase` da Juma, como vieram |
| `driver_name`, `driver_phone`, `vehicle_plate`, `vehicle_model` | text null | do `/detalhes`; o CPF é descartado (spec, edge cases) |
| `tracking_url` | text null | do `/links-rastreio`, só `https://` |
| `estimated_cents`, `final_cents` | integer null | `estimated_value` e `final_value` da Juma em centavos |
| `final_km` | numeric(8,2) null | `traveled_distance_km` |
| `cancelled_by` | text null | `loja`, `entregador`, `juma` |
| `cancel_reason` | text null | motivo escolhido (texto) |
| `error` | text null | código e mensagem da Juma (para a equipe e o log) |
| `requested_by`, `requested_by_name` | uuid null, text | quem chamou (`staff_name()`) |
| `cancelled_by_user`, `cancelled_by_name` | uuid null, text null | quem cancelou pelo painel |
| `requested_at`, `accepted_at`, `finished_at`, `cancelled_at` | timestamptz null | |
| `checked_at` | timestamptz null | última consulta à Juma (freio de 30 s) |
| `created_at`, `updated_at` | timestamptz | `set_updated_at` |

- Índice único parcial `(order_id) where state in ('abrindo', 'incerta', 'ativa')`: garante D6 mesmo com duas abas.
- RLS ligado. Política de leitura para a equipe igual à do `order_events` (vê se vê o pedido). Sem política de escrita: só as funções abaixo escrevem.
- `grant select on courier_calls to authenticated; grant all on courier_calls to service_role;` (regra 8 do CLAUDE.md). Anon sem acesso.

### `courier_call_begin(p_order_id uuid, p_retry_uncertain boolean default false)`

`security definer`, executa `authenticated`. Na mesma transação:

1. `order_lock(p_order_id, 'pronto')`: trava o pedido, confere a loja (`42501`) e o status `pronto` (D2; `CK020` "Este pedido mudou", como nas outras ações). O botão só aparece em `pronto`, então outro status só chega aqui se o pedido mudou em outra aba.
2. `fulfillment = 'entrega'`, `has_made_to_order = false` e `own_delivery = false` (D1), senão `CK051`. Pedido sem endereço em campos (anterior à etapa 11), `CK057`.
3. Loja com rua, número, bairro e categoria, senão `CK052`.
4. Chamada `incerta` existente: com `p_retry_uncertain`, vira `conferir`; sem, `CK053` ("Não sabemos se a Juma abriu a entrega").
5. Outra chamada `abrindo` ou `ativa`: `CK054` ("O entregador já foi chamado"). O índice único cobre a corrida entre duas abas (`23505` vira `CK054` na action).
6. Insere `abrindo`, `attempt` = maior + 1, `external_id` = código (com `-N` a partir da 2ª).
7. Devolve `{ call_id, external_id, store: {street, number, district, category_id}, customer: {name, whatsapp}, delivery: {street, number, complement, district, reference}, order_code }`.

O aviso de pagamento online não confirmado (D3) fica na action, não no banco: é só um aviso.

### `courier_call_record(p_call_id uuid, p_patch jsonb)`

`security definer`, executa **só `service_role`**. Aplica os campos que vieram da Juma (estado, ids, status, entregador, link, valores, datas, erro, `checked_at`). Um estado final (`recusada`, `finalizada`, `cancelada`, `nao_atendida`, `conferir`) não muda para outro, e nada volta para `abrindo` (`CK058`); um estado final ainda pode receber dados novos (ex. valor final). Estados que só existem depois da resposta da Juma (`ativa`, `finalizada`, `cancelada`, `nao_atendida`) exigem `machine_id` (constraint). Grava `cancelled_by_user`/`cancelled_by_name` quando o patch traz `p_actor`.

### `courier_call_cancel_check(p_call_id uuid)`

`security definer`, executa `authenticated`. Confere acesso à loja com `can_manage_store` (`42501`) e estado `ativa` ou `incerta` (`CK055` senão) e devolve `{ machine_id, juma_status, accepted }` para a action decidir o `motivo_id`. Não muda nada: o resultado do cancelamento é gravado pelo `courier_call_record`.

### `get_order_courier(p_code text, p_token uuid)`

`security definer`, executa `anon`. Mesma checagem de código e token do `get_order_public`. Devolve `{ stage, tracking_url, updated_at }` da última chamada `ativa` ou `finalizada`, ou null. `stage` é um de `procurando`, `a_caminho_loja`, `saiu`, `entregue` (D11: sem dados do entregador). O mapeamento de `juma_status` para `stage` fica numa função SQL `courier_stage(status, phase)`, espelhada em `lib/delivery/courier-status.ts` e coberta pelos dois testes.

### Guarda no pedido

Trigger `guard_courier_call` em `orders` (`before update of store_id, delivery_street, delivery_number, delivery_district`): com chamada ativa, recusa com `CK056`. Hoje o painel não troca loja nem endereço, mas a guarda impede que uma função futura faça isso sem cancelar o entregador (spec, edge cases).

### Cancelar o pedido

`cancel_order` **não** é recriada. A action de cancelar pedido (`cancelOrder`) passa a, antes, cancelar o entregador quando a equipe marcar "Cancelar o entregador também" (padrão ligado). Se a Juma recusar ou não responder, a chamada vira `conferir` e o pedido é cancelado mesmo assim (spec, P1 cancelar, item 6).

## Juma · `lib/delivery/machine.ts`

Novas funções, no mesmo estilo das da etapa 11 (montagem e leitura puras, testadas; `fetch` com 8 s):

| Uso | Chamada | Leitura |
|---|---|---|
| Abrir | `POST /entregas` | `success` + `data.id_mch` → aberta; 200 sem `id_mch` (`data.erros`/`data.mensagens`) → recusada; 400 `errors[]` → recusada (código 8 → tenta o próximo sufixo uma vez); 429 → espera (`Retry-After`); 500 código 0, timeout ou rede → **incerta** |
| Situação | `GET /entregas/{id}/status` | `status`, `fase` |
| Detalhes | `GET /entregas/{id}/detalhes` | `driver.name`, `driver.phone`, `vehicle_plate`, `vehicle_model`; `progress.accepted_at`, `progress.estimated_value`; `finished.finished_at`, `final_value`, `traveled_distance_km`; `cancellation[0]` (`cancelled_by_name`, `cancelled_reason`) |
| Rastreio | `GET /entregas/{id}/links-rastreio` | `data[]`, um item por parada: `parada_id`, `link_rastreio`, `codigo_confirmacao` (ignorado). Uma parada só, então `data[0].link_rastreio`. A documentação não diz se o link expira |
| Cancelar | `POST /entregas/{id}/cancelar` `{ motivo_id }` | `success`; 400 com 151 (já encerrada), 97 (agrupada), 102 (motivo não vale para o status), 26 → recusado, com a mensagem |

Corpo do `POST /entregas` (diferente da estimativa: a partida é um objeto e a parada usa sufixo `_parada`):

```json
{
  "forma_pagamento": "<MACHINE_PAYMENT_METHOD>",
  "categoria_id": 39792,
  "partida": { "endereco": "Rua Estiva, 200", "bairro": "Universitário", "cidade": "Campo Grande", "estado": "MS" },
  "paradas": [{
    "endereco_parada": "Rua X, 123", "bairro_parada": "Centro", "complemento_parada": "apto 4",
    "referencia_parada": "...", "cidade_parada": "Campo Grande", "estado_parada": "MS",
    "nome_cliente_parada": "Maria", "telefone_cliente_parada": "67999999999",
    "observacao_parada": "Pedido C67-000123", "id_externo": "C67-000123"
  }],
  "retorno": false
}
```

- `call()` passa a devolver também o `Retry-After`. Limite da Juma: 650 chamadas por minuto por chave no grupo `/entregas/*` (janela de 60 s); o freio de 30 s por chamada fica muito abaixo.
- Valores (`estimated_value`, `final_value`) vêm como número decimal, em reais pelo que a documentação sugere (não está escrito): `Math.round(valor * 100)`, como na estimativa.
- Erros da Juma: ramificar por `code`, nunca pela mensagem (a documentação avisa que o status HTTP da chave inválida varia).
- Nada do `/detalhes` além das colunas acima é guardado: CPF e foto do comprovante (URL de 30 min) são descartados.

Variáveis (só servidor). As quatro da etapa 11 e uma nova:

```
MACHINE_PAYMENT_METHOD=   # forma_pagamento da corrida (D5); sem ela o botão fica desabilitado
```

Sem `MACHINE_PAYMENT_METHOD`, o painel mostra "Forma de pagamento da Juma não configurada". Assim ninguém chama entregador antes de a Juma responder qual código usar. Valores aceitos: `D B C X P H F R`.

## Servidor · `lib/delivery/courier.ts` (server-only)

- `callCourier(orderId, { confirmUnpaid, retryUncertain })`: lê o pedido com a sessão; se pago online e não `pago`, sem `confirmUnpaid` → `{ needsConfirm: "unpaid" }` (D3). Chama `courier_call_begin` com a sessão, depois a Juma, e grava com `courier_call_record` (service role). Logo depois de aberta, faz uma primeira atualização (status + detalhes + rastreio).
- `refreshCourierCall(callId, { force, minIntervalMs, reopen })`: se `checked_at` tem menos de `minIntervalMs` (30 s; 5 s no webhook) e não é `force`, não faz nada. Senão `GET status`; quando o status mudou ou faltam dados, também `detalhes`; com `tracking_url` vazio e chamada ativa, `links-rastreio`. Converte para o estado de `courier_call_state` e grava. Nunca lança: falha vira `error` e a última situação fica. Cancelamento pelo entregador que a Juma reabre (D13, `driverCancelReopens`): com `reopen` verdadeiro ou nos 3 minutos depois do cancelamento, grava `juma_status = 'T'` (redistribuindo), limpa entregador e `accepted_at`, deixa a chamada `ativa` com o aviso "o entregador cancelou; a Juma está procurando outro". Com `reopen` falso, ou depois dos 3 minutos, fecha como `cancelada`.
- `cancelCourier(callId, { motivoId?, actor })`: `courier_call_cancel_check` com a sessão; antes do aceite usa `motivo_id` 10; depois exige o motivo escolhido. Chama a Juma e grava `cancelada` (ou `conferir` quando a Juma não confirma e o pedido está sendo cancelado).
- `lib/delivery/courier-status.ts` (puro): mapa `status`/`fase` → rótulo do painel, `stage` do cliente e `courier_call_state` (tabela da spec); lista de motivos de cancelamento depois do aceite, com o texto da documentação: 2 Mudança de planos, 12 Condutor não está vindo, 34 Preciso alterar o endereço, 37 Condutor está demorando demais, 38 Condutor está parado, 39 Condutor pediu para eu cancelar, 40 Não consegui falar com o condutor, 41 Outro motivo (padrão). Os demais permitidos (1, 6, 18, 32, 33, 35, 36) são frases do ponto de vista do passageiro e ficam fora da lista. Antes do aceite a Juma só aceita o 10 ("Outros casos").

Server Actions em `app/admin/(panel)/pedidos/actions.ts`: `callCourierAction`, `refreshCourierAction`, `cancelCourierAction`, e `cancelOrder` com o parâmetro `cancelCourier`. Erros `CK051`–`CK058` traduzidos como os outros (`CK020` e `42501` já têm texto).

## Painel

- **Pedido** (`app/admin/(panel)/pedidos/[id]/page.tsx` + `components/admin/orders/courier-panel.tsx`, client):
  - Sem chamada e pedido em `pronto` de D1: resumo (partida, endereço, categoria, taxa cobrada) e "Chamar entregador". Desabilitado com o motivo quando falta configuração (loja, chaves, `MACHINE_PAYMENT_METHOD`).
  - Pago online e não `pago`: diálogo "O pagamento ainda não foi confirmado. Chamar mesmo assim?".
  - Chamada ativa: situação (rótulo), hora da última atualização, "Atualizar", entregador (nome, telefone com links de WhatsApp e ligação, placa, modelo), link de rastreio com "Copiar", "Cancelar entregador" (com lista de motivos depois do aceite e aviso de possível cobrança).
  - `incerta`: aviso para conferir no sistema da Juma e "Chamar mesmo assim".
  - `nao_atendida`/`cancelada`/`recusada`: aviso e "Chamar entregador" de novo.
  - `finalizada`: "Entregue pela Juma às HH:MM · R$ X" e "Marcar como entregue" (usa `advance_order`, D7).
  - Atualização automática: `setInterval` de 30 s só com chamada ativa e `document.visibilityState === "visible"`, chamando `refreshCourierAction`.
  - Diálogo de cancelar pedido: com chamada ativa, caixa "Cancelar o entregador também" marcada.
- **Linha do tempo do pedido**: junta `order_events` com as chamadas (chamado por, aceito, finalizado, cancelado por), ordenado por data, sem nova tabela de eventos.
- **Lista de pedidos**: selo com a situação da última chamada nos pedidos de entrega pela Juma (sem chamada, procurando, a caminho, entregue, não atendida). Lido da tabela, sem chamar a Juma.
- **Custo (P2)**: no pedido, "Cobrado do cliente: R$ X · Juma: R$ Y"; no CSV, "Entrega Juma (valor final)" e "Diferença", da última chamada `finalizada`.

## Webhook de status · `app/api/webhooks/juma/route.ts`

Documentação: `/pages/v2/entregas/webhooks/sobre.md` e `endpoint/*.md`. O evento de status traz `request_id` (o `id_mch`), `status_code`, `source_event_id` (igual nos reenvios), `will_reopen` (só em `C`) e os dados do entregador, com CPF, foto e chave Pix. A entrega é "pelo menos uma vez", com reenvio e bloqueio do webhook depois de muitas falhas. A assinatura `Signature-V2` é HMAC-SHA-512 com a chave da API; a documentação diz que, no de posição, a mensagem é o corpo inteiro, e não diz qual é no de status.

O corpo só serve de aviso, como na InfinitePay (etapa 12):

1. Sem `MACHINE_*` configuradas → 200 `disabled`.
2. Com `MACHINE_WEBHOOK_TOKEN`, a URL precisa trazer `?t=<token>` (comparação em tempo constante) → senão 401.
3. Corpo acima de 64 KB → 413.
4. `checkWebhookSignature(raw, Signature-V2, apiKey)` diz se bateu com o corpo cru (`raw`), com o corpo re-serializado (`reserialized`), se não bateu (`mismatch`) ou se não veio (`missing`). O resultado vai para o log; com `MACHINE_WEBHOOK_SIGNATURE=enforce`, `mismatch`/`missing` → 401. Até a Juma confirmar a conta e o log mostrar `raw` ou `reserialized` nos eventos reais, fica só no log (D12).
5. `parseStatusWebhook` lê só `request_id` (dígitos), `status_code` (1 ou 2 letras maiúsculas), `source_event_id` e `will_reopen`. Outro formato (posição, mensagens, JSON inválido) → 200 `ignored`.
6. `handleCourierWebhook`: última chamada com `machine_id = request_id`; nenhuma → `unknown`; fora de `ativa` → `closed`; senão `refreshCourierCall(id, { minIntervalMs: 5 s, reopen: will_reopen em C })` → `refreshed`. O freio de 5 s absorve reenvios e rajadas (e eventos forjados, que no máximo fazem o servidor perguntar à Juma). Sem índice novo: a tabela tem poucas linhas.
7. Log: só `request_id`, `status_code`, resultado e situação da assinatura; o corpo nunca. Erro do banco → 500, para a Juma reenviar.

O middleware só cobre `/admin` e `/auth`, então a rota é pública. Cadastro, consulta e remoção pela linha de comando: `npm run juma:webhook -- list | register [url] [solicitante|corrida] | status <id> | delete <id>` (`scripts/juma-webhook.ts`; a URL padrão é `NEXT_PUBLIC_SITE_URL/api/webhooks/juma?t=…`, e o token aparece mascarado). Usuário "empresa" não manda `responsavel`; a Juma aceita até 5 webhooks por tipo (código 101). A ocorrência `CF` (`CANCELLATION_FEE_CHARGED`) confirma que existe taxa de cancelamento.

## Site · `/pedido/[code]`

Ao abrir a página, o servidor procura a chamada ativa do pedido (pelo código e token, service role) e roda `refreshCourierCall` (freio de 30 s). Depois lê `get_order_courier` e mostra a situação em linguagem de cliente e o botão "Acompanhar entrega" (link da Juma, nova aba). Sem dados do entregador (D11). Como a linha do tempo (AD-016), não atualiza sozinha; o cliente recarrega.

## Testes

- **Webhook** (`tests/unit/courier-webhook.test.ts`, `tests/unit/juma-webhook-route.test.ts`): leitura do evento (descarta posição e formato estranho), assinatura crua, re-serializada, errada e ausente, `driverCancelReopens`, lista/cadastro/situação/remoção com os caminhos da documentação; rota com token, `enforce`, corpo grande, corpo de outro tipo, erro do banco → 500 e log sem o corpo.
- **Unitários** (`tests/unit/courier.test.ts`): corpo do `POST /entregas`; leitura da abertura (aberta, 200 sem `id_mch`, 400, código 8, 429 com `Retry-After`, 500 código 0, timeout); detalhes sem CPF; mapa de status (todos os códigos da spec e um desconhecido); `external_id` com sufixo; `MACHINE_PAYMENT_METHOD` inválida.
- **Integração** (`tests/integration/courier.test.ts`, projeto real, **sem chamar a Juma**): `courier_call_begin` recusa fora de `pronto` (`CK020`), retirada, encomenda e loja sem configuração; atendente de outra loja recebe `42501`; duas chamadas seguidas → `CK054`; `incerta` sem e com `p_retry_uncertain`; `authenticated` e `anon` não escrevem em `courier_calls` nem executam `courier_call_record`; `get_order_courier` não devolve entregador e exige token; trigger de guarda. `rls.test.ts` ganha `courier_calls`.
- **Juma de verdade**: `npm run juma:check -- --dispatch` abre e cancela uma entrega, e **só roda com a URL de homologação** (`api-vendas.`); recusa a URL de produção. O teste em produção, se não houver homologação, é combinado com a Juma e feito à mão (README).

## Deploy

1. Migration no projeto antes do deploy (só acrescenta; o código antigo não lê nada novo).
2. `MACHINE_PAYMENT_METHOD` na Vercel quando a Juma responder (até lá o botão fica desabilitado, e o resto da etapa funciona).
3. Deploy; conferir no painel um pedido em `pronto` de delivery.
4. Webhook (opcional, com ok do Leonardo): gerar `MACHINE_WEBHOOK_TOKEN` na Vercel e no `.env.local`, deploy, `npm run juma:webhook -- register`, conferir com `list` e `status <id>`. Depois de alguns eventos reais, olhar no log da Vercel a situação da assinatura; se for sempre `raw` ou `reserialized`, ligar `MACHINE_WEBHOOK_SIGNATURE=enforce`.
