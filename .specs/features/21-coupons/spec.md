# 21 · Cupom de desconto — Spec

**Decisão**: AD-037 (pedido de 2026-12-11)
**Status**: Em andamento

## Problema

O site não tem como dar desconto. Promoções (Natal, primeira compra, parcerias) só eram combinadas no WhatsApp, fora do pagamento online.

## Escolhas (2026-12-11)

- **Tipo:** porcentagem **ou** valor fixo, escolhido em cada cupom.
- **Sobre o quê:** só sobre os produtos, **nunca** sobre a taxa de entrega. Valor fixo maior que os produtos para nos produtos.
- **Limites (todos opcionais):** validade (início e fim), limite total de usos, uma vez por cliente (WhatsApp) e pedido mínimo.
- **Onde vale:** escolhido em cada cupom entre Vitrine (retirada), Delivery, Encomendas (bolos, cento e kits) e Natal. Item fora desses lugares fica sem desconto.
- **Pedido dividido** (pronta entrega + encomenda): o desconto é repartido entre os dois pedidos e conta como **um** uso.

## O que muda

- **Painel, Cupons (só administrador):** lista com status (vigente, agendado, encerrado, esgotado, inativo) e usos; cadastro com código, tipo, desconto, onde vale, período, limite de usos, uma vez por cliente, pedido mínimo e ativo. Cupom usado não se exclui (desativa).
- **Checkout:** campo "Cupom de desconto" no resumo. O banco confere o código e mostra o desconto em cada parte; o total já sai com desconto. Ao trocar loja, entrega/retirada ou itens, confere de novo.
- **Pedido:** guarda o cupom e o desconto. Total = produtos − desconto + entrega. Página do pedido, painel, comanda, mensagem do WhatsApp, pagamento online, relatório (faturamento líquido de cupons) e CSV mostram o desconto.

## Regras que não mudam

- Preço e desconto vêm do banco; o navegador só diz o código.
- A taxa de entrega continua vindo da cotação guardada no servidor.
- Pedido sem cupom fica igual (desconto 0, mesmo total).

## Aceite

1. Cupom de 10% na vitrine: 2 fatias de R$ 18,00 com retirada dão R$ 3,60 de desconto e total R$ 32,40.
2. Cupom de 100% no Delivery: os produtos zeram e o total é só a taxa de entrega.
3. Cupom de valor fixo num pedido dividido: a soma dos descontos é o valor do cupom, proporcional a cada parte, e conta como um uso.
4. Cupom esgotado, fora do prazo, já usado pelo WhatsApp, abaixo do mínimo ou sem itens participantes é recusado (`CK020`) e nenhum pedido é criado.
5. Pedido cancelado ou expirado devolve o uso do cupom.
6. Anon não lê a tabela de cupons; só confere um código pelo `quote_coupon`.

## Pendências

- Aplicar a migration no projeto antes do deploy, rodar `npm run test:integration` e testar um cupom real no site.
