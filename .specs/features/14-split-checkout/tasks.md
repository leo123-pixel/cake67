# 14 · Checkout dividido — Tasks

- [x] T1 · Migration `split_checkout` (estrutura, `own_delivery_fee`, `place_order`, `create_checkout`, pagamento em grupo, `get_order_public`) e `database.types.ts`.
- [x] T2 · Cotação com km, `quoteDelivery` com entrega própria, `placeCheckout`, ViaCEP.
- [x] T3 · Pagamento: líder do grupo no link e no retorno.
- [x] T4 · Carrinho em partes (`cart.ts`, `use-cart`, `cart-view`).
- [x] T5 · Checkout em blocos com CEP.
- [x] T6 · Página do pedido com a outra parte.
- [x] T7 · Painel: ligação, entrega própria, Configurações.
- [x] T8 · Testes unitários (tabela, carrinho, CEP) e de integração (`split-checkout.test.ts`).
- [ ] T9 · `lint`, `typecheck`, `test`, `build` (feitos 2026-12-02); checagem prévia no projeto (as 7 funções substituídas são iguais às do repositório; sem colunas ou funções em conflito); migration aplicada (`20261202203912`, 2026-12-02); `test:integration` passando (2026-12-02); PR.
