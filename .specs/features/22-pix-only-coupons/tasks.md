# 22 · Cupom só no Pix — Tasks

- [x] T1 Migration e validação em Postgres 16 local (todas as migrations, seed e 23 checagens: prévia, total cheio, porcentagem do link, Pix com desconto, valor em `amount` ou `paid_amount`, arredondamento, cartão liberando o cupom e o "uma vez por cliente", Pix pelo preço cheio, valor errado, cupom comum igual, pedido dividido num link, preço no Pix abaixo de R$ 1,00, cancelado devolvendo o uso, anon sem as funções novas)
- [x] T2 Tipos, validador, painel de cupons
- [x] T3 Checkout, página do pedido, WhatsApp, painel do pedido e comanda
- [x] T4 Link da InfinitePay (`discounts.pix`) e valor da compra para a Meta
- [x] T5 Testes unitários (`tests/unit/pix-only-coupons.test.ts`, Meta) e de integração (`tests/integration/pix-only-coupons.test.ts`, não rodado: sessão sem acesso ao projeto)
- [x] T6 Migration aplicada no projeto antes do deploy e `npm run test:integration` (migration aplicada em 2026-12-12, versão `20261212170405`; `npm run test:integration` passou inteiro em 2026-12-12, 159 testes)
- [ ] T7 PR, deploy e um pagamento real pequeno no Pix com cupom só no Pix
