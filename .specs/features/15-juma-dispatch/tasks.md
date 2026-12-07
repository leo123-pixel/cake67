# 15 · Chamar o entregador da Juma pelo painel — Tasks

**Design**: `.specs/features/15-juma-dispatch/design.md`
**Status**: Planned (2026-12-07)

| Tarefa | Status | Notas |
|---|---|---|
| T1 Ler o resto da documentação da Machine | ⏳ | `links-rastreio` (formato da resposta), `rate-limit.md`, changelog de Entregas v2 e `referencia/webhooks/sobre.md` (se cobre entregas). Ajustar o design se algo mudar. Não depende da Juma |
| T2 Migration `20261207000100_courier_calls.sql` | ⏳ | enum, tabela, índice único parcial, RLS e GRANTs, `courier_call_begin`, `courier_call_record`, `courier_call_cancel_check`, `courier_stage`, `get_order_courier`, trigger `guard_courier_call`. Validar num Postgres local com todas as migrations + seed (como na etapa 11) e ensaiar no projeto dentro de um bloco desfeito antes de aplicar |
| T3 `lib/database.types.ts` à mão | ⏳ | tabela, enum e as cinco funções |
| T4 `lib/delivery/machine.ts`: abrir, situação, detalhes, rastreio, cancelar | ⏳ | funções puras de montagem e leitura; `call()` com `Retry-After`; `MACHINE_PAYMENT_METHOD` em `readMachineConfig` (opcional, validada) e no `.env.example` |
| T5 `lib/delivery/courier-status.ts` | ⏳ | mapa de status/fase → rótulo do painel, `stage` do cliente e estado; motivos de cancelamento ("Motivo N" até a Juma explicar) |
| T6 `lib/delivery/courier.ts` + Server Actions | ⏳ | `callCourier`, `refreshCourierCall` (freio de 30 s), `cancelCourier`; actions `callCourierAction`, `refreshCourierAction`, `cancelCourierAction`; `cancelOrder` com "cancelar o entregador também"; erros `CK051`–`CK056` |
| T7 Painel: bloco do entregador no pedido | ⏳ | `components/admin/orders/courier-panel.tsx`: chamar (com aviso de pagamento), situação, entregador, rastreio, cancelar, `incerta`, "Marcar como entregue"; atualização a cada 30 s com a aba visível |
| T8 Painel: linha do tempo, lista e cancelar pedido | ⏳ | chamadas na linha do tempo; selo da situação na lista; caixa no diálogo de cancelar pedido |
| T9 Página do cliente `/pedido/[code]` | ⏳ | situação e "Acompanhar entrega" (D11), atualização com freio ao abrir |
| T10 Custo real (P2) | ⏳ | "Cobrado do cliente · Juma" no pedido; colunas "Entrega Juma (valor final)" e "Diferença" no CSV |
| T11 Testes unitários `tests/unit/courier.test.ts` | ⏳ | ver design, "Testes" |
| T12 Testes de integração `tests/integration/courier.test.ts` + `rls.test.ts` | ⏳ | sem chamar a Juma; roda contra o projeto real (Leonardo), depois da migration |
| T13 `juma:check -- --dispatch` | ⏳ | abre e cancela uma entrega só na homologação; recusa a URL de produção |
| T14 README e aviso de privacidade | ⏳ | README: fluxo da chamada, variáveis, teste com a Juma. Privacidade: nome, telefone e endereço do cliente vão para a Juma ao chamar o entregador |
| T15 Verificação e entrega | ⏳ | `lint`, `typecheck`, `test`, `build`; migration no projeto; `test:integration`; PR, deploy e conferência no painel |
| P3 Mensagem "Avisar cliente" com o link de rastreio | ⏸ | fica para depois da etapa (spec, P3) |

## Depende da Juma

- `MACHINE_PAYMENT_METHOD` (forma de pagamento da corrida). Sem ela, tudo vai para o ar e o botão fica desabilitado com o motivo.
- Login de homologação, para T13 e para testar sem abrir corrida real. Sem ele, o primeiro teste é em produção, combinado com a Juma, abrindo e cancelando antes do aceite.
- Texto dos motivos de cancelamento (T5) e se há cobrança por cancelamento depois do aceite (texto do aviso em T7).
- Webhook de entregas: se existir, entra depois como uma rota nova que chama `refreshCourierCall(force)`, sem mudar o resto.
