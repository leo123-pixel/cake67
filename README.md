# cake67

Site de pedidos e painel da doceria Cake 67 (Campo Grande - MS). Next.js 15 (App Router) + Supabase, hospedado na Vercel.

A especificação completa está em `.specs/project/SPEC.md`; o estado e as decisões de cada etapa, em `.specs/project/STATE.md`. As regras do repositório estão no `CLAUDE.md`.

```bash
npm run dev
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:integration   # contra o projeto Supabase real (precisa do .env.local)
```

## Pagamentos

Pagamento online pelo **Checkout Integrado da InfinitePay** (Pix e cartão de crédito), etapa 12. Spec: `.specs/features/12-infinitepay/`.

### O que paga online e o que continua no WhatsApp

| Pedido | Como finaliza |
| --- | --- |
| Só vitrine, retirada | **Pagar agora** no site (ou "Prefiro combinar no WhatsApp") |
| Só vitrine, entrega com taxa calculada pela Juma | **Pagar agora** no site (total = itens + entrega) |
| Entrega com taxa "a combinar" (a Juma não calculou) | WhatsApp |
| Qualquer encomenda (bolo por kg, cento, kit) | WhatsApp |
| Loja sem conta InfinitePay ou sem chave no servidor | WhatsApp |

Cada loja é um CNPJ e tem a **própria conta InfinitePay**. A primeira ligada é a **Jeribá** (`cake-zsf`).

### Fluxo

1. O cliente envia o pedido. O `create_order` grava o pedido e reserva o estoque da vitrine, como antes.
2. O site chama `POST /api/checkout` com o código e o token do pedido. O servidor:
   - lê o valor no banco (`total_cents`, nunca vindo do navegador);
   - cria o link em `POST https://api.checkout.infinitepay.io/links`, com `single_payment: true`, `valid_until` de 60 minutos, Pix e cartão, e `assured_installments: 0`;
   - grava o `checkout_url` e redireciona o cliente.
3. O cliente paga na página da InfinitePay. A reserva do pedido dura pelo menos até o link vencer (+5 min).
4. A InfinitePay chama o webhook `POST /api/webhooks/infinitepay`. O webhook **não tem assinatura**, então o servidor:
   - grava o corpo bruto em `payment_events`;
   - confirma em `POST /payment_check` (timeout de 700 ms);
   - chama `settle_online_payment` no banco. O banco confere se o `order_nsu` existe e se o `amount` confirmado é o valor cobrado. Um `transaction_nsu` repetido não faz nada (é `UNIQUE`).
   - Respostas: **200** = tratado ou nada a fazer. **400** = tentar de novo (não pago ainda, `payment_check` não respondeu, chave ausente).
5. O cliente clica em "Continuar" e volta por `/api/pagamento/retorno/<código>/<token>`. Os parâmetros dessa URL não são confiáveis: o servidor só os usa para rodar o mesmo `payment_check` (caso o webhook atrase). Depois leva o cliente a `/pedido/<código>`, que mostra o status e o comprovante.
6. O painel avisa em tempo real (som e título da aba) e mostra o selo **Pago**. O pedido continua `novo` até a equipe confirmar: o estoque já estava reservado desde o passo 1, e pagar não mexe no estoque de novo.

Situações especiais (o pagamento vai para **Pagamento a conferir** no painel, com o motivo):

- valor confirmado diferente do cobrado;
- segundo pagamento do mesmo pedido;
- pagamento de pedido cancelado;
- reserva expirada sem estoque.

A API da InfinitePay **não faz estorno**. O estorno é feito pelo App ou pela Conta Web, e o painel avisa ao cancelar um pedido pago.

**Parcelamento:** a InfinitePay não deixa limitar parcelas no link (o cartão mostra até 12x). Com `assured_installments: 0`, os juros do parcelamento ficam com o cliente e a loja recebe o valor cheio. O painel mostra o valor do pedido e o valor pago com juros.

Expiração: o `pg_cron` roda `expire_orders` a cada 5 minutos (e também a cada leitura de pedido). Link vencido vira "Link de pagamento expirado" e o cliente pode gerar outro. Pedido vencido volta o estoque, como sempre.

### Variáveis de ambiente (Vercel, só servidor)

| Variável | Para quê |
| --- | --- |
| `INFINITEPAY_API_KEY_<TAG>` | Chave da conta de cada loja. A tag vai em maiúsculas, com `-` trocado por `_`. Jeribá: `INFINITEPAY_API_KEY_CAKE_ZSF`. |
| `INFINITEPAY_HANDLE` + `INFINITEPAY_API_KEY` | Atalho para uma conta só (vale para a loja com essa InfiniteTag). |
| `NEXT_PUBLIC_PAYMENT_MODE` | `whatsapp` desliga o pagamento online no site inteiro. Vazio ou `infinitepay` = ligado onde houver conta e chave. |
| `NEXT_PUBLIC_SITE_URL` | Base do `redirect_url` e do `webhook_url`. Em produção: `https://www.cake67.com.br`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Já existia. O webhook e o checkout gravam com ela. |

A InfiniteTag (sem o `$`) é configurada em **Painel → Lojas → (loja) → Pagamento online**. O painel mostra se a loja está **Ativa**, **Sem chave no servidor** (com o nome da variável que falta) ou **Desligada**. A chave nunca vai para o banco, para o navegador nem para `NEXT_PUBLIC_*`.

Para criar a chave: Conta Web ou App InfinitePay → Configurações do Checkout → ativar **Checkout Integrado** → criar API Key (começa com `inchk_` e aparece uma vez só). A chave precisa ser da mesma conta da InfiniteTag, senão a API responde 403.

```bash
vercel env add INFINITEPAY_API_KEY_CAKE_ZSF production
```

Depois de cadastrar a chave, reimplante (`vercel --prod` ou um novo deploy pela `main`).

### webhook_url em produção

A `webhook_url` vai **em cada link criado**, montada a partir de `NEXT_PUBLIC_SITE_URL`: `https://www.cake67.com.br/api/webhooks/infinitepay`. Não há cadastro no painel da InfinitePay. Ela precisa ser **pública e com HTTPS**:

- Em produção (`www.cake67.com.br`) funciona direto.
- Os previews da Vercel pedem login (Deployment Protection) e a InfinitePay recebe 401. Para testar num preview, use a Protection Bypass for Automation da Vercel ou teste em produção.
- `localhost` não recebe webhook. Use o retorno (passo 5), que confirma sozinho, ou um túnel HTTPS (`cloudflared tunnel --url http://localhost:3000`) com `NEXT_PUBLIC_SITE_URL` apontando para ele.
- Um link guarda a `webhook_url` de quando foi criado. Se o domínio mudar, os links abertos continuam avisando o endereço antigo por até 60 minutos.

### Testar com um link real de R$ 1,00

A InfinitePay não tem sandbox. O teste é uma compra real de valor baixo (mínimo R$ 1,00), estornada depois.

1. Ponha a chave da Jeribá na Vercel (produção) e reimplante.
2. No painel, crie um produto de vitrine de teste a **R$ 1,00**, só na Jeribá, com estoque 1.
3. No site, escolha a Jeribá, coloque o produto no carrinho, retirada, **Pagar agora**.
4. Pague com Pix. Ao clicar em "Continuar", a página do pedido deve mostrar **Pagamento recebido**.
5. Confira:
   - no painel, o pedido tem o selo **Pago**, a forma, o valor e o comprovante;
   - o **Registro da InfinitePay** mostra `link_created`, `received` e `settled_ok`;
   - a resposta completa do `/links` aparece nos logs da Vercel (`infinitepay /links`).
6. Cancele o pedido no painel, estorne pelo App InfinitePay e apague o produto de teste.

### Simular o webhook localmente

Com `npm run dev` rodando e um pedido que já abriu o link (o id do pedido está na URL do painel):

```bash
scripts/simulate-webhook.sh <id-do-pedido>
```

Com transações inventadas, a resposta esperada é `400 {"outcome":"not_paid"}`: o `payment_check` diz que não foi pago e nada muda. É a recusa funcionando. Passando o `transaction_nsu` e o `slug` de um pagamento real (estão na URL de retorno e no App), a primeira chamada responde `200 {"outcome":"paid"}` e as seguintes `200 {"outcome":"duplicate"}`.

```bash
scripts/simulate-webhook.sh <id-do-pedido> <transaction_nsu> <slug> https://www.cake67.com.br
```

Os testes que não dependem da InfinitePay estão em `tests/unit/infinitepay.test.ts` e `tests/unit/payments-webhook.test.ts` (`npm run test`), e as regras no banco estão em `tests/integration/payments.test.ts` (`npm run test:integration`).

## Entregas pela Juma

A **Juma Entregas** roda na plataforma Machine (API v2, "Entregas"). O site usa a Juma em dois momentos:

- **Etapa 11 (taxa):** no checkout, o servidor pede uma estimativa (`POST /entregas/estimativas`) da loja até o endereço do cliente e grava em `delivery_quotes`. O `create_order` lê a taxa pelo id; o navegador nunca manda valor.
- **Etapa 15 (chamar o entregador, AD-030):** no painel, o pedido em **Pronto** ganha o bloco **Entregador Juma** com o botão **Chamar entregador**. Spec: `.specs/features/15-juma-dispatch/`.

### Quais pedidos

Só pedidos de entrega pela Juma: delivery ou vitrine com entrega. Ficam de fora a encomenda (vai no carro da loja, AD-023) e a retirada. O botão só aparece com o pedido em **Pronto**. O status do pedido continua manual: quando a Juma finaliza, a equipe marca **Entregue**.

### Fluxo da chamada

1. A equipe clica em **Chamar entregador**. Se o pagamento online ainda não foi confirmado, o painel avisa e pergunta de novo (não bloqueia).
2. `courier_call_begin` (banco, sessão da equipe) confere loja, status, tipo de entrega, endereço em campos, loja configurada e se já existe chamada ativa. Grava a chamada em `courier_calls` como `abrindo` e devolve os dados que vão para a Juma, lidos do banco.
3. O servidor abre a entrega em `POST /entregas` com o endereço da loja, o do cliente (rua, número, complemento, bairro, referência), nome e telefone do cliente e o código do pedido (`id_externo`: o código, ou `C67-000123-2` na segunda tentativa).
4. A resposta é gravada com a service role (`courier_call_record`):
   - `ativa`: a Juma abriu (`id_mch`);
   - `recusada`: a Juma recusou, com o motivo;
   - `incerta`: sem resposta clara (timeout ou erro 500). O painel pede para conferir no sistema da Juma antes de chamar de novo, para não vir dois entregadores.
5. Com a aba do pedido aberta, o painel pergunta a situação a cada 30 s (`GET /entregas/{id}/status`, depois detalhes e link de rastreio quando algo muda). O servidor tem o mesmo freio de 30 s por chamada, então várias abas não multiplicam as perguntas.
   Com o webhook de status cadastrado (abaixo), a Juma avisa quando a situação muda e o servidor pergunta na hora (freio de 5 s). O corpo do aviso não é guardado: ele traz CPF, foto e chave Pix do entregador.
   Se o entregador desiste e a Juma volta a procurar outro, a chamada continua ativa como **Procurando entregador** (com `will_reopen` do webhook ou nos 3 minutos depois do cancelamento); depois disso, fecha como cancelada.
6. A página do cliente (`/pedido/<código>`) mostra só a etapa (procurando, a caminho da loja, saiu, entregue) e o botão **Acompanhar entrega** com o link da Juma. Ao abrir, ela pergunta à Juma com o mesmo freio. Nenhum dado do entregador aparece na página.
7. **Cancelar entregador** (painel): antes do aceite a Juma só aceita o motivo 10; depois do aceite a equipe escolhe o motivo e o painel avisa que pode haver taxa. Ao cancelar o pedido, a caixa **Cancelar o entregador da Juma também** vem marcada. Se a Juma não confirmar o cancelamento, a chamada fica **Conferir na Juma**.

Uma chamada ativa por pedido (índice único no banco). Com chamada ativa, o endereço e a loja do pedido não mudam (`CK056`).

### Variáveis de ambiente (Vercel, só servidor)

| Variável | Para quê |
| --- | --- |
| `MACHINE_API_URL` | Base da API. Produção: `https://api.taximachine.com.br/api/v2/integracao`. Homologação: `https://api-vendas.taximachine.com.br/api/v2/integracao`. |
| `MACHINE_API_KEY`, `MACHINE_USERNAME`, `MACHINE_PASSWORD` | Chave (`api-key`) e login (Basic) da empresa na Juma. Já usadas na etapa 11. |
| `MACHINE_WEBHOOK_TOKEN` | Texto aleatório (`openssl rand -hex 24`). A URL cadastrada na Juma leva `?t=<token>`; sem ele a rota recusa. Vazio: a rota aceita sem token. |
| `MACHINE_WEBHOOK_SIGNATURE` | `enforce` recusa aviso com `Signature-V2` errada ou ausente. Vazio: só registra no log se bateu. Ligar só depois de ver no log que os eventos reais batem. |
| `MACHINE_PAYMENT_METHOD` | Etapa 15: `forma_pagamento` da corrida (`D`, `B`, `C`, `X`, `P`, `H`, `F` ou `R`). `F` (Faturado), confirmada com a Juma. Pôr na Vercel quando o primeiro teste estiver combinado com a Juma. Sem ela, o painel mostra que chamar pelo painel ainda não está ligado e o resto funciona. |

Cada loja precisa do endereço em campos (rua, número, bairro) e da categoria da Juma em **Painel → Lojas → (loja)**. Sem isso, o painel avisa antes do clique e o banco recusa (`CK052`).

### Testar

- Regras sem a Juma: `npm run test` (`tests/unit/courier.test.ts`, e o webhook em `courier-webhook.test.ts` e `juma-webhook-route.test.ts`) e `npm run test:integration` (`tests/integration/courier.test.ts`: status, uma chamada por pedido, `incerta`, o que só a service role grava, o que o cliente vê e a guarda do endereço). Nenhum dos dois chama a Juma.
- Formas de pagamento liberadas para a empresa: `npm run juma:check -- empresa` mostra a empresa do login e as letras que a Juma habilitou nela, e diz se `MACHINE_PAYMENT_METHOD` está entre elas (o erro 43 ao chamar o entregador é exatamente isso). Se o login enxergar mais de uma empresa, não lista nenhuma.
- Login e estimativa na Juma: `npm run juma:check` (lista as categorias) e `npm run juma:check -- "Rua da loja" número "Bairro da loja" "Rua" número "Bairro"` (estima uma entrega). Não chama entregador.
- Chamada de verdade: a Juma não tem sandbox público. O teste é combinado com a Juma, de preferência na homologação (`api-vendas.`):
  1. Ponha `MACHINE_PAYMENT_METHOD` na Vercel (ou no `.env.local` para testar local) e reimplante.
  2. Faça um pedido de delivery para um endereço perto da loja, confirme e marque **Pronto**.
  3. Clique em **Chamar entregador** e confira: selo **Procurando entregador**, chamada no histórico e, na página do cliente, a etapa.
  4. Antes de alguém aceitar, clique em **Cancelar entregador** (motivo 10) e confira o selo **Entregador cancelado**.
  5. Cancele o pedido de teste.

### Webhook de status

Rota: `POST /api/webhooks/juma`. Ligar só com o ok do Leonardo:

1. Gere o token e ponha `MACHINE_WEBHOOK_TOKEN` na Vercel (produção) e no `.env.local`; reimplante.
2. `NEXT_PUBLIC_SITE_URL=https://www.cake67.com.br npm run juma:webhook -- register solicitante` cadastra `https://www.cake67.com.br/api/webhooks/juma?t=<token>` como webhook de `status`. O `solicitante` só está ali porque o esquema da API exige o campo de todos; para o usuário "empresa" da Cake 67, a Juma troca pela própria empresa.
3. Confira com `npm run juma:webhook -- list`: o webhook deve aparecer **sem** `(solicitante)` no fim, porque a Juma não devolve o responsável para usuário "empresa". Se aparecer `(solicitante)`, apague na hora com `delete <id>`: seria um webhook da central inteira. Depois, confira a situação com `npm run juma:webhook -- status <id>` (ativo, bloqueado temporária ou definitivamente). Para tirar: `npm run juma:webhook -- delete <id>`.
4. Nos logs da Vercel, cada aviso aparece como `juma webhook <id> <status>: refreshed|closed|unknown (signature raw|reserialized|mismatch|missing)`. Se for sempre `raw` ou `reserialized`, ligue `MACHINE_WEBHOOK_SIGNATURE=enforce`.

Sem o webhook, nada muda: a situação vem pela consulta de 30 s.

### Falta confirmar com a Juma

- Qual mensagem entra no HMAC do `Signature-V2` no webhook de status (no de posição é o corpo inteiro).
- Valor da taxa de cancelamento depois do aceite.
- Se cada loja precisa de cadastro próprio.
