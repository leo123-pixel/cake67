# 22 · Cupom só no Pix — Spec

**Decisão**: AD-038 (pedido de 2026-12-11)
**Status**: Em andamento

## Problema

O cupom da etapa 21 vale em qualquer forma de pagamento. A loja quer cupons que só dão desconto quando o cliente paga no Pix.

## O que a InfinitePay permite

A [Central de Ajuda do Checkout Integrado](https://ajuda.infinitepay.io/pt-BR/articles/10766888-como-usar-o-checkout-integrado-da-infinitepay) diz que em `payment_methods_enabled` "o credit_card sempre vai estar disponível": dá para tirar o Pix de um link, mas não o cartão. Travar o link no Pix (a primeira ideia) não funciona. A mesma página documenta `options.discounts.pix`, uma porcentagem que a própria InfinitePay tira só quando o cliente escolhe Pix. É isso que garante a regra.

## Escolhas (2026-12-11)

- **Painel, Cupons:** caixa "Desconto só no Pix" em cada cupom; a lista mostra "de desconto só no Pix".
- **O total não cai na hora.** Com cupom só no Pix, o checkout mostra o total cheio e, logo abaixo, "No Pix, com o cupom". Quem não usa esse cupom não vê pergunta nova.
- **Pago no site com Pix:** o desconto que a InfinitePay tirou entra no pedido (total, valor cobrado e relatório).
- **Pago no site com cartão:** sem desconto, e o cupom fica livre de novo (o uso volta, e "uma vez por cliente" também).
- **Pix pelo preço cheio:** o pagamento fica em "conferir", com a diferença para devolver.
- **Finalizado no WhatsApp:** mensagem, página do pedido, painel e comanda mostram o preço cheio e o preço no Pix; a loja cobra conforme a forma de pagamento.
- **Preço no Pix abaixo de R$ 1,00** (cupom de 100% na retirada): o pedido vai para o WhatsApp, como já acontece com total abaixo de R$ 1,00.

## Regras que não mudam

- Desconto calculado no banco, só sobre os produtos, nunca sobre a entrega.
- Cupom sem a caixa marcada funciona igual à etapa 21.
- Um cupom por pedido.

## Aceite

1. Cupom de 10% só no Pix, 2 fatias de R$ 22,00 na retirada: total R$ 44,00, no Pix R$ 39,60; o link vai com `discounts.pix = 10`.
2. Pago no Pix por R$ 39,60 (ou 1 a 2 centavos diferente): pedido pago com desconto de R$ 4,40 e total R$ 39,60.
3. Pago no cartão por R$ 44,00: pedido pago sem desconto, sem cupom, e o uso volta.
4. Pago no Pix por R$ 44,00: "conferir", com a nota "devolver R$ 4,40".
5. Pedido dividido pago num link só: a soma dos descontos é o que a InfinitePay tirou, repartida pelo cupom de cada parte.
6. Cupom comum continua dando o desconto na hora e o link vai sem `discounts`.

## Pendências

- Aplicar a migration no projeto antes do deploy e rodar `npm run test:integration`.
- **Um pagamento real pequeno no Pix com um cupom só no Pix** antes de divulgar: a documentação não diz se o `payment_check` devolve o valor com o desconto em `amount` ou em `paid_amount` (o banco aceita os dois) nem como a InfinitePay arredonda (o banco aceita até 2 centavos).
