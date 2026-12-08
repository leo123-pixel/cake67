# 17 · Tipo "Delivery" no produto — Tasks

**Design**: `.specs/features/17-delivery-products/design.md`
**Status**: Deployed (2026-12-08)

| Tarefa | Status | Notas |
|---|---|---|
| T1 Migration | ✅ | `20261208221248_delivery_products.sql`. **Ensaio no projeto (2026-12-08)**, num bloco desfeito no fim: 3 produtos marcados; delivery → `delivery`, Crunch Cake → `retirada`, bolo por kg → `livre`, vitrine + bolo → `retirada`, delivery + vitrine → `misto`; produto Delivery movido para Potes continua `delivery`; desmarcado em Potes vira `retirada`; flag em bolo por kg recusada pelo check; anon sem execute em `order_channel`. **Aplicada no projeto em 2026-12-08** pelo conector, antes do deploy (versão `20261208221248`, arquivo renomeado para bater): os 3 produtos ficaram com `delivery_only`; advisors sem aviso novo |
| T2 Tipos e validação | ✅ | `lib/database.types.ts`, `lib/validators/product.ts` (`FormProductType`, `storedProductType`, `formProductType`) |
| T3 Painel | ✅ | formulário (Tipo, dica, categorias agrupadas), lista, duplicar, categorias |
| T4 Site | ✅ | `lib/catalog.ts`, `lib/storefront.ts` |
| T5 Testes | ✅ | `tests/unit/delivery-products.test.ts` e ajustes em `delivery-menu.test.ts` e `validators.test.ts` (387 no total); integração: `delivery-product.ts` cria o produto Delivery numa categoria de vitrine e `delivery-menu.test.ts` ganhou a parte da etapa 17. `npm run test:integration` passou inteiro (Leonardo, 2026-12-08) |
| T6 SPEC, STATE (AD-032), verificação | ✅ | `lint`, `typecheck`, `test` e `build` passando |
| T7 Aplicar migration, PR e deploy | ✅ | migration aplicada antes do deploy; PR #63 mergeado e em produção em 2026-12-08, sem erros nos logs. Falta: mover Copo Palha, Coxinha de costela e Tiramissú para categorias comuns e excluir a categoria "Delivery" |
