# 20 · Encomenda de Natal — Design

## Banco (migration `natal_preorder`, aplicada antes do deploy)

- `products.preorder boolean not null default false`, com `check (not preorder or seasonal)`. Os produtos `seasonal` ganham `preorder = true` e `lead_time_hours = 24`.
- `order_items.preorder boolean not null default false`: linha encomendada (não reservou estoque).
- `orders.seasonal_preorder boolean not null default false`: a parte de encomenda é só encomenda de Natal.
- `evaluate_order_lines`: a linha pode trazer `preorder: true`. Vale só para produto `seasonal` com `preorder`; senão, `invalido` ("Este produto não aceita encomenda"). A linha encomendada tem quantidade de 1 a 10, não entra na conta de estoque, leva a antecedência do produto e devolve `preorder: true`.
- `quote_order`: a encomenda de Natal conta como encomenda (`has_made_to_order`, `earliest_schedule`).
- `place_order`: a linha encomendada conta como encomenda (data obrigatória, antecedência, expediente); não se mistura com linha de pronta entrega (`CK017 separar`) nem com bolo, cento ou kit (`CK017 misto`); com entrega, a taxa vem da cotação da Juma da própria loja (como o Delivery), não do carro próprio; não reserva estoque; grava `order_items.preorder` e `orders.seasonal_preorder`.
- `check_store_made_to_order`: a loja sem encomenda aceita o pedido com `seasonal_preorder`.
- `expire_orders`, `cancel_order` e `reserve_order_again`: ignoram as linhas `preorder` ao devolver ou reservar estoque.
- O site no ar antes do deploy nunca manda `preorder`, então nada muda até o deploy. `create_order` (site antigo) chama a mesma `place_order`.

## Site

- `CartOptions.preorder`: a linha encomendada guarda `{ preorder: true }` nas opções, então tem chave própria e vai para o banco em `toOrderItems`.
- `linePart`: `natal` com `preorder` é a parte `encomenda_natal`. `splitCart` devolve `made` e `madeKind` (`encomenda` ou `encomenda_natal`). `mixesMade` pergunta antes de trocar encomenda de bolo por encomenda de Natal e vice-versa.
- `withLineStore`: a encomenda de Natal guarda `madeStoreSlug`.
- Carrinho: a parte "Encomenda de Natal" lista todas as lojas (o banco recusa a loja que não vende o produto).
- Checkout: com `madeKind = encomenda_natal`, rádio "Receber em casa"/"Retirar na loja", taxa no modo `juma` da loja da encomenda, sem trocar a loja.
- `placeCheckout`: modo da taxa da encomenda pelo conteúdo (`juma` quando todas as linhas são `preorder`), sem confiar no navegador para o preço.
- `/natal`: botão "Encomendar para outra data" em cada card com `preorder`; texto do quadro "Pronta entrega" fala da encomenda.
- `MenuProduct.preorder` e `leadTimeHours` lidos em `lib/catalog.ts` só para o cardápio de Natal.

## Painel

- Formulário: no tipo Natal, caixinha "Aceita encomenda" e o campo "Antecedência (horas)".
- Pedido: a linha encomendada mostra "Encomenda" (já aparece como encomenda pela data marcada).
