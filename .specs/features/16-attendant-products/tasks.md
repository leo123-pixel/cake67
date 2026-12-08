# 16 · Atendente que cadastra produtos da própria loja — Tasks

**Design**: `.specs/features/16-attendant-products/design.md`
**Status**: Deployed (2026-12-08)

| Tarefa | Status | Notas |
|---|---|---|
| T1 Migration | ✅ | `20261208211918_attendant_products.sql`. **Ensaio no projeto (2026-12-08):** rodou inteira num bloco desfeito no fim, com atendente de teste da Jeribá: cria vitrine da loja; recusa bolo por kg (loja sem encomenda), todas as lojas, outra loja e duas lojas (`42501`); vê o próprio inativo e não vê inativo de outra loja; edita o próprio; não muda a loja (`42501`); não edita produto de outra loja nem de todas (0 linhas); não exclui (0 linhas, `delete_product` → `42501`); foto e adicional só no próprio produto; caminho de arquivo só `products/<próprio>/`; categoria recusada; sem a opção, nada. Depois conferido que coluna, funções, policies e dados de teste não ficaram. **Aplicada no projeto em 2026-12-08** pelo conector, antes do deploy (versão `20261208211918`, arquivo renomeado para bater); advisors só com o aviso esperado das funções novas (executáveis por `authenticated`, como `is_admin`), nenhuma para anon; site no ar respondendo |
| T2 `lib/database.types.ts` | ✅ | `staff.can_manage_products` |
| T3 `lib/auth.ts` e páginas/actions de Produtos | ✅ | `requireProductManager`, `getProductManagerContext`, `productStoreId`; actions conferem o produto e se o `update` mudou linha; fotos e ordem das fotos abertas ao atendente com a opção; excluir continua admin |
| T4 Formulário, lista e ações | ✅ | lista filtrada por `store_ids = {loja}`; formulário com a loja fixa e tipos da loja; sem Excluir para o atendente; produto de fora → `/admin/sem-permissao` |
| T5 Usuários: opção "Pode cadastrar produtos" | ✅ | caixa no convite e na edição, só com perfil Atendente; selo "Cadastra produtos" |
| T6 Menu e atalhos | ✅ | "Produtos" no menu; "Novo produto" e "Produtos" no início |
| T7 Testes unitários e de integração | ✅ | unitários em `validators.test.ts` (383 no total); `tests/integration/attendant-products.test.ts` escrito; `npm run test:integration` passou inteiro (Leonardo, 2026-12-08) |
| T8 SPEC §8, STATE (AD-031), verificação, PR | ✅ | SPEC §4 e §8 e STATE atualizados; `lint`, `typecheck`, `test` e `build` passando. PR #61 mergeado e em produção em 2026-12-08, sem erros nos logs. `npm run test:integration` passou (Leonardo, 2026-12-08). Falta conferir com a atendente da Jeribá |
