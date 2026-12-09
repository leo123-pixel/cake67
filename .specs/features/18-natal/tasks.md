# 18 · Natal 2026 — Tasks

- [x] T1 Migration `seasonal_products`, ensaio desfeito no projeto
- [x] T2 Tipos (`lib/database.types.ts`), validador e formulário do produto (tipo Natal), lista e duplicar
- [x] T3 Cardápios sem produtos Natal; `listSeasonalMenu()`
- [x] T4 Carrinho e checkout com a parte Natal (entrega ou retirada)
- [x] T5 Página `/natal`, link no menu e faixa na home
- [x] T6 Testes unitários e de integração
- [x] T7 Fotos em `supabase/seed-images/` (tiradas do PDF do catálogo, página 9), categoria e produtos (escondidos) criados depois da migration (2026-12-09)
- [ ] T8 lint, typecheck, test, build, commit; migration aplicada antes do deploy; PR e merge com o ok do Leonardo

## Notas

- O peso médio fica no fim da descrição ("... Peso médio 1 kg."); a página `/natal` mostra numa linha própria (`splitAverageWeight`), sem campo novo no painel.
- A capa do catálogo (`public/natal/capa.webp`) ilustra o topo de `/natal`.
- `tests/integration/natal.test.ts` roda com `npm run test:integration` (precisa da service role, só no computador do Leonardo).
