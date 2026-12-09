# 19 · Produto na vitrine e no Delivery — Design

## Banco (`20261209162547_vitrine_and_delivery.sql`, só acrescenta)

- `products.in_vitrine boolean default true` e `products.in_delivery boolean default false`. Preenchidos a partir de `delivery_only` (só Delivery = `false/true`; o resto `true/false`).
- `delivery_only` continua, calculado por gatilho (`sync_product_channels`): `in_delivery and not in_vitrine`. Uma escrita que muda só `delivery_only` (o painel antes do deploy) acerta as duas colunas, como a etapa 17 entendia. Assim o site no ar segue igual entre a migration e o deploy.
- Checagens: `in_delivery_is_unit` (Delivery só em unitário, nunca Natal) e `unit_has_a_place` (unitário que não é Natal precisa de Vitrine ou Delivery).
- `order_channel`: cada item de pronta entrega é `v` (só vitrine, bolo por peso), `d` (só Delivery ou categoria antiga de Delivery) ou `b` (os dois). `d` com `v` ou com encomenda = `misto`; `d` = `delivery`; `v` = `retirada`; só `b` = **`ambos`** (novo). `place_order` não muda: `ambos` não cai em nenhuma recusa de canal, então aceita retirada e entrega, como `sazonal`.
- Sem GRANT novo: as colunas herdam o `select` do anon na tabela.

## Site

- Cardápios (`lib/catalog.ts`): vitrine filtra `in_vitrine`, Delivery filtra `in_delivery` (os dois sem Natal).
- Carrinho: nada muda. A linha adicionada pelo Delivery já leva `channel: "delivery"`; pela vitrine, nenhum. O pedido de retirada ou entrega sai disso e o banco confere.
- Página do produto: `delivery` = só Delivery; `alsoDelivery` = os dois (link para `/#delivery`; o botão adiciona para retirada).

## Painel

- `productSchema`: tipo `vitrine` com `in_vitrine`/`in_delivery` (caixinhas); sai o tipo de formulário `delivery`. `toProductRow` grava as duas colunas e nunca `delivery_only`.
- `productCategoryProblem` recebe o produto validado (precisa das caixinhas para a categoria antiga de Delivery).
- `productKindLabel` para a lista; duplicar copia as duas colunas.

## Testes

- Unitários: `delivery-products.test.ts` reescrito; ajustes em `delivery-menu`, `natal`, `validators`.
- Integração: `vitrine-and-delivery.test.ts` (gatilho, pedidos por retirada e entrega com um estoque, misturas, canal do `quote_order`, cardápios, checagens).
- Migration validada num Postgres 16 local com todas as migrations e o seed (2026-12-09): preenchimento, gatilho nos dois sentidos, canais, pedidos e recusas.
