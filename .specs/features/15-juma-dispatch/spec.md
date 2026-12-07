# 15 · Chamar o entregador da Juma pelo painel — Specification

**Status**: Approved (Leonardo no Claude Code, 2026-12-07) · decisão AD-030 · perguntas para a Juma ainda abertas

## Problem Statement

Desde a etapa 11 (AD-020) o site calcula a taxa de entrega pela Juma, e desde a etapa 13 (AD-022) o delivery é sempre entregue pela Juma. Mas, depois que o pedido chega, a loja ainda abre o sistema da Juma por fora, digita de novo o endereço e o telefone do cliente e acompanha o motoboy lá. O painel da Cake 67 não sabe se o entregador foi chamado, quem é, onde está, nem quanto a Juma cobrou de verdade, e o cliente não tem como acompanhar a entrega.

A API da Juma (plataforma Machine, **Entregas v2**) já permite abrir a entrega (`POST /entregas`), ver a situação (`GET /entregas/{id}/status` e `/detalhes`), pegar os links de rastreio (`GET /entregas/{id}/links-rastreio`) e cancelar (`POST /entregas/{id}/cancelar`). O cliente que a etapa 11 criou (`lib/delivery/machine.ts`) já tem a autenticação e o tratamento de erro.

## Goals

- [ ] A loja chama o entregador da Juma com um clique no pedido, sem digitar nada de novo.
- [ ] O painel mostra a situação da entrega, o entregador e o valor que a Juma cobrou.
- [ ] O cliente acompanha a entrega pela página do pedido.
- [ ] Nunca são abertas duas entregas para o mesmo pedido por engano (clique duplo, resposta lenta, duas abas).

## Out of Scope

- **Encomenda com entrega**: continua no carro da loja (AD-023), sem Juma. A Juma só mede a distância.
- **Entrega programada** (`POST /entregas/programadas`): o delivery sai no mesmo dia, então a entrega é aberta na hora.
- **Chamar sozinho** o entregador quando o pedido é pago ou confirmado: nesta etapa é sempre um clique de alguém da equipe.
- **Mudar o status do pedido sozinho** quando a Juma finaliza (ver D7).
- **Várias paradas** numa entrega (juntar pedidos de clientes diferentes num motoboy só).
- **Mapa com a posição do motoboy** dentro do painel ou do site: o cliente usa o link de rastreio da Juma.
- **Foto do comprovante de entrega**: a URL da Juma vale 30 minutos; não é guardada nem mostrada.
- **Cobrar do cliente** a diferença entre a taxa do site e o valor final da Juma: a Cake 67 absorve (AD-020).
- **Recibo** da Juma (`recibo-entrega`).

## Decisões

- **D1 · Só pedido de entrega pela Juma.** O botão aparece em pedido com `fulfillment = 'entrega'` e sem encomenda (parte de delivery ou de vitrine). Pedido de encomenda com entrega (carro próprio) não tem o botão.
- **D2 · Um clique, com o pedido pronto.** O botão "Chamar entregador" só fica disponível com o pedido em `pronto` (escolha do Leonardo, 2026-12-07). Nos outros status, não. O motoboy chega em poucos minutos, então o pedido precisa estar pronto para sair.
- **D3 · Pagamento online só avisa.** Se o pedido paga online (AD-021) e ainda não está `pago`, o painel avisa "O pagamento ainda não foi confirmado" e pede uma segunda confirmação antes de chamar, sem bloquear (escolha do Leonardo, 2026-12-07). Pedido com taxa a combinar ou pagamento combinado no WhatsApp chama normalmente.
- **D4 · Dados que vão para a Juma.** Tudo vem do banco, nada é digitado de novo:
  - partida (`partida`): rua e número, bairro, Campo Grande - MS, da loja do pedido (os mesmos campos da etapa 11);
  - categoria (`categoria_id`): a da loja (etapa 11);
  - parada (`paradas[0]`): endereço, número, complemento, bairro e referência do pedido; `nome_cliente_parada` e `telefone_cliente_parada` do cliente; `observacao_parada` com o código do pedido (ex. "Pedido C67-000123");
  - `id_externo`: o código do pedido (ex. `C67-000123`), com sufixo `-2`, `-3`... quando o pedido é chamado de novo depois de um cancelamento, porque a Juma recusa `id_externo` repetido (código 8);
  - `retorno`: não; `valor_cobrar`: não usado (o cliente já pagou ou combina com a loja).
- **D5 · Forma de pagamento da Juma.** A Cake 67 paga a Juma, não o cliente. `forma_pagamento = 'F'` (Faturado): a Cake 67 paga a Juma por fatura (Leonardo, 2026-12-07, confirmado com a Juma). O código fica numa configuração (`MACHINE_PAYMENT_METHOD`), não no código.
- **D14 · Login "empresa".** O login da API é usuário "empresa" da Cake 67 (Leonardo, 2026-12-07), então `POST /entregas` não precisa de `empresa_id` e a entrega fica na empresa e na fatura da Cake 67. O `'responsavel': Preenchimento obrigatório` do cadastro do webhook vem do esquema da API, que marca o campo como obrigatório para todos; para usuário "empresa" o valor enviado é trocado pela própria empresa. Conferência: `GET /webhooks` não devolve `responsavel` para usuário "empresa".
- **D15 · Situação pelos detalhes.** `GET /entregas/{id}/status` é só do gestor da central: o login "empresa" recebe `67: O usuário informado não pode realizar essa operação` (visto na primeira entrega real, C67-001029-2, 2026-12-07; a documentação confirma). Quando `/status` volta 67 (ou 63), a atualização lê `GET /entregas/{id}/detalhes`, que é liberado para empresa: a situação sai de `short_code`, ou de `full_code` traduzido para a letra, ou, sem nenhum dos dois, dos horários (finalizada, cancelada, saiu, aceita). Sem `fase` nesse caminho ("Entregador na loja" não aparece; a fase só existe em centrais habilitadas). Uma consulta por atualização, como antes.
- **D6 · Uma entrega ativa por pedido.** O banco garante no máximo uma chamada ativa por pedido (aberta, aguardando, aceita, em andamento). Uma nova só pode ser aberta depois que a anterior foi cancelada ou não atendida.
- **D7 · Status do pedido continua manual.** Quando a Juma diz "finalizada", o painel mostra "Entregue pela Juma" e oferece "Marcar como entregue" num clique, mas não muda o pedido sozinho (escolha do Leonardo, 2026-12-07; marcar `entregue` mexe nas peças da vitrine por peso, AD-018).
- **D8 · Situação por consulta, com webhook de aviso.** A situação é atualizada consultando a Juma: ao abrir o pedido no painel, com um botão "Atualizar" e a cada 30 segundos enquanto o pedido estiver aberto na tela e a entrega ativa. A página do cliente consulta o que está no banco (sem chamar a Juma a cada visita) e o servidor atualiza no máximo a cada 30 segundos por entrega. **Revisada em 2026-12-07** (pedido do Leonardo): a documentação de webhooks de Entregas v2 mostra o cadastro (`POST /webhooks`, tipo `status`), então entra também o webhook de status. Ele é só um aviso: o servidor acha a chamada pelo id da Juma e pergunta de novo pela API (freio de 5 s), sem confiar nem guardar nada do corpo (que traz CPF, foto e chave Pix do entregador). A consulta a cada 30 s continua como reserva.
- **D12 · Webhook protegido e cadastrado só com ok.** A URL cadastrada leva um token (`MACHINE_WEBHOOK_TOKEN`). A assinatura `Signature-V2` é conferida e registrada no log; só passa a recusar (`MACHINE_WEBHOOK_SIGNATURE=enforce`) quando a Juma confirmar a conta da assinatura e os eventos reais baterem. O cadastro na Juma é feito pela equipe com `npm run juma:webhook -- register`, depois do ok do Leonardo, nunca pelo deploy.
- **D13 · Entregador que desiste não fecha a chamada na hora.** Quando o entregador cancela, a Juma pode devolver a mesma entrega para a distribuição (`will_reopen`). A consulta não diz isso, então: com `will_reopen` verdadeiro no webhook, ou nos 3 minutos depois de um cancelamento do entregador, a chamada continua ativa como "Procurando entregador" (sem os dados do entregador que desistiu). Passado esse tempo sem nova situação, ela fecha como cancelada e libera chamar de novo.
- **D9 · Quem pode.** Admin em qualquer loja; atendente só nos pedidos da própria loja, como o resto do painel. Fica registrado quem chamou e quem cancelou.
- **D10 · Credenciais e ambiente.** As mesmas variáveis `MACHINE_*` da etapa 11, só no servidor. Os previews e os testes apontam para a homologação da Machine (`api-vendas.taximachine.com.br`, onde nada é chamado de verdade) quando houver login de homologação; produção usa a API real.
- **D11 · Cliente vê só a situação e o link.** A página `/pedido/[code]` mostra a situação da entrega e o link de rastreio da Juma, sem nome, telefone, placa ou veículo do entregador (escolha do Leonardo, 2026-12-07).

---

## User Stories

### P1: Chamar o entregador ⭐ MVP

**User Story**: Como atendente, quero chamar o motoboy da Juma direto do pedido, para não digitar o endereço de novo em outro sistema.

1. WHEN abro um pedido em `pronto` que se encaixa em D1 THEN SHALL ver o botão "Chamar entregador" com o resumo do que vai para a Juma (loja de partida, endereço do cliente, categoria, taxa cobrada do cliente).
2. WHEN clico em "Chamar entregador" THEN o servidor SHALL abrir a entrega na Juma com os dados de D4 e gravar a chamada com o número da Juma (`id_mch`), quem chamou e quando.
3. WHEN a Juma abre a entrega THEN o painel SHALL mostrar "Procurando entregador" e o botão SHALL sumir (D6).
4. WHEN a Juma recusa (erro de validação, sem motoboy por perto, fora da área, sem tarifa) THEN o painel SHALL mostrar o motivo em português para a equipe, com a mensagem da Juma, e o botão SHALL continuar disponível.
5. WHEN a Juma responde "sucesso" mas sem `id_mch` (recusa com `erros` ou `mensagens`) THEN SHALL ser tratado como recusa (item 4).
6. WHEN o pedido não tem loja configurada para a Juma (sem endereço ou categoria) ou o servidor não tem as chaves THEN o botão SHALL aparecer desabilitado com o motivo.
7. WHEN a chamada é registrada THEN a linha do tempo do pedido no painel SHALL ganhar "Entregador chamado (Juma nº 140) por Fulana".

**Independent Test**: na homologação, chamar o entregador de um pedido de delivery pronto e ver a chamada no painel e na Juma com o endereço e o telefone do cliente; clicar duas vezes rápido e ver uma chamada só.

### P1: Acompanhar a entrega no painel ⭐ MVP

**User Story**: Como atendente, quero ver em que pé está a entrega e quem é o motoboy, para responder o cliente.

1. WHEN a entrega está ativa e abro o pedido THEN o painel SHALL mostrar a situação traduzida (tabela abaixo) e a hora da última atualização.
2. WHEN um entregador aceita THEN SHALL mostrar nome, telefone (com link para WhatsApp e ligação), placa e modelo do veículo.
3. WHEN a entrega está ativa THEN SHALL mostrar o link de rastreio da Juma, para a equipe copiar e mandar ao cliente.
4. WHEN a Juma finaliza THEN SHALL mostrar "Entregue pela Juma" com a hora e o valor final, e oferecer "Marcar como entregue" (D7).
5. WHEN a Juma não atende (`N`) ou cancela por conta própria THEN o painel SHALL avisar em destaque ("Nenhum entregador aceitou. Chame de novo.") e liberar o botão "Chamar entregador" de novo.
6. WHEN a lista de pedidos do painel é exibida THEN cada pedido de entrega SHALL ter um selo com a situação da entrega (sem chamada, procurando, a caminho, entregue, não atendida).
7. WHEN a Juma avisa pelo webhook que a entrega mudou THEN o servidor SHALL consultar a Juma e gravar a nova situação em segundos, sem esperar a próxima consulta de 30 s (D8).
8. WHEN o entregador desiste e a Juma volta a procurar outro THEN o painel SHALL mostrar "Procurando entregador" com o aviso de que o entregador cancelou, e não liberar uma segunda chamada (D13).

Situações da Juma no painel:

| Juma (`status`) | Painel |
| --- | --- |
| `L`, `R`, `D`, `T`, `G`, `P` | Procurando entregador |
| `A` (com `fase` `a_caminho`/`proximo`) | Entregador a caminho da loja |
| `A` (com `fase` `no_local`) / `AP` | Entregador na loja |
| `AC`, `E` | Saiu para entrega |
| `S` | Entregador em espera |
| `F` | Entregue pela Juma |
| `N` | Nenhum entregador aceitou |
| `C` | Cancelada (com quem cancelou: loja, entregador ou Juma) |
| outro | Situação desconhecida (com o código) |

### P1: Cancelar o entregador ⭐ MVP

**User Story**: Como atendente, quero cancelar a chamada quando o cliente desiste ou chamei por engano.

1. WHEN a entrega está ativa e não finalizada THEN o painel SHALL mostrar "Cancelar entregador".
2. WHEN ainda não há entregador aceito THEN o cancelamento SHALL ir com o motivo aceito antes do aceite (`motivo_id` 10), sem perguntar.
3. WHEN já há entregador aceito THEN o painel SHALL pedir um motivo da lista da Juma (traduzida) antes de cancelar, e avisar que a Juma pode cobrar pelo cancelamento.
4. WHEN a Juma confirma THEN a chamada SHALL ficar "Cancelada pela loja" com quem cancelou e quando, e o botão "Chamar entregador" SHALL voltar.
5. WHEN a Juma recusa o cancelamento (já finalizada, agrupada, motivo inválido) THEN o painel SHALL mostrar o motivo e atualizar a situação.
6. WHEN cancelo o pedido no painel com uma entrega ativa THEN o painel SHALL avisar "Este pedido tem um entregador chamado" e oferecer cancelar o entregador junto; se a Juma recusar, o pedido SHALL ser cancelado mesmo assim e a entrega SHALL ficar marcada "a conferir na Juma".

### P2: Cliente acompanha a entrega

**User Story**: Como cliente, quero saber se meu pedido já saiu e acompanhar o motoboy.

1. WHEN abro `/pedido/[code]` e a entrega está ativa THEN SHALL ver a situação em linguagem de cliente ("Procurando entregador", "Entregador a caminho da loja", "Saiu para entrega", "Entregue") e o botão "Acompanhar entrega" com o link de rastreio da Juma.
2. WHEN a entrega foi cancelada ou não atendida THEN a página SHALL não mostrar nada da Juma (o pedido continua com o status normal).
3. WHEN vejo a página THEN SHALL ver só a situação e o link de rastreio (D11), nunca nome, telefone, placa ou veículo do entregador.

### P2: Custo real da entrega

**User Story**: Como admin, quero comparar o que cobrei do cliente com o que a Juma cobrou, para saber quanto a Cake 67 está absorvendo.

1. WHEN a entrega é finalizada THEN SHALL ficar gravado o valor final da Juma (`final_value`) e os km rodados.
2. WHEN abro o pedido THEN SHALL ver "Cobrado do cliente: R$ 12,40 · Juma: R$ 13,10".
3. WHEN exporto o CSV THEN SHALL haver as colunas "Entrega Juma (valor final)" e "Diferença".

### P3: Mensagem pronta para o cliente

1. WHEN o entregador é aceito THEN o painel SHALL oferecer "Avisar cliente", que abre o WhatsApp do cliente com uma mensagem pronta e o link de rastreio (modelo editável em Configurações, como a confirmação da AD-015).

---

## Edge Cases

- WHEN a equipe clica duas vezes, ou duas abas chamam ao mesmo tempo THEN o banco SHALL deixar só uma chamada passar (D6); a outra SHALL ver "O entregador já foi chamado".
- WHEN a Juma demora mais de 8 segundos ou devolve erro 500 com código 0 THEN a chamada SHALL ficar "Não sabemos se a Juma abriu a entrega" e o painel SHALL pedir para conferir no sistema da Juma antes de chamar de novo, com um botão "Chamar mesmo assim" (que usa um `id_externo` novo).
- WHEN a Juma recusa por `id_externo` repetido (código 8) THEN o servidor SHALL tentar uma vez com o próximo sufixo.
- WHEN a Juma limita as chamadas (HTTP 429) THEN o painel SHALL dizer "A Juma pediu para esperar. Tente de novo em N segundos." usando o `Retry-After`.
- WHEN o pedido muda de loja no painel depois de chamar THEN a troca SHALL ser recusada enquanto houver entrega ativa.
- WHEN o endereço do pedido é corrigido no painel depois de chamar THEN o painel SHALL avisar que a Juma não é atualizada e sugerir cancelar e chamar de novo.
- WHEN a Juma agrupa a entrega com outra (status `U`, código 97 no cancelamento) THEN o painel SHALL mostrar "Agrupada pela Juma" e não tentar cancelar pela API.
- WHEN a consulta de situação falha THEN o painel SHALL manter a última situação conhecida com "não foi possível atualizar agora" e a hora da última atualização.
- WHEN pedidos antigos ou pedidos de retirada são exibidos THEN nada da Juma SHALL aparecer e nada SHALL quebrar.
- WHEN a Juma devolve dados do entregador THEN só nome, telefone, placa e modelo SHALL ser gravados (o CPF que a API manda SHALL ser descartado).
- WHEN o webhook chega sem o token certo, com corpo que não é de situação ou de uma entrega que o site não conhece THEN nada SHALL mudar; a rota responde 200 para o que não é dela, para a Juma não bloquear o webhook.
- WHEN o mesmo evento chega de novo (a Juma entrega "pelo menos uma vez") ou vários chegam juntos THEN o servidor SHALL consultar a Juma no máximo uma vez a cada 5 s por entrega.
- WHEN o banco falha ao receber o webhook THEN a rota SHALL responder erro para a Juma tentar de novo; a consulta de 30 s cobre se o reenvio não vier.

---

## Open Questions

**Para a Juma:**

- ~~Forma de pagamento~~: `F` (Faturado), confirmada pelo Leonardo com a Juma em 2026-12-07 (D5).
- ~~Usuário "empresa" ou `empresa_id`~~: o login é "empresa" (Leonardo, 2026-12-07, D14).
- ~~Como cadastrar o webhook de status~~: está em `/pages/v2/entregas/webhooks/endpoint/post.md` (2026-12-07). Continua aberto: qual é a mensagem que entra no HMAC-SHA-512 do `Signature-V2` no webhook de **status** (no de posição é o corpo inteiro)? E o usuário "empresa" da Cake 67 pode cadastrar webhook de `status` (o campo `responsavel` fica automático)? (D12) **Em 2026-12-07** o cadastro pediu `responsavel`; o login é "empresa" (Leonardo) e o esquema marca o campo como obrigatório para todos (D14). Cadastrar com `solicitante` e conferir no `list` que o webhook volta sem `responsavel`.
- Quanto custa cancelar depois do aceite? A documentação tem a ocorrência "taxa de cancelamento cobrada", mas não o valor.
- ~~Significado dos `motivo_id`~~: está na documentação (T1, 2026-12-07).
- ~~Login de homologação~~: o Leonardo decidiu usar o login de produção (2026-12-07). O primeiro teste é em produção, combinado com a Juma, abrindo e cancelando antes do aceite; a T13 sai. Pergunta original: existe login de homologação para a Cake 67 (`api-vendas.taximachine.com.br`)? Na etapa 11 a resposta foi que não, mas a etapa 11 só fazia consultas; esta abre entregas reais.
- O valor final pode ser diferente da estimativa? Em quais casos (espera, km a mais)? `estimated_value` e `final_value` estão em reais?
- Pergunta ainda aberta da etapa 11: cada loja (cada CNPJ) precisa de cadastro próprio? Se sim, as faturas da Juma saem por loja e o design ganha um login por loja.

**Respondidas pelo Leonardo (2026-12-07):** botão só em `pronto` (D2); pagamento online não confirmado só avisa (D3); status do pedido manual (D7); cliente vê só situação e link (D11).

---

## Success Criteria

- [ ] Na homologação (ou num teste real combinado com a Juma), chamar o entregador de um pedido de delivery abre a entrega na Juma com o endereço, o nome e o telefone do cliente sem digitar nada.
- [ ] Clique duplo ou duas abas abrem uma entrega só.
- [ ] Situação, entregador e link de rastreio aparecem no painel e atualizam sem recarregar a página.
- [ ] Cancelar o entregador cancela na Juma e libera chamar de novo.
- [ ] Encomenda com entrega (carro próprio), pedidos de retirada e pedidos fora de `pronto` não mostram o botão.
- [ ] Atendente da Loja 2 não chama nem cancela entregador de pedido da Loja 1.
- [ ] Nenhuma credencial da Juma aparece no bundle do navegador; CPF do entregador não é gravado.
- [ ] Com o webhook cadastrado, uma mudança na Juma aparece no painel em poucos segundos; sem ele, em até 30 s.
- [ ] `lint`, `typecheck`, `test`, `test:integration` e `build` passando.

---

## Referências

- Machine, Entregas v2: abrir entrega (`/pages/v2/entregas/endpoint/post.md`), status (`get-status.md`), detalhes (`get-detalhes.md`), cancelar (`post-cancelar.md`) em https://docs.machine.global. Também lidos na T1: links de rastreio (`get-links-rastreio.md`), limites (`rate-limit.md`), changelog de Entregas e webhooks (`/pages/v2/referencia/webhooks/sobre.md`). Webhooks de Entregas (2026-12-07): `/pages/v2/entregas/webhooks/sobre.md` (corpo do evento de status, `will_reopen`, reenvio, `Signature-V2`) e `endpoint/{post,get,get-status,put,delete}.md`.
- Etapa 11 (`.specs/features/11-delivery-fee/`): cliente `lib/delivery/machine.ts`, endereço e categoria por loja.
- AD-020 (taxa da Juma), AD-021 (pagamento online), AD-022 (delivery sempre com entrega), AD-023 (encomenda no carro próprio).
