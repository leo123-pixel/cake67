# 15 · Chamar o entregador da Juma pelo painel — Tasks

**Design**: `.specs/features/15-juma-dispatch/design.md`
**Status**: In Progress (2026-12-07)

| Tarefa | Status | Notas |
|---|---|---|
| T1 Ler o resto da documentação da Machine | ✅ | Rastreio: `data[]` por parada com `link_rastreio`. Limite: 650/min por chave em `/entregas/*`. Motivos de cancelamento com texto (lista do painel no design). Existe webhook de status assinado (`Signature-V2`, HMAC-SHA-512), mas sem cadastro nem conta da assinatura na documentação: fica a consulta, webhook depois (design). Há taxa de cancelamento (ocorrência `CF`), valor não documentado |
| T2 Migration `20261207183007_courier_calls.sql` | ✅ | enum, tabela, índice único parcial, RLS e GRANTs, `courier_call_begin`, `courier_call_record`, `courier_call_cancel_check`, `courier_stage`, `get_order_courier`, trigger `guard_courier_call`; erros `CK051`–`CK058`. **Validada num Postgres 16 local** (L-023, 2026-12-07): todas as migrations + seed aplicam; roteiro passou com recusa fora de `pronto` (`CK020`), retirada e encomenda (`CK051`), pedido sem endereço em campos (`CK057`), outra loja (`42501`), segunda chamada (`CK054`), equipe e anon sem escrita na tabela nem em `courier_call_record`, anon sem leitura, outra loja não vê a chamada, cancelar em `abrindo` (`CK055`), cliente sem dados do entregador, guarda de endereço (`CK056`) e liberada depois, estado final não reabre (`CK058`), `ativa` sem id da Juma (constraint), `incerta` sem e com nova chamada (`CK053` → `conferir`, sufixos `-2` e `-3`), finalizada vista como "entregue" sem link. **Ensaio no projeto real (2026-12-07):** a migration rodou inteira dentro de um bloco desfeito no fim; antes, conferido que nada `courier*` existia e que `order_lock`, `can_manage_store` e `staff_name` têm o mesmo hash do repositório; checagens iguais às do local (RLS ligado, equipe só lê, anon sem acesso à tabela, `courier_call_record` só para service role, `get_order_courier` para anon, trigger de guarda, número de pedidos igual) e o banco ficou como antes. **Aplicada no projeto em 2026-12-07** pelo conector (versão `20261207183007`, arquivo renomeado para bater); advisors só com os avisos esperados das funções novas; site no ar respondendo |
| T3 `lib/database.types.ts` à mão | ✅ | tabela, enum e as quatro funções chamadas pelo código; `rls.test.ts` ganhou `courier_calls` (leitura e inserção recusadas para anon) |
| T4 `lib/delivery/machine.ts`: abrir, situação, detalhes, rastreio, cancelar | ✅ | funções puras de montagem e leitura; `call()` com `Retry-After`; `MACHINE_PAYMENT_METHOD` em `readMachineConfig` (opcional, validada) e no `.env.example` |
| T5 `lib/delivery/courier-status.ts` | ✅ | mapa de status/fase → rótulo do painel, `stage` do cliente (espelho de `courier_stage`) e estado; selo da lista; motivos de cancelamento com o texto da documentação |
| T6 `lib/delivery/courier.ts` + Server Actions | ✅ | `callCourier`, `refreshCourierCall` (freio de 30 s), `cancelCourier`; actions `callCourierAction`, `refreshCourierAction`, `cancelCourierAction`; `cancelOrder` com "cancelar o entregador também"; erros `CK051`–`CK056` |
| T7 Painel: bloco do entregador no pedido | ⏳ | `components/admin/orders/courier-panel.tsx`: chamar (com aviso de pagamento), situação, entregador, rastreio, cancelar, `incerta`, "Marcar como entregue"; atualização a cada 30 s com a aba visível |
| T8 Painel: linha do tempo, lista e cancelar pedido | ⏳ | chamadas na linha do tempo; selo da situação na lista; caixa no diálogo de cancelar pedido |
| T9 Página do cliente `/pedido/[code]` | ⏳ | situação e "Acompanhar entrega" (D11), atualização com freio ao abrir |
| T10 Custo real (P2) | ⏳ | "Cobrado do cliente · Juma" no pedido; colunas "Entrega Juma (valor final)" e "Diferença" no CSV |
| T11 Testes unitários `tests/unit/courier.test.ts` | ✅ | 19 casos: corpo do `POST /entregas`, telefone nacional, abertura (aberta, 200 sem `id_mch`, 400, código 8, 429 com `Retry-After`, 500/código 0, timeout), situação, detalhes sem CPF nem foto, rastreio só `https`, cancelar, mapa de status e selos. `courier.ts` (servidor) fica para o teste de integração e o teste com a Juma |
| T12 Testes de integração `tests/integration/courier.test.ts` + `rls.test.ts` | ⏳ | sem chamar a Juma; roda contra o projeto real (Leonardo), depois da migration |
| T13 `juma:check -- --dispatch` | ⏳ | abre e cancela uma entrega só na homologação; recusa a URL de produção |
| T14 README e aviso de privacidade | ⏳ | README: fluxo da chamada, variáveis, teste com a Juma. Privacidade: nome, telefone e endereço do cliente vão para a Juma ao chamar o entregador |
| T15 Verificação e entrega | ⏳ | Depois da T6 (2026-12-07): `lint` (só os 2 avisos antigos), `typecheck`, `test` (340) e `build` passando; nada da Juma no bundle além dos nomes das variáveis no texto de ajuda da etapa 11. Falta: `test:integration`, PR, deploy e conferência no painel |
| P3 Mensagem "Avisar cliente" com o link de rastreio | ⏸ | fica para depois da etapa (spec, P3) |

## Depende da Juma

- `MACHINE_PAYMENT_METHOD` (forma de pagamento da corrida). Sem ela, tudo vai para o ar e o botão fica desabilitado com o motivo.
- Login de homologação, para T13 e para testar sem abrir corrida real. Sem ele, o primeiro teste é em produção, combinado com a Juma, abrindo e cancelando antes do aceite.
- Texto dos motivos de cancelamento (T5) e se há cobrança por cancelamento depois do aceite (texto do aviso em T7).
- Webhook de entregas: se existir, entra depois como uma rota nova que chama `refreshCourierCall(force)`, sem mudar o resto.
