# 22 · Cupom só no Pix — Design

## Banco (migration `pix_only_coupons`, aplicada antes do deploy)

- `coupons.pix_only boolean default false`.
- `orders.pix_discount_cents integer default 0`: desconto de cupom só no Pix que ainda espera o Pix. Checks: entre 0 e `subtotal_cents`; só com cupom; nunca junto com `discount_cents`.
- `pix_discount_percent(amount, discount)`: porcentagem para `options.discounts.pix`, com duas casas, sobre o valor do link inteiro (a InfinitePay aplica sobre tudo, entrega inclusa). Limitada para o preço no Pix não ficar abaixo de R$ 1,00; nula quando não há desconto possível. `format_brl(cents)` para as notas de "conferir". As duas só para `service_role`.
- `quote_coupon` devolve `pix_only`. `apply_coupon` grava o desconto em `pix_discount_cents` (e `discount_cents = 0`) quando o cupom é só no Pix.
- `online_payment_eligible` e `begin_online_payment`: o preço no Pix (`total_cents - pix_discount_cents`) também precisa chegar a R$ 1,00. `begin_online_payment` devolve `pix_discount_percent` da soma das partes do link.
- `settle_online_payment`, com desconto esperando o Pix:
  - **Pix:** alvo = `round(valor * (100 - %) / 100)`. Aceita `paid_amount` ou `amount` a até 2 centavos do alvo. O desconto que de fato saiu (`valor - cobrado`) vai para `discount_cents` das partes, pelo peso de `pix_discount_cents` (a maior fica com o arredondamento); `amount_cents` e `paid_amount_cents` de cada parte passam a ser o valor com desconto (o relatório usa `amount_cents`).
  - **Pix pelo preço cheio:** "conferir" com "Pago no Pix sem o desconto do cupom X: devolver R$ Y".
  - **Outro valor:** "conferir" como antes, com o alvo do Pix na nota.
  - **Cartão:** `coupon_id`, `coupon_code` e `pix_discount_cents` limpos (o uso volta).
- `get_order_public` devolve `pix_discount_cents` no pedido e na outra parte.

## Site

- `linkBody` manda `options.discounts.pix` só com porcentagem entre 0 e 100 (exclusive). `payment_methods_enabled` continua com cartão e Pix.
- Checkout: cupom só no Pix não entra no total; linha "Cupom X, só no Pix", total cheio e "No Pix, com o cupom". Preço no Pix por parte só com duas partes. Aviso perto do botão "Escolha Pix para ter o desconto do cupom"; no WhatsApp, "Pague no Pix para ter o desconto do cupom".
- Página do pedido: linha do cupom, total e "No Pix"; texto do status com o preço no Pix; a outra parte mostra "ou R$ X no Pix".
- Mensagem do WhatsApp: `{subtotal}` mostra "Cupom X (só no Pix)" e `{taxa_entrega}` ganha "No Pix: R$ X".
- Meta (compra): o valor vem de `amount_cents` das partes depois de confirmar, então o Pix com cupom informa o que foi cobrado.

## Painel

- Cupons: caixa "Desconto só no Pix" com explicação; lista com "só no Pix".
- Pedido: linha do cupom e aviso "cobre R$ X no Pix ou R$ Y no cartão" enquanto o desconto espera o Pix. Comanda com as duas linhas.
