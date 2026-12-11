# 21 · Cupom de desconto — Design

## Banco (migration `coupons`, aplicada antes do deploy)

- Enum `coupon_kind` (`percentual`, `valor`) e tabela `coupons`: `code` único (maiúsculas, letras e números, 3 a 20), `kind`, `value` (1 a 100 % ou centavos), `channels text[]` (`vitrine`, `delivery`, `encomenda`, `natal`), `starts_at`, `ends_at`, `max_uses`, `once_per_customer`, `min_subtotal_cents`, `active`. RLS: só admin. GRANT para `authenticated` e `service_role`; anon sem grant.
- `orders`: `coupon_id` (FK restrict), `coupon_code` (cópia do código), `discount_cents` (0 a `subtotal_cents`). `total_cents` recriada: `subtotal_cents - discount_cents + coalesce(delivery_fee_cents, 0)`. Pagamento online, `get_order_delivery` e a página do pedido usam esse total sem outra mudança.
- `coupon_line_channel(type, seasonal, fulfillment)`: Natal se o produto é sazonal; Encomenda se `bolo_kg`, `cento` ou `kit`; senão Delivery na entrega e Vitrine na retirada (produto nos dois lugares segue a saída do pedido).
- `coupon_evaluate(coupon, parts, whatsapp)`: confere ativo, período, usos (checkouts não cancelados nem expirados), uma vez por WhatsApp (pulado quando `whatsapp` é nulo), produtos participantes e mínimo; calcula o desconto de cada parte. Porcentagem arredonda por parte; valor fixo vai pelo peso de cada parte, a última fica com o arredondamento. Devolve `problem` em vez de erro.
- `quote_coupon(code, parts)` (anon): prévia do checkout. Preços por `evaluate_order_lines`; linhas com problema não contam; não confere "uma vez por cliente" (não revela quem usou).
- `apply_coupon(code, order_ids)`: trava a linha do cupom (`for update`), monta as partes a partir de `order_items` e grava cupom e desconto nos pedidos. Erro `CK020` com o problema no detalhe.
- `create_checkout`: lê `p_customer.coupon_code` e chama `apply_coupon` depois das partes; erro com hint `coupon` desfaz tudo (estoque inclusive). `create_order` (site antigo) segue sem cupom.
- `get_order_public` devolve `discount_cents` e `coupon_code`. `report_summary`: faturamento = produtos − desconto; `totals.discount` com quantidade e valor.

## Site

- `lib/coupons.ts`: lugares, normalização do código, textos dos problemas, valor formatado e status do painel.
- `quoteCoupon` (server action) chama `quote_coupon` com as partes do checkout e a saída de cada uma; `placeCheckout` manda `coupon_code` e trata `CK020` (o checkout tira o cupom e pede para conferir o total).
- `useCoupon`: confere de novo a cada mudança das partes. O checkout mostra a linha do cupom em cada parte, o total com desconto e o campo hidden `coupon_code` só com cupom válido. Parte abaixo de R$ 1,00 vai para o WhatsApp (o banco não abre pagamento abaixo disso).
- Página do pedido, mensagem do WhatsApp (`{subtotal}` ganha a linha do cupom; `{taxa_entrega}` mostra o total também na retirada com cupom).

## Painel

- `/admin/cupons` e `/admin/cupons/[id]` (`useAdminForm`, `<form key={round}>`). Excluir só cupom nunca usado (FK).
- Pedido e comanda mostram cupom e desconto. Relatório mostra o desconto no card de faturamento; CSV ganha "Cupom" e "Desconto" no fim.
