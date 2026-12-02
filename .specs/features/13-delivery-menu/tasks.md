# 13 · Cardápio de delivery — Tasks

**Spec**: `.specs/features/13-delivery-menu/spec.md`
**Status**: In Progress (2026-12-02)

Design curto (etapa pequena, sem `design.md`): a categoria `delivery` reaproveita tudo da vitrine (tipo `vitrine`, estoque, reserva, `product_availability`, pagamento). O que muda é o canal do pedido, calculado no banco por `order_channel(lines)` a partir do tipo da categoria de cada item: `delivery`, `retirada`, `livre` ou `misto`. No navegador, a linha do carrinho leva `channel: "delivery"`.

| Tarefa | Status | Notas |
|---|---|---|
| T1 Migration `20261202190331_delivery_menu_enums.sql` (`category_kind` + `delivery`) | ✅ | Arquivo separado: valor de enum só vale depois do commit. Aplicada em 2026-12-02 pelo conector |
| T2 Migration `20261202190423_delivery_menu.sql` | ✅ | `order_channel` (interna), `quote_order` com `channel`, `create_order` com `CK017`. **Aplicada em 2026-12-02** pelo conector, depois do deploy; os arquivos foram renomeados para as versões gravadas no projeto. Antes, conferido que `create_order` e `quote_order` no banco eram iguais às do repositório (md5). Ensaio desfeito no fim: delivery com entrega aceito e estoque 5→4; delivery com retirada, vitrine com entrega e os dois juntos recusados com `CK017`; vitrine com retirada aceito. Anon sem `order_channel`; advisors sem aviso novo |
| T3 `lib/database.types.ts` à mão | ✅ | |
| T4 Carrinho: `channel`, `cartChannel`, `mixesChannels`, `allowedFulfillment`; pergunta antes de misturar | ✅ | `lib/cart/cart.ts`, `components/site/use-cart.ts` |
| T5 Home: seção Delivery (`HomeVitrine variant="delivery"`), link no header | ✅ | Header conferido de 870 a 1440 px numa linha |
| T6 Checkout: entrega fixa no delivery, retirada fixa na vitrine; `CK017` | ✅ | |
| T7 Página do produto de delivery | ✅ | Adiciona com `channel` |
| T8 Painel: tipo Delivery em Categorias; produto de delivery só unitário | ✅ | |
| T9 Testes unitários `tests/unit/delivery-menu.test.ts` | ✅ | |
| T10 Integração `tests/integration/delivery-menu.test.ts`; `delivery.test.ts` e `payments.test.ts` passam a usar produto de delivery | ⏳ | Escritos; rodar `npm run test:integration` depois de aplicar as migrations |
| T11 Entrega | ⏳ | PR #33 mergeado e em produção (2026-12-02); migrations aplicadas. Falta: `npm run test:integration` no computador do Leonardo e cadastrar o cardápio no painel |

## Ordem de publicação

1. Merge e deploy do código (funciona com o banco atual: o checkout já fixa retirada na vitrine; a categoria Delivery só existe depois do passo 2).
2. Migrations (feito pelo conector em 2026-12-02).
3. `npm run test:integration`.
4. Painel: criar a(s) categoria(s) Delivery, os produtos e o estoque por loja. Enquanto não houver produto, a seção mostra "Nenhum produto no delivery desta loja no momento."
