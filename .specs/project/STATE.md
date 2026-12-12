# State

**Last Updated:** 2026-12-12
**Current Work:** Etapa 22 (cupom só no Pix, AD-038, 2026-12-11, branch `claude/adoring-allen-3eqaau`): spec, design e tarefas em `.specs/features/22-pix-only-coupons/`. Migration `20261212170405_pix_only_coupons.sql` validada num Postgres 16 local com todas as migrations e o seed (23 checagens, ver tasks). Código, testes unitários (454), typecheck, lint e build prontos; `tests/integration/pix-only-coupons.test.ts` escrito e não rodado. PR #82 aberto para a `main` (2026-12-12). Migration aplicada no projeto pelo conector em 2026-12-12, antes do deploy (versão `20261212170405`; depois: colunas e checks criados, nenhum cupom só no Pix, nenhum pedido com desconto de Pix, anon não executa `pix_discount_percent` nem `format_brl`, nenhum aviso novo nos advisors de segurança). `npm run test:integration` passou inteiro (Leonardo, 2026-12-12: 23 arquivos, 159 testes, com os 5 de `pix-only-coupons`). Falta: merge e deploy, e um pagamento real pequeno no Pix com cupom só no Pix. Antes: Etapa 21 (cupom de desconto, AD-037, 2026-12-11, branch `claude/zen-hypatia-7bz4y9`): spec, design e tarefas em `.specs/features/21-coupons/`. Migration `20261211124303_coupons.sql` validada num Postgres 16 local com todas as migrations e o seed (46 checagens: prévia como anon, porcentagem, valor fixo, teto nos produtos, taxa de entrega intacta, divisão proporcional e um uso, mínimo, lugares, validade, limite de usos, uma vez por cliente, cancelado/expirado devolvendo o uso, erro sem deixar pedido nem mexer no estoque, Natal, `create_order` antigo, relatório). Código, testes unitários (446) e build prontos; `tests/integration/coupons.test.ts` escrito. Migration aplicada no projeto pelo conector em 2026-12-11, antes do deploy (versão `20261211124303`; funções trocadas conferidas por hash contra o repositório antes; depois: os 310 pedidos com desconto 0 e o mesmo total, anon não lê `coupons`, só executa `quote_coupon`). `npm run test:integration` passou inteiro (Leonardo, 2026-12-11), depois de acertar os testes de relatório, encomenda de Natal e cupons. PR para a `main` com o ok do Leonardo. Falta: conferir o deploy (cadastrar um cupom em Cupons e usar no checkout). Os 326 pedidos "QA peça" que o teste de peças deixa no banco (entram no relatório) foram apontados ao Leonardo. Antes: Etapa 20 (encomenda de Natal, AD-036, 2026-12-09, branch `claude/bold-faraday-45txfa`): pedida pelo Leonardo para vender os chocotones também por encomenda. Spec, design e tarefas em `.specs/features/20-natal-preorder/`. Migration `20261209210923_natal_preorder.sql` validada num Postgres 16 local com todas as migrations e o seed (cotação, retirada sem estoque, entrega pela Juma, antecedência, mistura com pronta entrega e com kit, divisão, loja sem encomenda, vencimento sem mexer no estoque, produto sem encomenda, `create_order` antigo). Código, testes unitários (425) e build prontos; `tests/integration/natal-preorder.test.ts` escrito. Ensaiada no projeto num bloco desfeito no fim (2026-12-09, todos os casos esperados, banco igual depois). Migration aplicada no projeto pelo conector em 2026-12-09, antes do deploy (versão `20261209210923`; funções conferidas por hash contra o repositório, anon lê a coluna, os 4 chocotones com encomenda e 24 h). Falta: PR e deploy (ok do Leonardo dado), `npm run test:integration`, o horário da Jeribá em Lojas (está todo vazio, então a Jeribá não aceita encomenda com data) e marcar Estiva e Afonso Pena nos chocotones. Antes: Etapa 19 (produto na vitrine e no Delivery, AD-035, 2026-12-09, branch `claude/bold-faraday-45txfa`): pedida pelo Leonardo, que precisava duplicar o produto para vender nos dois lugares. Spec, design e tarefas em `.specs/features/19-vitrine-and-delivery/`. Migration `20261209162547_vitrine_and_delivery.sql` validada num Postgres 16 local com todas as migrations e o seed (preenchimento, gatilho nos dois sentidos, canais, pedidos por retirada e entrega, recusas). Código, testes unitários (420) e build prontos; `tests/integration/vitrine-and-delivery.test.ts` escrito. Migration ensaiada no projeto num bloco desfeito no fim (todos os casos esperados) e aplicada pelo conector em 2026-12-09, antes do deploy (versão `20261209162547`; os 3 produtos de Delivery seguem só no Delivery). PR #74 mergeado e em produção (2026-12-09). `npm run test:integration` passou (Leonardo, 2026-12-09) depois do PR #75, que lança estoque nos testes de operação e relatório (o crunch-cake estava sem estoque). Falta: o Leonardo marcar "Delivery" nos produtos que vão para os dois. Antes: estoque por loja com quantidade digitável e toques no −/+ somados numa gravação só (`lib/stock-sync.ts`), PR #73 mergeado e em produção (2026-12-09; o Leonardo testou no painel e funcionou). Antes: fotos de Natal no iPhone e endereço da loja no carrinho do celular (PR #72), moldura e fotos novas dos chocotones (PR #71), todos em produção em 2026-12-09. Antes: Cache do catálogo (AD-034, 2026-12-09, branch `claude/bold-faraday-45txfa`): antes do dia de muitas visitas, o teste de carga mostrou que o site lia o banco a cada visita (teto de uns 43 páginas/s). A primeira tentativa (cache de dados do Next com tag) derrubou a API do Supabase por uns 15 min na madrugada de 2026-12-09: ao vencer, cada visita disparou sua própria atualização (cerca de 57 mil pedidos em 1 minuto), e o teste rodou numa prévia que usa o mesmo banco do site oficial. O cache seguro (`lib/catalog-cache.ts`) foi testado só localmente: 8.300 páginas com 100 e 200 visitantes geraram 103 pedidos ao banco, e com o banco desligado por 60 s o site seguiu sem erro mostrando a última versão. PR #70 mergeado e em produção (2026-12-09; Supabase respondendo em 15 a 30 ms depois). Nunca rodar teste de carga pesado numa prévia, porque ela usa o banco de produção. Antes: Etapa 18 (Natal 2026, AD-033, 2026-12-09, branch `claude/bold-faraday-45txfa`): área de Natal com os 4 chocotones da Jeribá, pedida pelo Leonardo com o catálogo em PDF. Spec, design e tarefas em `.specs/features/18-natal/`. Migration `20261209043303_seasonal_products.sql` ensaiada no projeto num bloco desfeito no fim (todos os casos esperados, banco igual depois). Código, testes unitários e build prontos; `tests/integration/natal.test.ts` escrito. Fotos dos chocotones tiradas do PDF (página 9) em `supabase/seed-images/`. Migration aplicada no projeto pelo conector em 2026-12-09, antes do deploy (versão `20261209043303`; anon lê a coluna). Categoria Chocotones e os 4 produtos criados pelo conector, escondidos e só na Jeribá (canal `sazonal` conferido). Falta: o Leonardo rodar `npm run seed` e `npm run test:integration`, lançar o estoque na Jeribá e então ativar os produtos. Antes: Cardápio do Canva (2026-12-09): 55 produtos novos de vitrine com foto, ativos e sem estoque (PR #65 e #66, fotos sem estourar o card). Antes: Etapa 17 (tipo "Delivery" no produto, AD-032, 2026-12-08, branch `claude/bold-faraday-45txfa`): pedida pelo Leonardo, que precisou criar a categoria "Delivery" para o produto aparecer no Delivery. Spec, design e tarefas em `.specs/features/17-delivery-products/`. Migration `20261208221248_delivery_products.sql` ensaiada no projeto num bloco desfeito no fim (todos os casos esperados). Código, testes unitários e build prontos. Migration aplicada no projeto pelo conector em 2026-12-08, antes do deploy (versão `20261208221248`; Copo Palha, Coxinha de costela e Tiramissú marcados como Delivery). PR #63 mergeado e em produção desde 2026-12-08 (deploy sem erros nos logs; os 3 produtos aparecem no site). `npm run test:integration` passou inteiro (Leonardo, 2026-12-08). Falta: mover Copo Palha, Coxinha de costela e Tiramissú para categorias comuns com o tipo Delivery e excluir a categoria "Delivery". Antes: `npm run test:integration` da etapa 16 passou inteiro (Leonardo, 2026-12-08). Etapa 16 (atendente que cadastra os produtos da própria loja, AD-031, 2026-12-08, branch `claude/bold-faraday-45txfa`): pedida pelo Leonardo para a atendente da Loja 3. Spec, design e tarefas em `.specs/features/16-attendant-products/`. Migration `20261208211918_attendant_products.sql` ensaiada no projeto num bloco desfeito no fim (todos os casos esperados, banco igual depois). Código, testes unitários e build prontos; `tests/integration/attendant-products.test.ts` escrito. Migration aplicada no projeto pelo conector em 2026-12-08, antes do deploy (versão `20261208211918`). PR #61 mergeado e em produção desde 2026-12-08 (deploy sem erros nos logs; site e login do painel respondendo). Falta: marcar "Pode cadastrar produtos da loja" para a atendente da Jeribá em Usuários e conferir com ela um produto novo com foto. Antes: Correção do link de convite e de nova senha (2026-12-08, branch `claude/bold-faraday-45txfa`, L-026): o convite de uma funcionária deu "Link inválido ou expirado". `/auth/confirm` agora só mostra a página com o botão "Criar minha senha" e o token é usado no toque do botão. PR #59 mergeado e em produção desde 2026-12-08 (conferido no site: o link abre a página com o botão). Falta: gerar um link novo para ela em Usuários ("Gerar link"; o convite já criou o login e a linha em `staff`, então sai um link de nova senha), enviar pelo WhatsApp e ver ela entrar. Antes: Etapa 15 (chamar o entregador da Juma pelo painel, AD-030): spec aprovada pelo Leonardo em 2026-12-07 (`.specs/features/15-juma-dispatch/spec.md`). Falta perguntar à Juma: forma de pagamento da corrida (proposta "F", Faturado), webhook de entregas, taxa de cancelamento, significado dos motivos de cancelamento, login de homologação e cadastro por loja. Design e tarefas escritos em 2026-12-07 (`design.md`, `tasks.md`): tabela `courier_calls` com uma chamada ativa por pedido, funções no banco para as regras, dados da Juma gravados só pela service role, situação por consulta com freio de 30 s, `MACHINE_PAYMENT_METHOD` nova (sem ela o botão fica desabilitado). T1 feita (documentação da Machine: rastreio por parada, motivos de cancelamento, webhook de status existe mas sem cadastro nem assinatura documentados, há taxa de cancelamento) e T2 feita: migration `20261207183007_courier_calls.sql` validada num Postgres local, ensaiada no projeto num bloco desfeito e aplicada pelo conector em 2026-12-07 (só acrescenta; o site no ar não usa nada dela ainda). T3 a T6 feitas em 2026-12-07 (tipos, cliente da Juma para abrir/situação/detalhes/rastreio/cancelar, `lib/delivery/courier-status.ts`, `lib/delivery/courier.ts` e as actions `callCourierAction`, `refreshCourierAction`, `cancelCourierAction`; `cancelOrder` cancela o entregador junto), com testes unitários (T11). T7 e T8 feitas em 2026-12-07: bloco "Entregador Juma" na página do pedido (chamar, situação, entregador, rastreio, atualizar, cancelar), chamadas no histórico, selo na lista e caixa "Cancelar o entregador também" ao cancelar o pedido. Sem `MACHINE_PAYMENT_METHOD` na Vercel o bloco só avisa que chamar pelo painel ainda não está ligado. T9 feita em 2026-12-07: a página do pedido do cliente mostra a etapa da entrega e o botão "Acompanhar entrega" (link da Juma), sem dados do entregador. T12 e T14 em 2026-12-07: `tests/integration/courier.test.ts` escrito (falta o Leonardo rodar `npm run test:integration`) e README com a seção "Entregas pela Juma". Aviso de privacidade (`settings.privacy_text`) atualizado pelo conector com o ok do Leonardo (2026-12-07): diz o que vai para a Juma ao chamar o entregador; já aparece em /privacidade. T10 feita em 2026-12-07: custo real da Juma no pedido ("Cobrado do cliente · Juma") e colunas "Entrega Juma (valor final)" e "Diferença" no fim do CSV de pedidos. `npm run test:integration` passou inteiro (Leonardo, 2026-12-07) e o PR #54 foi mergeado na `main` e está em produção desde 2026-12-07. Webhook de status acrescentado à etapa a pedido do Leonardo (2026-12-07, T16 a T18, branch `claude/wonderful-archimedes-j2rd16`): rota `POST /api/webhooks/juma`, `npm run juma:webhook` (list, register, status, delete), variáveis `MACHINE_WEBHOOK_TOKEN` e `MACHINE_WEBHOOK_SIGNATURE`, e a reabertura quando o entregador desiste. Sem migration. PR #55 mergeado e em produção (2026-12-07); `MACHINE_WEBHOOK_TOKEN` na Vercel e a rota recusa aviso sem token (401, conferido). O primeiro cadastro na Juma (T19) voltou pedindo `responsavel`; o login é usuário "empresa" da Cake 67 (Leonardo) e o esquema da API exige o campo de todos (D14), e o cadastro foi com `solicitante`: webhook `8075` cadastrado em 2026-12-07, sem responsável no `list` (usuário "empresa") e com o token na URL. Falta ver os primeiros avisos reais nos logs da Vercel antes de ligar `MACHINE_WEBHOOK_SIGNATURE=enforce`. `MACHINE_PAYMENT_METHOD` foi para a Vercel e a primeira chamada real (C67-001029) voltou com o código 43: `F` ainda não está liberado para a empresa Cake 67 na Juma (2026-12-07). `npm run juma:check -- empresa` mostra as formas liberadas. A Juma liberou `F` e a chamada C67-001029-2 foi aceita, mas o painel não mostrava o entregador: `/status` é só da central e devolve 67 para o login "empresa". Corrigido na branch (D15, T20): a atualização lê a situação e o entregador de `/detalhes`. Decidido pelo Leonardo (2026-12-07): forma de pagamento `F` (Faturado, confirmada com a Juma) e login de produção, sem homologação (a T13 sai; o primeiro teste é manual, combinado com a Juma). O login é usuário "empresa" da Cake 67 (D14), então a entrega não precisa de `empresa_id`. Falta: conferir no painel um pedido de delivery em Pronto e o CSV de pedidos; perguntas à Juma (conta da assinatura do webhook, taxa de cancelamento, unidade do valor final, cadastro por loja). Antes: Calculadora de convidados pelo catálogo (AD-029, 2026-12-04): PR #51 mergeado na `main`. Cada tamanho serve de 100 g a 150 g por pessoa sobre o peso do catálogo (Retangular G de 8 kg: 53 a 80 pessoas), a régua para em 80 e acima disso o site manda falar com a loja; desenhos SVG dos tamanhos na calculadora da home e como seletor de tamanho em /encomendas. A cobrança continua pelas faixas de peso antigas até a cliente confirmar os pesos do catálogo (B-002). Falta conferir no site no ar: mudar os convidados na home e trocar de tamanho pelos desenhos em /encomendas. Antes: Endereço exibido das lojas com bairro (2026-12-04): `stores.address` da Estiva virou "Rua Estiva, 200 - Universitário" e o da Afonso Pena "Av. Afonso Pena, 2716 - Centro", no padrão da Jeribá, a pedido do Leonardo. Alterado no projeto pelo conector (o site lê do banco, então já vale) e no `seed.sql` (PR #49 mergeado na `main`). O bairro de entrega da Estiva (`address_district`, enviado à Juma como `bairro_partida`) também passou de "Vila Santo Eugênio" para "Universitário" pelo conector, a pedido do Leonardo; rua e número não mudaram. Falta conferir uma cotação de entrega a partir da Estiva no checkout. Antes: "Quero participar" do Cakelovers leva ao grupo da comunidade no WhatsApp (AD-028, 2026-12-03): PR #47 mergeado na `main`. Falta conferir no site no ar: clicar em "Quero participar" e ver que abre o convite do grupo certo. Antes: Opção "Especial" no cadastro de bolo do painel (AD-027, 2026-12-03): PR #45 mergeado na `main`. Os 10 bolos marcados no cadastro de 2026-11-23 continuam "Especial" até alguém desmarcar no painel. Falta conferir no painel: desmarcar "Especial" num bolo, salvar e ver a etiqueta sumir da home. Antes: Topo da home atualizado (AD-026, 2026-12-03), PRs #40, #41, #42 e #44 mergeados na `main`: selo giratório corrigido (lia "CAKEFEITO À MÃO" em vez de "CAKE67 · FEITO À MÃO", L-025), texto novo do hero escolhido pelo Leonardo, botão "Delivery" (leva a `#delivery`), botões encurtados para caber numa linha e link para o @cake67cg no lugar dos "89,7 mil no Instagram". Falta conferir no site no ar. Antes: Prazo de encomenda 36h (AD-025, 2026-12-03): migration `20261203004407_lead_time_36h` aplicada no projeto pelo conector; todas as encomendas (bolo_kg, cento, kit, inclusive os personalizados que estavam com 72h) ficaram com 36h e o padrão de produto novo é 36. O site no ar já mostra 36h (lê do banco). No repositório só mudam o padrão do formulário do painel, o seed e o SPEC; falta PR e deploy disso. Antes: Loja sem encomenda (AD-024, 2026-12-03) na branch `claude/kind-knuth-ag2n34`: `stores.accepts_made_to_order`, desligado na Loja 3 (Jeribá); o banco recusa encomenda nela com `CK019` e o site não a oferece para a encomenda. Código, testes unitários e build prontos. Migration `20261203002057_store_made_to_order` aplicada no projeto pelo conector em 2026-12-03, antes do deploy (Jeribá desligada, trigger criado, anon lê a coluna). `npm run test:integration` passou inteiro (Leonardo, 2026-12-03). PR #38 mergeado e em produção; o Leonardo conferiu no site que a Jeribá não aparece mais na encomenda (2026-12-03). Antes: Etapa 14 (checkout dividido, AD-023) na branch `claude/kind-knuth-ag2n34` (2026-12-02): carrinho com delivery ou vitrine e encomenda vira dois pedidos ligados (`checkout_id`) numa chamada só (`create_checkout`), cada parte com sua loja; encomenda com entrega só pela loja do carro (Afonso Pena) com a tabela própria (R$ 20 até 4 km, + R$ 5 por km começado até 7 km, acima disso a combinar); CEP pelo ViaCEP; encomenda paga online; partes da mesma loja pagam num link só. Código, testes unitários e build prontos. Migration `20261202203912_split_checkout` aplicada no projeto pelo conector em 2026-12-02, antes do deploy (`create_order` não muda); funções conferidas por hash contra o repositório. `npm run test:integration` passou inteiro, com `split-checkout.test.ts` (Leonardo, 2026-12-02). Falta: PR e deploy, revisar o texto de privacidade (ViaCEP e entrega própria). Antes: Etapa 13 (cardápio de delivery, AD-022) na branch `claude/kind-knuth-ag2n34` (2026-12-02): link Delivery no header, seção Delivery na home com cardápio próprio por loja (categoria de tipo `delivery`, produtos unitários com estoque), pedido de delivery separado e sempre com entrega, vitrine só retirada. PR #33 mergeado e em produção; migrations `20261202190331` e `20261202190423` aplicadas pelo conector depois do deploy, com ensaio desfeito no fim. `npm run test:integration` passou (Leonardo, 2026-12-02). Falta cadastrar o cardápio de delivery no painel. Antes: Home com muitos bolos (2026-11-23, branch `claude/optimistic-shannon-idiq5c`): a vitrine "Bolos sob encomenda" mostra todos os bolos num carrossel (3 por vez no computador, deslizar no celular, setas e contador), a etiqueta "Especial" fica só nos destacados, e no "Monte seu bolo" o sabor vira uma lista suspensa em ordem alfabética com foto e preço do escolhido quando há mais de 6 bolos (até 6 continuam os botões do protótipo). No ar desde 2026-11-23 (PR #30). Depois: cards em 2:3 como as fotos (4 por vez no computador) e clicar na foto abre todas as fotos do bolo ampliadas (lista de `product_images`, sem migration). Etapa 12 (pagamento online pela InfinitePay, AD-021) na branch `feature/infinitepay` (2026-11-16): a Stripe saiu, a migration `20261116201549_infinitepay` foi aplicada no projeto e o código, os testes e o README estão prontos. `npm run test:integration` passou inteiro (Leonardo, 2026-11-16). Falta: chave `INFINITEPAY_API_KEY_CAKE_ZSF` da Jeribá na Vercel, PR, deploy e o teste real de R$ 1,00 (README, "Pagamentos"). Antes, etapa 11: Etapa 11 (taxa de entrega calculada no site pela Juma, AD-020): spec aprovada, design, tarefas, migrations e código prontos na branch `claude/inspiring-mccarthy-58jpeq` (2026-11-11). Migration `20261111000100` aplicada no projeto e variáveis `MACHINE_*` na Vercel (2026-11-11). `npm run juma:check` passou no computador do Leonardo: login ok, uma categoria (39792 · MOTOBOY INTEGRAÇÕES) e estimativa a partir da loja Jeribá. As três lojas já têm origem e categoria no banco: Estiva (Rua Estiva, 200 · Vila Santo Eugênio), Afonso Pena (Avenida Afonso Pena, 2716 · Centro), Jeribá (Rua Jeribá, 454 · Chácara Cachoeira). Um login da Juma para as três por ora; perguntado à Juma se cada loja precisa de cadastro próprio (cobrança da etapa 12) e se a tarifa muda por loja. Falta: `npm run test:integration`, PR + deploy; depois do deploy, a migration `20261111000200` (modelo da mensagem). O endereço exibido da Jeribá está com "Chacará" (sugerir corrigir para "Chácara" pelo painel). O pagamento online pela Stripe (branch `claude/fervent-franklin-ux8f2g`) ficou de lado: o Leonardo vai trocar de checkout. Sistema no ar em https://www.cake67.com.br (produção = `main`; `cake67.vercel.app` continua respondendo). Etapas 08 (WhatsApp por setor) e 09 (linha do tempo do pedido) no ar desde 2026-09-28; etapa 10 (bolo inteiro por peso na vitrine, AD-018) no ar desde 2026-09-29. Próximo: M2 · Lançamento (pendências da cliente); hospedagem segue nos planos gratuitos por decisão do Leonardo (AD-017).

---

## Recent Decisions (Last 60 days)

### AD-038: Cupom só no Pix (2026-12-11)

**Decision:** Pedido de 2026-12-11. O cupom ganha a caixa "Desconto só no Pix". Como a InfinitePay sempre deixa o cartão no link (`payment_methods_enabled` só desliga o Pix), o desconto vai no link como `options.discounts.pix` e é a própria InfinitePay que só o aplica no Pix. O pedido sai com o total cheio e o desconto esperando em `orders.pix_discount_cents`; o site, o painel, a comanda e o WhatsApp mostram também o preço no Pix. Pago no Pix: o desconto que saiu vai para `discount_cents`. Pago no cartão: sem desconto e o cupom fica livre. Pix pelo preço cheio: "conferir" para devolver a diferença. Finalizado no WhatsApp: a loja cobra pela forma de pagamento.
**Reason:** Promoção que incentiva o Pix, sem a cliente poder pagar no cartão com o desconto.
**Trade-off:** A InfinitePay só aceita porcentagem sobre o link inteiro (entrega inclusa), então o banco converte o desconto em porcentagem com duas casas e aceita até 2 centavos de diferença. Pedido pago fora do site não registra o desconto do Pix (o relatório não o conta). Sem confirmação na documentação de onde o `payment_check` põe o valor com desconto (`amount` ou `paid_amount`): o banco aceita os dois, e um pagamento real pequeno precisa confirmar antes de divulgar um cupom desses.
**Impact:** `coupons.pix_only`, `orders.pix_discount_cents`, funções `pix_discount_percent` e `format_brl`, e `quote_coupon`, `apply_coupon`, `online_payment_eligible`, `begin_online_payment`, `settle_online_payment`, `get_order_public` (migration antes do deploy). Checkout, página do pedido, WhatsApp, link da InfinitePay, compra da Meta, painel (Cupons, pedido, comanda).

### AD-037: Cupom de desconto no checkout (2026-12-11)

**Decision:** Pedido de 2026-12-11. O administrador cadastra cupons em **Cupons** no painel; o cliente digita o código no checkout. Desconto em **porcentagem ou valor fixo**, sempre **só sobre os produtos, nunca sobre a taxa de entrega** (total = produtos − desconto + entrega; valor fixo para nos produtos). Limites opcionais por cupom: validade, limite total de usos, uma vez por cliente (WhatsApp) e pedido mínimo (sobre os produtos participantes). Cada cupom diz onde vale: Vitrine (retirada), Delivery, Encomendas (bolo, cento, kit) e Natal; produto da vitrine e do Delivery segue a saída do pedido. Pedido dividido: desconto repartido pelo peso de cada parte, um uso. Uso conta enquanto o pedido não for cancelado nem expirar. O banco calcula e aplica (`quote_coupon`, `create_checkout`); erro `CK020` desfaz o checkout inteiro.

**Reason:** Fazer promoções pelo site, com o pagamento online já com desconto.
**Trade-off:** Um cupom por pedido, sem acumular. "Uma vez por cliente" é pelo WhatsApp e só é conferido ao enviar (a prévia não revela quem usou). Parte que fica abaixo de R$ 1,00 vai para o WhatsApp (o pagamento online não abre abaixo disso).
**Impact:** Tabela `coupons`, colunas `orders.coupon_id`, `coupon_code`, `discount_cents`, `total_cents` recriada com o desconto, funções novas e `create_checkout`, `get_order_public` e `report_summary` (migration antes do deploy). Checkout, página do pedido, mensagem do WhatsApp, painel (Cupons, pedido, comanda, relatório, CSV).

### AD-036: Encomenda de Natal (2026-12-09)

**Decision:** Pedido do Leonardo (2026-12-09). O produto de Natal pode ser de pronta entrega e de encomenda (`products.preorder`, só em produto `seasonal`, ligado nos que existiam, com antecedência de 24 h). Em `/natal`, cada card ganha "Encomendar para outra data": a linha vai para a parte "Encomenda de Natal" do carrinho, com data e hora, sem reservar estoque, em qualquer loja que venda o produto (Jeribá, Estiva e Afonso Pena), mesmo a sem encomenda de bolo. Retirada ou entrega; a entrega é pela Juma da própria loja, nunca pelo carro da Afonso Pena. Não se mistura com bolo, cento ou kit (`CK017 misto`) nem com pronta entrega no mesmo pedido (`CK017 separar`; o checkout divide). Sem data final: o painel desativa os produtos depois do Natal.

**Reason:** A Jeribá tem pouco estoque de pronta entrega e os clientes querem garantir o chocotone para o dia.
**Trade-off:** Sem limite de quantidade encomendada por dia (até 10 por linha); a loja confere a produção pelos pedidos. A Jeribá só aceita encomenda depois de ter horário em Lojas.
**Impact:** Colunas `products.preorder`, `order_items.preorder` e `orders.seasonal_preorder`; `evaluate_order_lines`, `quote_order`, `place_order`, funções de estoque, gatilho CK019 e `courier_call_begin` (migration antes do deploy). Carrinho, checkout, `/natal`, página do produto e formulário do painel.

### AD-035: Produto unitário na vitrine, no Delivery ou nos dois (2026-12-09)

**Decision:** Muda AD-032 (pedido do Leonardo, 2026-12-09). O produto unitário diz onde aparece: **Vitrine** (retirada) e **Delivery** (entrega), uma ou as duas (`products.in_vitrine`, `products.in_delivery`). No painel, os tipos "Unitário (vitrine)" e "Delivery" viram um só, "Unitário", com as duas caixinhas. **Um estoque por loja** para os dois lugares. Adicionado pela vitrine, o item vai no pedido de retirada; pelo Delivery, no de entrega; o banco aceita o produto dos dois lugares em qualquer um deles (canal `ambos` em `order_channel` quando só há esses) e continua recusando vitrine com Delivery no mesmo pedido. Os produtos que já existiam ficaram onde estavam. `delivery_only` fica, calculado por gatilho (`in_delivery and not in_vitrine`).

**Reason:** Para vender o mesmo item nos dois lugares era preciso duplicar o produto, com dois estoques.
**Trade-off:** `delivery_only` sobra no banco até uma limpeza futura. A página do produto adiciona para retirada; para entrega, o cliente vai ao Delivery.
**Impact:** Colunas, gatilho, checagens e `order_channel` (migration antes do deploy, só acrescenta), formulário e lista de produtos, cardápios e página do produto. O carrinho não muda.

### AD-034: Cache do catálogo em memória, uma atualização por vez (2026-12-09)

**Decision:** As leituras de catálogo do site (GET do cliente anônimo, `list_cake_showcase` e `get_public_settings` com `{ get: true }`, e a configuração da entrega própria) passam por `lib/catalog-cache.ts`: cópia em memória por servidor, válida por 30 s. Ao vencer, **um** pedido atualiza e os outros seguem com a versão anterior; se o banco falhar, a última versão boa vale por até 10 min e a nova tentativa espera 5 s; toda leitura desiste em 10 s. Erros nunca ficam guardados. Ações do painel e o checkout limpam o cache do servidor que as executou; os outros alcançam em até 30 s. Pedidos (rpcs POST) nunca passam pelo cache, e o `create_checkout` continua conferindo estoque e preço no banco.

**Reason:** Sem cache o banco era o gargalo. O cache de dados do Next (fetch com `revalidate` e tag) na Vercel disparou uma atualização por visita ao vencer e derrubou a API do Supabase (2026-12-09).
**Trade-off:** Uma mudança no painel pode levar até 30 s para aparecer em todas as páginas. Cada servidor da Vercel faz suas próprias leituras (algumas dezenas a cada 30 s).
**Impact:** `lib/catalog-cache.ts`, `lib/supabase/public.ts`, `lib/delivery/own.ts`, ações do painel e do checkout. Sem migration.

### AD-033: Área de Natal com produtos sazonais (2026-12-09)

**Decision:** Pedido do Leonardo (2026-12-09), com o catálogo de Natal 2026. Novo tipo de produto **Natal** (no banco, `products.seasonal` num produto `vitrine`): pronta entrega com estoque por loja, aparece **só** na página `/natal` (nunca na vitrine nem no Delivery) e sai por **entrega ou retirada**, à escolha do cliente no checkout. Itens de Natal formam um pedido próprio (canal `sazonal` em `order_channel`); misturados com vitrine ou Delivery o banco recusa (`CK017`, `misto`); com encomenda viram dois pedidos, como o Delivery. Link "Natal" no menu e faixa na home só enquanto houver produto de Natal visível. Por enquanto só os 4 chocotones, vendidos e enviados pela Loja 3 (Jeribá); depois outras lojas, só marcando a loja no produto.

**Reason:** O chocotone precisa sair por entrega e por retirada, e a vitrine é só retirada (AD-022) e o Delivery só entrega (AD-032).
**Trade-off:** O peso médio fica no fim da descrição, sem campo próprio. No relatório o item aparece como "Vitrine" (o tipo salvo é `vitrine`).
**Impact:** Coluna nova e `order_channel` (migration antes do deploy, só acrescenta), formulário e lista de produtos, cardápios, carrinho, checkout, página `/natal`, home, menu e sitemap.

### AD-032: Tipo "Delivery" no produto, em qualquer categoria (2026-12-08; o tipo virou caixinha em AD-035)

**Decision:** Muda AD-022 e a decisão "Entrega" do SPEC §1 (pedido do Leonardo, 2026-12-08, escolha "Tipo decide"). O produto do Delivery é escolhido pelo **Tipo** ("Delivery", separado de "Unitário (vitrine)"), não mais pela categoria. Ele fica em qualquer categoria (Docinhos, Salgados, Potes...), aparece só no cardápio do Delivery, na aba da categoria, e nunca na vitrine. No banco é `products.delivery_only` num produto `vitrine` (estoque e preço iguais). Não se cria mais categoria de tipo Delivery; as antigas valem até serem esvaziadas.

**Reason:** Ter de criar uma categoria chamada "Delivery" para o produto aparecer não fazia sentido, e "Unitário (vitrine ou delivery)" juntava duas coisas diferentes.
**Trade-off:** O enum de categoria guarda o valor `delivery` sem uso novo (Postgres não remove valor de enum). No relatório, o item de delivery continua como "Vitrine" (o tipo salvo é `vitrine`).
**Impact:** Coluna nova e `order_channel` (migration antes do deploy, só acrescenta), formulário e lista de produtos, categorias, cardápios do site.

### AD-031: Atendente que cadastra os produtos da própria loja (2026-12-08)

**Decision:** Muda a linha "Produtos" do SPEC §8 (pedido do Leonardo para a atendente da Loja 3, 2026-12-08). Escolhas dele:
- **Por pessoa:** opção "Pode cadastrar produtos da loja" em Usuários (`staff.can_manage_products`), só para atendente.
- **Só produtos da loja dela:** cria produtos vendidos só na sua loja e edita só os que têm `store_ids` exatamente igual a `{sua loja}`. Produtos de outras lojas ou de todas continuam com o admin, porque o preço é um por produto. Tipos de encomenda só se a loja aceita encomenda (a Jeribá não aceita).
- **Categorias:** só escolhe as que existem.
- **Excluir:** não; só desativa.

**Reason:** A atendente da Jeribá precisa cadastrar os itens da vitrine e do delivery da loja sem depender do admin.
**Trade-off:** Um produto vendido em mais de uma loja continua só com o admin, mesmo que inclua a loja dela.
**Impact:** Regras no banco (RLS em `products`, `product_images`, `product_addons` e no Storage), além da tela. A migration vai para o projeto antes do deploy.

### AD-030: Chamar o entregador da Juma pelo painel (2026-12-07)

**Decision:** Etapa 15. O pedido de entrega pela Juma (delivery ou vitrine, nunca encomenda) ganha o botão "Chamar entregador", que abre a entrega na API da Juma (Entregas v2, `POST /entregas`) com os dados do pedido e da loja.
- **Quando:** só com o pedido em `pronto`.
- **Pagamento online não confirmado:** o painel avisa e pede confirmação, sem bloquear.
- **Uma entrega ativa por pedido**, garantida no banco; nova chamada só depois de cancelada ou não atendida.
- **Status do pedido manual:** quando a Juma finaliza, o painel oferece "Marcar como entregue", sem mudar sozinho.
- **Cliente:** `/pedido/[code]` mostra só a situação da entrega e o link de rastreio, sem dados do entregador.
- **Situação por consulta** à Juma, a cada 30 s com o pedido aberto. **Atualizado em 2026-12-07:** a documentação de webhooks de Entregas mostra o cadastro, então entrou também o webhook de status (`POST /api/webhooks/juma`), só como aviso: o servidor pergunta de novo à Juma e não guarda o corpo (CPF, foto e Pix do entregador). URL com token, assinatura `Signature-V2` só no log até a Juma confirmar a conta. Entregador que desiste e a Juma reabre: a chamada continua procurando (`will_reopen` ou 3 min).

**Reason:** Pedido do Leonardo: a loja ainda chama o motoboy por fora e digita o endereço de novo.
**Trade-off:** Enquanto o webhook não for cadastrado na Juma, a situação só atualiza com o pedido aberto no painel ou na página do cliente. A forma de pagamento da corrida e a taxa de cancelamento dependem da resposta da Juma.
**Impact:** Usa o cliente `lib/delivery/machine.ts` da etapa 11. Design e tarefas ainda por fazer.

### AD-029: Pessoas por tamanho de bolo pelo catálogo, com desenhos (2026-12-04)

**Decision:** A calculadora de convidados segue a página "Escolha o tamanho do seu bolo" do catálogo de 2026 (PDF passado pelo Leonardo em 2026-12-04).
- **Pessoas:** 100 g a 150 g de bolo por pessoa sobre o peso do catálogo (`refKg` em `lib/cake.ts`): Redondo Mini 8 a 13, P 10 a 16, M 14 a 22, G 17 a 26, GG 24 a 37, Régua 16 a 25, Retangular P 30 a 45, M 40 a 60, G 53 a 80. Sai o número fixo de fatias (`serves`).
- **Sugestão:** o tamanho mais leve que atende todos contando 100 g por pessoa. Entre 23 e 25 convidados é a Régua (2,5 kg, mais leve que o Redondo G de 2,6 kg); a home abre com 24.
- **Limite:** a régua de convidados vai até 80 (`MAX_GUESTS`, o maior bolo). Acima disso, ou acima do maior tamanho do sabor, a página e o assistente mandam falar com a loja em vez de sugerir o bolo de 8 kg.
- **Desenhos:** SVG feitos no código (`components/site/cake-size-art.tsx`), no traço do catálogo: redondos em escala com régua de medida, retangular e régua. Na home ficam abaixo do resultado, com o sugerido destacado; em /encomendas viram seletor de tamanho. Não dá para recortar do PDF: a página é uma imagem única de 72 ppi.

**Reason:** Pedido do Leonardo: a régua ia até 120 e o site sugeria o bolo de 8 kg para 120 pessoas, o que não fecha com fatias de 100 g a 150 g.
**Trade-off:** Os pesos do catálogo (Mini 1,3 · P 1,6 · M 2,2 · G 2,6 · GG 3,7 · Régua 2,5 · Retangular 4,5/6/8 kg, variação de até 10%) não batem com as faixas que o site cobra (`minKg`/`maxKg`, cobrando o mínimo: Mini 1 a 1,4, G 2,5 a 3...). Por ora o catálogo só conta pessoas; a cobrança não mudou (B-002).
**Impact:** `lib/cake.ts`, `lib/assistant.ts`, as duas calculadoras e `app/(site)/prototype.css`; sem migration. O SPEC §7 ainda fala em "faixa de peso e fatias".

### AD-028: Cakelovers entra pelo grupo da comunidade (2026-12-03)

**Decision:** O botão "Quero participar" da seção Cakelovers abre o grupo da comunidade no WhatsApp (`https://chat.whatsapp.com/CSvXmPqHnVq52oQGgjckcC`, link passado pelo Leonardo sem os parâmetros de compartilhamento) em vez da conversa com o SAC. O link fica no código (`components/site/home/stores-section.tsx`).
**Reason:** Pedido do Leonardo em 2026-12-03.
**Trade-off:** Se o convite do grupo for trocado ou expirar no WhatsApp, o link precisa ser mudado no código.
**Impact:** O botão aparece sempre (antes dependia de a loja ter WhatsApp do SAC). O SAC continua no assistente e na seção de lojas.

### AD-027: Bolo "Especial" escolhido no painel (2026-12-03)

**Decision:** O cadastro de produto do tipo "Bolo por kg" ganha a opção "Especial" (`products.featured`). Marcado, o bolo leva a etiqueta "Especial" na home e aparece antes dos outros bolos; "Bolo do mês" continua vencendo a etiqueta. Outros tipos salvam sempre desmarcado (o campo só tem efeito nos bolos).
**Reason:** Pedido do Leonardo: 10 bolos apareciam como "Especial" sem motivo visível. A marcação veio do cadastro dos bolos em 2026-11-23 (direto no banco) e o painel não tinha como mudar.
**Trade-off:** Os 10 bolos marcados (Brigadeirudo, Bombom de Morango, Brigadeirito, Choconinho, Kinder, Marília, Morango Duo, Moranguíssima, Nutellina, Prestígio) continuam assim até alguém desmarcar no painel.
**Impact:** Só formulário e validação do produto; sem migration (a coluna já existe e o admin já tem update na tabela).

### AD-026: Topo da home com delivery e link do Instagram (2026-12-03)

**Decision:** Muda o texto do hero da AD-012 (pedido no Claude Code em 2026-12-03).
- **Texto:** "Escolha o bolo da sua próxima comemoração ou adoce o dia com uma fatia e seus docinhos favoritos. Encomende com antecedência, peça pelo delivery ou passe na loja para escolher direto da vitrine." Texto do Leonardo, sem a lista das ruas de retirada e sem citar forma de pagamento.
- **Botões:** "Encomendar um bolo", "Delivery" (novo, `#delivery`) e "Vitrine", os mesmos nomes do menu. Curtos para caber numa linha no computador a partir de ~1150 px; entre 860 e ~1150 px o terceiro desce, e no celular ficam um embaixo do outro.
- **Instagram:** sai o número fixo de seguidores (já passava de 90 mil e muda todo dia); entra o link para `instagram.com/cake67cg`, em nova aba. "15 anos de marca" continua.
- **Selo:** continua "FEITO À MÃO · CAMPO GRANDE · CAKE67".

**Reason:** O texto antigo dizia que o pagamento era combinado no WhatsApp e só falava em retirada, mas o delivery (AD-022) e o pagamento online (AD-021) já estão no ar.
**Trade-off:** O hero não lista mais as lojas; os endereços ficam na seção de lojas.
**Impact:** Só `components/site/home/hero.tsx` e `app/(site)/prototype.css`; sem migration.

### AD-025: Prazo de encomenda 36h (2026-12-03)

**Decision:** A antecedência das encomendas passa de 48h para 36h (pedido no Claude Code em 2026-12-03). Continua por produto (`products.lead_time_hours`, editável no painel); os produtos que estavam com 48h e os dois personalizados com 72h (Bentô Cake Personalizado e Bolo Personalizado) foram para 36h, por escolha do Leonardo. Padrão de produto novo: 36.
**Reason:** Pedido do Leonardo.
**Trade-off:** Os personalizados perderam o prazo maior; se precisarem de mais tempo, ajustar no produto pelo painel.
**Impact:** Pedidos já feitos mantêm a data. O site lê o prazo do banco, então mudou na hora da migration.

### AD-024: Loja que não aceita encomenda (2026-12-03)

**Decision:** `stores.accepts_made_to_order` (padrão ligado), editável no painel em Lojas ("Aceita encomendas"). A Loja 3 (Jeribá) fica desligada: vende só vitrine e delivery. O trigger `check_store_made_to_order` recusa com `CK019` pedido com encomenda nessa loja (site, checkout dividido ou troca de loja no painel). O site tira a loja da escolha da encomenda no montador da home, no carrinho e no checkout.
**Reason:** Pedido no Claude Code em 2026-12-03: a Jeribá não faz encomendas.
**Trade-off:** Carrinho antigo com a Jeribá na encomenda passa para a primeira loja que aceita, sem aviso.
**Impact:** A migration vai para o projeto antes do deploy (o código novo lê a coluna; o antigo não muda).

### AD-023: Checkout dividido; encomenda com entrega própria e paga online (2026-12-02)

**Decision:** Muda as decisões "Pedido" e "Entrega" do SPEC §1 (pedido no Claude Code em 2026-12-02).
- **Partes:** o carrinho tem até duas partes, a de hoje (delivery ou vitrine, nunca as duas) e a encomenda (48h). Cada parte é um pedido, com loja própria, ligados por `orders.checkout_id`. `create_checkout` cria tudo ou nada; o erro diz a parte (`hint = part:N`).
- **Entrega da encomenda:** só pela loja em `settings.own_delivery_store_id` (Afonso Pena), com o carro da loja. Taxa pela tabela em Configurações: R$ 20 até 4 km, + R$ 5 por km começado até 7 km; acima disso, a combinar no WhatsApp. O km vem da cotação da Juma a partir dessa loja (a taxa da Juma é descartada).
- **CEP:** o checkout busca rua e bairro no ViaCEP (só Campo Grande - MS).
- **Pagamento:** encomenda também paga online (sai o `CK044`), com a opção de combinar no WhatsApp. Partes da mesma loja pagam num link só (líder = menor código, `payment_lead_id`); lojas diferentes, um link por loja em sequência.
- **Banco:** `place_order` é o corpo do `create_order` com o modo dividido; `create_order` continua igual para o site antigo.

Etapa 14.
**Reason:** Encomenda precisa de 48h e o delivery é no mesmo dia; num pedido só, a data de um atrasava o outro.
**Trade-off:** Duas comandas e dois códigos para um carrinho. O km da entrega própria depende da Juma responder; sem km a taxa fica a combinar.
**Impact:** A migration vai para o projeto antes do deploy. O aviso de privacidade (Configurações) precisa citar o ViaCEP e a entrega própria.

### AD-022: Cardápio de delivery separado; vitrine só retirada (2026-12-02)

**Decision:** Muda a decisão "Entrega" do SPEC §1 (pedido no Claude Code em 2026-12-02).
- **Header:** os links continuam e ganham **Delivery** depois de Vitrine, levando à seção `#delivery` da home.
- **Cardápio:** categoria de tipo novo `delivery`, com produtos do tipo unitário (`vitrine`) e preço próprio. Estoque por loja, igual à vitrine.
- **Loja:** o cliente escolhe, como na vitrine.
- **Pedido:** delivery é um pedido separado (só itens do delivery), sempre com entrega e a taxa da Juma (AD-020); paga online como a vitrine (AD-021).
- **Vitrine:** só retirada. Encomenda continua com retirada ou entrega.
- **Banco:** `order_channel(lines)` decide pelo tipo da categoria; `create_order` recusa com `CK017` e `quote_order` devolve `channel`.

Etapa 13.
**Reason:** Pedido no Claude Code: o delivery tem produtos diferentes da vitrine de pronta entrega, que é retirada.
**Trade-off:** Mesmo doce na vitrine e no delivery são dois cadastros (e dois estoques). Pedido com vitrine e bolo de encomenda passa a ser só retirada.
**Impact:** As migrations só podem ir para o projeto depois do deploy: o site antigo permite vitrine com entrega e receberia `CK017`. `tests/integration/delivery.test.ts` e `payments.test.ts` passam a pedir entrega com um produto de delivery criado no teste.

### AD-021: Pagamento online pela InfinitePay, uma conta por loja (2026-11-16)

**Decision:** Substitui a AD-019 (Stripe), que não foi ao ar; as tabelas, colunas e funções da Stripe foram removidas do projeto (estavam vazias).
- **O que paga online:** pedido só de vitrine, na retirada ou na entrega com taxa calculada, paga no site pelo Checkout Integrado da InfinitePay (Pix e cartão de crédito), com o `total_cents` do banco.
- **O que continua no WhatsApp:** encomenda, taxa a combinar e loja sem conta.
- **Uma conta por loja:** cada loja é um CNPJ, com a InfiniteTag em `stores.payment_handle` e a chave em `INFINITEPAY_API_KEY_<TAG>`. A primeira é a Jeribá (`cake-zsf`).
- **Link:** de 60 min, pago uma vez. A reserva dura até ele vencer.
- **Webhook:** sem assinatura, por isso é sempre confirmado por `payment_check`. É idempotente por `transaction_nsu`.
- **Pagamento não confirma o pedido:** a equipe confirma, e o estoque não muda de novo.
- **Dinheiro que não encaixa:** valor diferente, segundo pagamento ou pedido cancelado vai para "Pagamento a conferir". O estorno é pelo App da InfinitePay (a API não estorna).
- **Desligar:** `NEXT_PUBLIC_PAYMENT_MODE=whatsapp` desliga tudo.

Etapa 12.
**Reason:** Pedido do Leonardo (2026-11-16): trocar a Stripe pela InfinitePay; encomendas e erro no cálculo da entrega vão para o WhatsApp; vitrine paga na retirada e na entrega.
**Trade-off:** O Leonardo queria parcelamento só na loja, mas a API não limita parcelas (o cartão mostra até 12x). Com `assured_installments: 0`, os juros ficam com o cliente. Sem sandbox, o teste é uma compra real de R$ 1,00. Os previews da Vercel pedem login, então o webhook só chega em produção (ou com bypass); o retorno do cliente confirma sozinho como plano B.
**Impact:**
- `get_order_public`, `report_summary`, `cancel_order` e `expire_orders` recriadas; `report_summary` manteve as chaves (`online_cents`).
- O site no ar (código da `main`) continuou funcionando depois da migration, porque não lê colunas de pagamento.
- A etapa "chamar o entregador da Juma" passa a ser a próxima depois desta.

### AD-020: Taxa de entrega calculada no site pela Juma (2026-11-11)

**Decision:** Muda a decisão "Entrega" do SPEC §1 (pedido do Leonardo em 2026-10-08, spec aprovada em 2026-11-11). O checkout pede o endereço em campos (rua, número, complemento, bairro, referência; Campo Grande - MS) e mostra a taxa da **Juma Entregas** (plataforma Machine, API v2 Entregas, `POST /entregas/estimativas`), exatamente o valor dela, somada ao total. O servidor pergunta à Juma e grava o resultado em `delivery_quotes` (só service role); `create_order` lê a taxa pelo id e confere loja, endereço e idade (até 35 min), então o navegador nunca manda valor. Sem cálculo (Juma fora, endereço recusado, loja sem endereço/categoria, sem chaves), o pedido sai com taxa a combinar. Taxa fixada no pedido; `total_cents` é coluna gerada. Faturamento do relatório continua sendo o subtotal (AD-011); a taxa sai no CSV. Etapa 11.
**Reason:** Pedido do Leonardo: o valor já deve sair calculado no site e entrar no total.
**Trade-off:** Uma chamada à Juma por endereço (reaproveitada por 30 min; freio de 60/min por loja). Um login para as duas lojas até a Juma dizer se são duas empresas. A taxa pode diferir do que a Juma cobrar ao chamar o entregador; a Cake 67 absorve.
**Impact:** Etapa 12 (chamar entregador, situação, rastreio) usa o mesmo cliente `lib/delivery/machine.ts`. `get_order_public` e `report_summary` não foram recriadas, porque o projeto tem as versões da Stripe; a taxa da página do pedido vem de `get_order_delivery`.

### AD-018: Bolo inteiro por peso na vitrine (2026-09-29)

**Decision:** Tipo novo `vitrine_kg` ("Bolo inteiro (vitrine, por peso)"), só em categoria de vitrine e independente do `bolo_kg` de encomenda. Cada bolo físico é uma linha em `showcase_pieces` com o peso em gramas; preço = preço do kg × peso, calculado no banco. O cliente escolhe o peso no card do cardápio e na página do produto; cada peça é uma linha do carrinho (qty 1). A peça fica reservada no pedido, volta ao cancelar/expirar, é reservada de novo ao reativar (ou a reativação falha) e fica vendida ao entregar (trigger `sync_order_pieces`). No painel: Adicionar bolo, Vendida no balcão, Descartar, Corrigir peso; a sobra continua no dia seguinte com "há N dias". Toda mudança vai para `stock_movements` com `piece_id` e `weight_g`. Etapa 10.
**Reason:** Pedido do Leonardo: bolos da vitrine saem com peso quebrado e dois do mesmo sabor têm pesos diferentes.
**Trade-off:** Mudar o preço do kg muda o preço das peças que estão na vitrine (pedidos já feitos não mudam). Fora desta etapa: home/assistente, balança integrada, foto por peça, fatia cortada na hora.
**Impact:** Migrations `20261007000100` (enums) e `20261007000200` aplicadas antes do merge; o código antigo ignora `vitrine_kg`. `evaluate_order_lines`, `quote_order` e `create_order` recriados (pedido só com vitrine/vitrine_kg continua de pronta entrega).

### AD-017: Domínio `www.cake67.com.br` nos planos gratuitos (2026-09-28)

**Decision:** O endereço oficial passa a ser `https://www.cake67.com.br` (`cake67.com.br` redireciona para o `www`). O domínio já estava ligado ao projeto `cake67` na Vercel (DNS no Registro.br com registros A/CNAME para a Vercel, não com os nameservers da Vercel). `NEXT_PUBLIC_SITE_URL` de produção trocado para ele e produção reimplantada; o preview ficou como estava. Hospedagem continua em Vercel Hobby + Supabase Free por enquanto.
**Reason:** Escolha do Leonardo: usar o domínio da Cake 67 sem contratar plano por ora.
**Trade-off:** Vercel Hobby é para uso não comercial; Supabase Free pausa após 7 dias sem uso e não tem backup automático restaurável. Revisitar antes do lançamento comercial.
**Impact:** Link de acompanhamento na mensagem de confirmação, links de convite/nova senha, sitemap, `robots.txt`, JSON-LD e imagem de compartilhamento saem com o domínio novo. Links antigos em `cake67.vercel.app` seguem abrindo. Pendente (painel da Vercel, com o Leonardo): redirecionar `cake67.vercel.app` para `www.cake67.com.br`.

### AD-016: Linha do tempo pública do pedido (2026-09-28)

**Decision:** A página `/pedido/[code]` mostra as etapas do pedido (vitrine: Recebido → Confirmado → Pronto → Retirado/Entregue; encomenda acrescenta Em produção), com o horário da última entrada em cada etapa. Etapa pulada aparece feita sem horário; cancelado e expirado encerram a linha sem mostrar o motivo; pedido reativado mostra o caminho atual, sem a expiração. `get_order_public` devolve `events: [{ status, at }]`, sem ator nem observação. Etapa 09.
**Reason:** Pedido do Leonardo: o cliente não via o andamento do pedido.
**Trade-off:** Não atualiza sozinha; o cliente recarrega.
**Impact:** Nenhum dado novo gravado: usa o `order_events` da etapa 05.

### AD-015: WhatsApp por setor e aviso de confirmação (2026-09-28)

**Decision:** Cada loja tem três WhatsApp: pronta entrega, encomenda e SAC. Pedido com qualquer item de encomenda vai para Encomenda; só vitrine vai para Pronta entrega (a escolha fica em `get_order_public`). Contato público (home, assistente, Cakelovers, pedido depois de `novo`) é só o SAC; "Pedir pelo WhatsApp" de bolo sem preço vai para Encomenda. Ao **Confirmar** (e **Reativar e confirmar**), o painel abre o WhatsApp do cliente com a mensagem de confirmação (modelo editável em Configurações, exige `{codigo}` e `{link}`, sem valores); a página `/pedido/[code]` mostra o status real. Etapa 08.
**Reason:** Pedido do Leonardo: a operação real separa os setores e o cliente não sabia que o pedido foi confirmado.
**Trade-off:** O aviso não é automático (o atendente envia). A API oficial do WhatsApp (Meta) ficou fora: exige conta verificada, modelo aprovado e custo por mensagem; o gatilho é o mesmo, então dá para trocar depois.
**Impact:** A migration foi aplicada antes do merge sem quebrar o site no ar (manteve `stores.whatsapp`); a coluna foi apagada depois do deploy (`20261005000100`). Resolve a pendência do WhatsApp da Loja 2.

### AD-014: Uma checagem de sessão no servidor por acesso (2026-09-28)

**Decision:** O `middleware.ts` continua com `getUser()` (pergunta ao Supabase Auth); `getSession` em `lib/auth.ts` passa a usar `getClaims()`, que confere a assinatura do JWT localmente (ES256, JWKS em cache) (PR #12).
**Reason:** Cada página e Server Action do painel ia duas vezes ao Auth; agora vai uma.
**Trade-off:** Usuário apagado direto no Supabase Auth mantém um JWT válido até expirar (~1 h), mas só se o middleware for contornado. Para tirar alguém da equipe, desativar em `staff.active` continua valendo na hora (lido a cada acesso).
**Impact:** Depende de o projeto assinar JWT com chave assimétrica; `tests/integration/auth.test.ts` falha se voltar para HS256 (aí `getClaims` cairia para uma chamada de rede e o ganho some).

### AD-013: Funções da Vercel em São Paulo (`gru1`) (2026-09-28)

**Decision:** `vercel.json` fixa `regions: ["gru1"]`, ao lado do Supabase (`sa-east-1`). O painel ganhou `loading.tsx` (esqueleto na navegação) e consultas independentes em paralelo no Início e em Pedidos (PR #10).
**Reason:** Painel "travando": as funções rodavam em `iad1` (EUA) e cada consulta cruzava EUA↔Brasil; as páginas do painel encadeiam 4–6 consultas. `/cardapio` caiu de 0,85–3,2 s para 0,4–0,6 s de TTFB.
**Trade-off:** Nenhum relevante; o plano gratuito permite uma região. Se o Supabase mudar de região, mudar esta junto.
**Impact:** A checagem de sessão duplicada foi resolvida na AD-014.

### AD-012: Home igual ao protótipo em produção (2026-09-27)

**Decision:** A home reproduz o `prototipo/index.html` (o que está em `cake67.vercel.app`) com dados reais. Bolos com preço a definir **aparecem** na home e no configurador (exceção de exibição à AD-006), sem preço e com "Pedir pelo WhatsApp"; continuam fora do pedido pelo site. Cakelovers mantém o visual e "Quero participar" abre o WhatsApp (sem coletar e-mail). O assistente fica, com respostas por regras a partir do banco e saída para o WhatsApp. Texto do hero diz que o pagamento é combinado no WhatsApp; "15 anos de marca" e "89,7 mil no Instagram" ficam; sai "Protótipo Onbind". (Texto do hero e Instagram mudaram na AD-026.)
**Reason:** Pedido do Leonardo: a home do preview estava diferente da aprovada em produção.
**Trade-off:** Mostrar bolo sem preço exige leitura pública sem expor `price_cents` (função no banco, não relaxar o RLS).
**Impact:** Nova etapa 07; cabeçalho e rodapé do site passam a ser os do protótipo.

### AD-011: Relatório e configurações (2026-09-26)

**Decision:** Faturamento = subtotal dos pedidos que chegaram a ser confirmados (`confirmado`, `em_producao`, `pronto`, `entregue`), pela **data em que o pedido foi feito**; cancelados, expirados e novos aparecem à parte. CSV de pedidos **inclui CPF/CNPJ** (só admin). Rascunho da política de privacidade redigido a partir do que o sistema coleta, marcado provisório até a cliente marcar "revisado". Modelo da mensagem do WhatsApp é texto livre com variáveis e prévia; exige `{codigo}` e `{itens}` e recusa variável desconhecida.
**Reason:** Escolhas do Leonardo: mesma regra de data do filtro "Hoje"; contabilidade emite notas a partir da planilha.
**Trade-off:** CSV com CPF sai do sistema; restrito ao admin e neutralizado contra injeção de fórmula; a política cita o compartilhamento com a contabilidade.
**Impact:** Agregação no banco (função só para admin), coluna de "privacidade revisada" em `settings`.

### AD-010: Operação de pedidos (2026-09-26)

**Decision:** Pedido `expirado` pode ser **reativado e confirmado** pela equipe se ainda houver estoque (tudo ou nada; encomendas sem checar antecedência). Filtro "Hoje" da lista usa a **data em que o pedido foi feito**; o início também mostra "Saem hoje" (encomendas agendadas para hoje).
**Reason:** Escolhas do Leonardo: cliente que manda o WhatsApp depois de 2 h não precisa refazer o pedido.
**Trade-off:** "Saem hoje" complementa o filtro por data de criação para não esquecer encomendas antigas.
**Impact:** Função de reativação no banco com a mesma reserva atômica do `create_order`.

### AD-009: Regras do pedido público (2026-09-26)

**Decision:**
- Anti-abuso só com limites no banco: máx. 10 un. por item de vitrine, 2 pedidos `novo` por WhatsApp, 30 linhas por pedido. Sem captcha.
- Pedido só de vitrine não escolhe horário: "retire em até N horas" (tempo de reserva).
- Checkout com aviso curto de privacidade e `/privacidade` provisória (texto de `settings`).
- Campo **CPF ou CNPJ na nota**, opcional, validado (dígitos verificadores) no site e no banco; não vai para a tela pública nem para a mensagem do WhatsApp; visível no painel (etapa 05).
**Reason:** Escolhas do Leonardo; CPF/CNPJ pedido para emissão de nota.
**Trade-off:** Limites simples não param um ataque determinado; Turnstile fica como opção futura.
**Impact:** Nova coluna `orders.customer_tax_id`; texto de privacidade precisa citar o documento.

### AD-008: Estoque para todo item de vitrine + contagem da manhã (2026-09-26)

**Decision:** Todo produto de vitrine tem contagem, inclusive os feitos na hora (croissants). A etapa 03 inclui um modo "Contagem" que salva a vitrine inteira de uma vez; durante o dia usa +/−/Definir/Esgotar. Sem zerar automático no fim do dia.
**Reason:** Rotina real do balcão (Leonardo).
**Trade-off:** Croissant precisa ser contado como os demais.
**Impact:** Função de contagem em lote, atômica, com um movimento por item alterado.

### AD-007: Convite e nova senha por link, sem e-mail (2026-09-26)

**Decision:** `auth.admin.generateLink` gera link de uso único para `/auth/confirm?token_hash=…`; o painel mostra Copiar / Enviar pelo WhatsApp. "Esqueci minha senha" orienta a pedir link ao admin. Primeiro link do Leonardo via `npm run admin:link`.
**Reason:** SMTP do Supabase Free só entrega para a equipe da org e 2/h.
**Trade-off:** Sem autoatendimento de senha até ter SMTP próprio.
**Impact:** Antes do lançamento (M2), avaliar Resend/SMTP próprio; `/auth/confirm` já serve para links por e-mail.

### AD-006: Escopo extra da etapa 02 (2026-09-26)

**Decision:** Etapa 02 inclui tela de Usuários (convite/perfil/loja/desativar) e tela de Adicionais de bolo. Produto com `price_pending = true` não aparece no site.
**Reason:** Usuários e adicionais estão no SPEC §8/§4 sem etapa definida; login já usa convite e etapa 05 precisa de atendente real. Esconder preço pendente evita pedido com valor ilustrativo.
**Trade-off:** Etapa 02 maior.
**Impact:** Regra de `price_pending` aplicada no RLS público e na view de disponibilidade, não só na UI.

### AD-005: Bebidas e preços pendentes entram pelo painel (2026-09-26)

**Decision:** Bebidas não entram no seed. Elas e os preços provisórios (bolos, cento, kits) serão cadastrados pelo painel.
**Reason:** Não há dados no protótipo; decisão do Leonardo.
**Trade-off:** O cardápio começa sem bebidas.
**Impact:** O painel de produtos (etapa 02) precisa permitir criar produto e definir preço, limpando `price_pending`.

### AD-001: Decisões de produto do SPEC (2026-09-25)

**Decision:** Todas as decisões da seção 1 do [SPEC.md](SPEC.md) estão fechadas.
**Reason:** Acordadas com o Leonardo.
**Trade-off:** —
**Impact:** Não rediscutir sem o Leonardo.

### AD-002: Repositório local em `Downloads/cake67` (2026-09-25)

**Decision:** Trabalhar no clone de `leo123-pixel/cake67`. A pasta `Downloads/cake67-site` é só a cópia antiga do protótipo.
**Reason:** App na raiz do repo, protótipo em `prototipo/`.
**Trade-off:** —
**Impact:** Todos os caminhos relativos são a partir de `Downloads/cake67`.

### AD-003: `Downloads/CLAUDE.md` (Onbind) não se aplica (2026-09-25)

**Decision:** As regras do Onbind (SQLite, Drizzle, OpenAI, pnpm) não valem aqui. O projeto tem `CLAUDE.md` próprio na raiz do repo.
**Reason:** Arquivo de outro projeto que herda por estar em pasta-pai.
**Trade-off:** —
**Impact:** Seguir `cake67/CLAUDE.md` e o SPEC.

### AD-004: npm como gerenciador de pacotes (2026-09-25)

**Decision:** npm (já instalado). Admin do seed: comercial.servicoaki@gmail.com.
**Reason:** Escolha do Leonardo.
**Trade-off:** —
**Impact:** Lockfile `package-lock.json`.

---

## Active Blockers

### B-007: ~~Migrations da Stripe aplicadas no projeto e ausentes da `main`~~ — resolvido 2026-11-16

Os dois arquivos da Stripe entraram sem mudança na branch `feature/infinitepay` (o `db push` volta a aceitar), e a `20261116201549_infinitepay` removeu o que eles criaram (AD-021).

### B-007 (histórico)

**Discovered:** 2026-11-11 (confirmado no projeto: as duas versões aparecem em `list_migrations`; `order_payments`, `orders.payment_status`, `stores.payment_account`)
**Impact:** `20261021000100_online_payment_enums.sql` e `20261021000200_online_payment.sql` (branch `claude/fervent-franklin-ux8f2g`) estão aplicadas no projeto, mas não existem na `main`. O `supabase db push` da `main` deve recusar por "remote migration versions not found in local migrations directory", e um banco novo criado da `main` não tem as tabelas e funções de pagamento.
**Workaround:** a etapa 11 não recria nenhuma função alterada pela Stripe, então funciona com ou sem elas. Aplicar a `20261111000100` com `psql "$SUPABASE_DB_URL" -f` se o `db push` recusar, e registrar a versão em `supabase_migrations.schema_migrations`.
**Resolution:** decidir com o Leonardo, junto com o checkout novo: trazer os arquivos da Stripe para a `main` (o banco já é assim) ou desfazer no projeto o que a Stripe criou.

### B-001: ~~Projeto Supabase ainda não existe~~ — resolvido 2026-09-26

Projeto `zwzngzjhjyfndxigyinq` (sa-east-1, Leo Org, Free). Chaves e `SUPABASE_DB_URL` (session pooler `aws-0-sa-east-1`) só no `.env.local`.

### B-003: Tipos do banco não são gerados automaticamente

**Discovered:** 2026-09-26
**Impact:** `lib/database.types.ts` é escrito à mão; risco de divergir do schema.
**Workaround:** atualizar o arquivo junto com cada migration; `test:integration` e typecheck pegam divergências nas tabelas usadas.
**Resolution:** (a) Leonardo roda `supabase login` com a conta da Leo Org e usamos `supabase gen types --project-id`, ou (b) instalar Docker Desktop.

### B-004: ~~Cadastro público no Supabase Auth~~ — resolvido 2026-09-26

Leonardo desligou "Allow new users to sign up" no painel.

### B-006: Primeiro acesso do Leonardo ao painel

**Impact:** a conta `comercial.servicoaki@gmail.com` ainda não tem senha (convite do seed nunca foi aceito).
**Resolution:** `SITE_URL=<url do preview ou produção> npm run admin:link -- comercial.servicoaki@gmail.com`, abrir o link e definir a senha.

### B-005: Conector Vercel (MCP) só com leitura

**Discovered:** 2026-09-26
**Impact:** `update_project` e `create_project_env` retornam 403.
**Workaround:** Vercel CLI logado como `leo123-pixel` (`vercel env add ... preview "" --value ... --yes --force`; o `""` é necessário para "todas as branches"). Configurações de build só pelo painel.

### B-002: Pendências da cliente (SPEC §12)

**Discovered:** 2026-09-25
**Impact:** Seed usa valores provisórios (preços por kg, kits, cento, antecedência). WhatsApp da Loja 2 resolvido em 2026-09-28 (AD-015).
**Workaround:** Marcar como provisório no seed e no painel.
**Resolution:** Leonardo confirma com a cliente antes do M2. Inclui revisar e marcar a política de privacidade (rascunho da etapa 06) e decidir se o pêssego sobre oliva do protótipo (contraste 4,05:1, abaixo de 4,5 para texto pequeno) fica ou ganha um tom mais claro. Também confirmar se o bolo sob encomenda passa a ser cobrado pelo peso do catálogo de 2026 em vez das faixas de `lib/cake.ts` (AD-029).

---

## Lessons Learned

### L-001: Página com dados do banco precisa ser dinâmica

**Context:** `next build` tentou pré-renderizar a home.
**Problem:** `createClient()` validava o env antes de `cookies()`; sem `cookies()` o Next trata a rota como estática e congelaria o catálogo no deploy.
**Solution:** chamar `cookies()` primeiro em `lib/supabase/server.ts`.
**Prevents:** catálogo desatualizado em produção. Conferir no output do build que rotas com dados aparecem como `ƒ`.

### L-002: Validar SQL sem Docker

**Context:** sem Docker local para `supabase start`.
**Solution:** PGlite (Postgres 17 em WASM) com stubs de `auth.users`, `auth.uid()`, `storage`, papéis `anon`/`authenticated` e `set role` + `request.jwt.claim.sub` testa migrations, seed e RLS em segundos.
**Prevents:** descobrir erro de SQL só no `db push` contra o projeto real.

### L-004: Projeto Supabase sem GRANT automático

**Context:** primeiro `npm run seed` falhou com "permission denied for table staff" até com a service role; anon recebia 401 em `stores`.
**Problem:** o projeto não aplica default privileges às tabelas novas do `public`.
**Solution:** migration `20260926000500_grants.sql` com grants explícitos (anon só `select` no catálogo). O check local em PGlite passou a simular o mesmo (sem default privileges).
**Prevents:** tabela nova invisível para a Data API. Regra 8 do `CLAUDE.md`.

### L-005: Site público nunca usa a sessão do usuário

**Problem:** com login existindo, `createClient()` (cookies) fazia um admin navegando no site ver produtos inativos e com preço a definir (política "admin manages").
**Solution:** `lib/supabase/public.ts` (`createPublicClient`, anon sem sessão + `connection()`). Todo código do site público usa esse client.
**Prevents:** vazamento de itens ocultos e divergência entre o que admin e cliente veem.

### L-006: React 19 reseta formulário após action

**Problem:** `<form action>` é resetado ao fim da action; `<select>`/checkbox não voltam ao `defaultValue` novo (categoria sumia após erro; valores antigos após salvar).
**Solution:** `useAdminForm` (components/admin/use-admin-form.ts) numera respostas; `<form key={round}>` remonta com os padrões atuais; actions devolvem `values` no erro.
**Prevents:** perda de dados digitados e tela mostrando valor desatualizado.

### L-007: Funções SQL com RLS do chamador podem falhar ou silenciar

**Context:** `set_product_addons` (security invoker) para atendente: `delete` filtrado em silêncio, `insert` gera 42501.
**Prevents:** testes que assumem "sem efeito = sem erro". Testar com entrada que force a escrita.

### L-008: `@dnd-kit` precisa de `id` estável

**Solution:** `<DndContext id={useId()}>`; sem isso há erro de hidratação (`DndDescribedBy-N`).

### L-009: Dado que migration cria precisa ir também para o seed

**Context:** a migration de estoque grava "Saldo inicial" para linhas existentes, mas num banco novo o `seed.sql` roda depois das migrations.
**Solution:** mesmo insert idempotente no fim do `seed.sql`.
**Prevents:** ambiente novo com histórico que não fecha com o estoque.

### L-010: `pattern` em input bloqueia a action com mensagem do navegador

**Solution:** `noValidate` no form quando a validação e as mensagens vêm do servidor; manter `inputMode`/`pattern` só para o teclado numérico.

### L-011: Build na Vercel pode falhar no download do Google Fonts

**Context:** preview da etapa 03 falhou com `next/font … Cannot read properties of null (reading '1')` sem mudança nas fontes; o mesmo commit compilou no redeploy.
**Solution:** `vercel redeploy <url> --target preview`. Se repetir, considerar fontes locais (`next/font/local`) com os arquivos no repo.
**Prevents:** investigar código por um erro de rede do build.

### L-012: Testes de integração compartilham o banco real

**Problem:** checagens de invariante (soma dos movimentos = estoque) podem ver outro arquivo de teste no meio de uma operação.
**Solution:** `fileParallelism: false` no projeto `integration`; ajustes de estoque em teste sempre por `set_stock` (atômico), nunca `update` direto.

### L-013: `Set-Content -Encoding utf8` grava BOM no PowerShell 5.1

**Problem:** mensagem de commit começou com BOM invisível.
**Solution:** escrever mensagens de commit com a ferramenta Write (UTF-8 sem BOM) e `git commit -F`.

### L-014: Realtime confirma a inscrição antes de transmitir

**Problem:** o teste de Realtime não recebia o INSERT feito logo após `SUBSCRIBED`, embora `orders` estivesse na publicação.
**Solution:** `realtime.setAuth(token)` antes de assinar (senão o RLS avalia como anon) e, em teste, esperar ~2 s depois de `SUBSCRIBED`. O painel fica conectado o tempo todo e não precisa disso.

### L-015: `router.refresh()` reescreve o título da aba

**Problem:** o contador "(n) Pedidos novos" sumia no refresh seguinte ao alerta.
**Solution:** `MutationObserver` no `<head>` reaplica o título enquanto a aba está oculta com pedidos não vistos.

### L-016: Trigger que usa `auth.uid()` herda quem disparou a função

**Problem:** `expire_orders` roda também quando alguém abre o painel, e a expiração saía no histórico com o nome dessa pessoa.
**Solution:** status `expirado` sempre registra "Sistema", independente da sessão.

### L-017: `fieldset` não encolhe sozinho

**Problem:** a contagem de estoque estourava 360 px mesmo com `truncate` no nome.
**Solution:** `fieldset { min-width: 0 }` na base do CSS (o navegador dá `min-inline-size: min-content` ao fieldset).

### L-018: Textarea envia quebras de linha como CRLF

**Problem:** o modelo da mensagem salvo pelo painel ia com `\r\n` para o banco e para o link do WhatsApp.
**Solution:** normalizar para `\n` no schema Zod de todo campo multilinha.

### L-019: `next build` e `next dev` dividem a pasta `.next`

**Problem:** rodar o build de produção com o dev aberto quebrou o dev (ENOENT em manifestos).
**Solution:** parar o dev antes de `build`/`start`, apagar `.next` e reiniciar. Medir Lighthouse no build local (o preview exige login da Vercel); `robots.ts` é gerado no build, então usar `VERCEL_ENV=production` só para essa medição.

### L-020: Emulação de viewport do painel não reduz `innerWidth`

**Problem:** o viewport de 360 px do Browser pane relatava 527 px.
**Solution:** medir em 360 px com um `<iframe>` de 360 px da mesma origem (rolagem horizontal e alvos < 44 px por script).

### L-021: O projeto não usa Prettier

**Problem:** `npx prettier --write` nos arquivos da etapa 08 reformatou arquivos inteiros (diff de ~1.950 linhas); o código segue o estilo próprio, com linhas longas.
**Solution:** Não rodar formatador; seguir o estilo do arquivo. O `lint` (ESLint) é o único verificador de estilo.

### L-024: A Data API devolve no máximo 1000 linhas por chamada

**Context:** `test:integration` de 2026-11-11 falhou em três checagens "soma dos movimentos = estoque" com o banco certo (conferido em SQL: 0 divergências em 40 linhas de estoque, 1419 movimentos).
**Problem:** `.limit(100000)` não passa do `max_rows` (1000); a soma saía de uma lista cortada.
**Solution:** `tests/integration/stock-invariant.ts` lê em páginas (trazido da branch da Stripe). Na mesma rodada, `report.test.ts` passou a esperar `online_cents`, porque o `report_summary` do projeto é o da Stripe (B-007).
**Prevents:** acusar erro no estoque que não existe.

### L-023: Postgres 16 local na sessão na nuvem

**Context:** sessão na nuvem sem Docker nem acesso ao projeto Supabase.
**Solution:** `/usr/lib/postgresql/16/bin` vem instalado: `initdb` num diretório do usuário `postgres` (fora do scratchpad, que perde as permissões), stubs de `anon`/`authenticated`/`service_role`, `auth.users`, `auth.uid()`, `storage` e `extensions.pgcrypto`; aplicar as migrations (menos a do `pg_cron`) e o seed, e rodar o roteiro como `set role anon`.
**Prevents:** descobrir erro de SQL só no `db push`.

### L-025: Fonte do `next/font` não vale pelo nome em SVG

**Problem:** o selo do hero usava `fontFamily="Montserrat"`, mas o `next/font` carrega a fonte com outro nome. O navegador caía numa fonte mais larga, o texto passava da volta do círculo e o fim ("67 ·") sumia.
**Solution:** usar a variável (`var(--font-montserrat)`) e `textLength` igual à circunferência (2π·46 ≈ 289) no `textPath`.
**Prevents:** texto em SVG com fonte diferente da do site e cortado.

### L-026: Prévia de link gasta o link de uso único

**Context:** convite de funcionária em 2026-12-08: gerado às 17:37, aberto com sucesso às 17:41 sem ninguém carregar a página seguinte, e os dois toques da funcionária às 17:42 voltaram `otp_expired` ("One-time token not found") nos logs de auth do Supabase.
**Problem:** `/auth/confirm` rodava `verifyOtp` no GET. O WhatsApp (e leitores de e-mail ou o navegador, ao pré-carregar) abre o link para montar a prévia e gasta o token antes da pessoa.
**Solution:** GET só mostra a página com o botão; `verifyOtp` roda no POST do botão (server action). Robôs de prévia não enviam formulário.
**Prevents:** convite ou nova senha que chega "expirado" mesmo aberto na hora.

### L-003: Commit no PowerShell 5.1

**Problem:** here-string via stdin não chega ao `git commit -F -`.
**Solution:** escrever a mensagem num arquivo do scratchpad e usar `git commit -F <arquivo>`.

---

## Preferences

**Model Guidance Shown:** never
