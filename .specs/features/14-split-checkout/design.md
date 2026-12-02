# 14 · Checkout dividido — Design

## Banco (migration `…_split_checkout.sql`, aplicada **antes** do deploy)

O site no ar continua chamando `create_order`, que não muda de comportamento. O site novo chama só `create_checkout`.

### Estrutura

- `orders.checkout_id uuid`: partes do mesmo checkout (nulo em pedido sozinho).
- `orders.payment_lead_id uuid → orders`: pedidos pagos no mesmo link apontam para o pedido "líder" (o `order_nsu` do link). Nulo quando o pedido paga sozinho.
- `orders.delivery_km numeric(8,2)`: distância usada na taxa da entrega própria.
- `settings`: `own_delivery_store_id` (Afonso Pena), `own_delivery_base_km` (4), `own_delivery_base_cents` (2000), `own_delivery_km_cents` (500), `own_delivery_max_km` (7).

### Funções

- `own_delivery_fee(km)`: tabela da entrega própria. Base até `base_km`; depois `km_cents` por km começado (`ceil(km - base_km)`); acima de `max_km` ou sem km, `null` (a combinar). Interna; o servidor chama com service role para mostrar a taxa.
- `place_order(store, customer, items, checkout_id, split)`: o corpo da etapa 13. Com `split`:
  - recusa pronta entrega junto com encomenda (`CK017` `separar`);
  - encomenda com entrega só sai da loja de `own_delivery_store_id` (`CK018`) e a taxa vem de `own_delivery_fee(km da cotação)`; `delivery_km` gravado; acima do máximo ou sem cotação, taxa a combinar;
  - o limite de 2 pedidos `novo` por WhatsApp conta checkouts, não pedidos.
- `create_order(store, customer, items)`: chama `place_order(…, null, false)`. Mesmo comportamento de antes (site no ar e testes antigos).
- `create_checkout(customer, parts)`: 1 ou 2 partes `{store_id, items, fulfillment, scheduled_for, delivery_quote_id}`. Com 2, uma tem de ser pronta entrega e a outra encomenda (`CK017` `misto`). Cria tudo na mesma transação; se uma parte falha, nada fica. Devolve `{orders: [{code, token, kind}]}`. Os erros dizem a parte em `hint` (`part:0`).
- `online_payment_eligible`: encomenda passa a poder pagar online (D8).
- `begin_online_payment(code, token)`: junta no mesmo link as partes do checkout **da mesma loja** que podem pagar agora. O líder é a parte de menor código. Valor = soma dos `total_cents`. Devolve o código e o token do líder (retorno da InfinitePay) e os itens das partes.
- `attach_payment_link`: grava o link no líder e nas partes que apontam para ele.
- `settle_online_payment(líder…)`: confere o valor com a soma; marca todas as partes pagas (`paid_amount_cents` de cada uma = o próprio valor; o líder fica com a diferença de juros). Parte cancelada ou expirada sem estoque leva o grupo todo para "conferir". Pedido já pago (inclusive por grupo) que recebe outro pagamento vai para "conferir".
- `get_order_public`: chave `linked` com as outras partes (código, token, situação, pagamento, loja, se paga junto).

## Servidor

- `lib/delivery/quote.ts`: a cotação devolve também `km`.
- `actions.ts`:
  - `quoteDelivery(storeId, address, kind)`: `kind = "propria"` usa a loja da entrega própria e devolve `{feeCents, km}` pela tabela (RPC `own_delivery_fee`), ou a combinar.
  - `placeCheckout(customer, parts)`: confere as taxas vistas, cota cada parte e chama `create_checkout`.
- `lib/cep.ts`: ViaCEP (`https://viacep.com.br/ws/{cep}/json/`), só Campo Grande - MS, timeout de 3 s. Server action `lookupCep`.
- `lib/payments/server.ts`: `startCheckout` usa o código e o token do líder no `redirectUrl`; o item de entrega do link vira "Entrega".

## Site

- `lib/cart/cart.ts`: `linePart` (`delivery` | `vitrine` | `encomenda`), `splitCart`, `mixesChannels` só entre Delivery e Vitrine. `madeStoreSlug` guarda a loja da encomenda.
- Carrinho: um bloco por parte, cada um com a sua loja e o seu subtotal.
- Checkout: dados do cliente, endereço (com CEP) quando alguma parte é entregue, um bloco por parte, total geral. Pagar online abre o link da primeira parte pagável; a página do pedido mostra "Falta pagar" da outra.
- Página do pedido: bloco "Junto com C67-…" com situação e **Pagar agora** quando a outra parte ainda pode ser paga.

## Painel

- Detalhe e lista: "Junto com C67-…" (link). Entrega própria: "Entrega da loja (carro) · X km". Pagamento de grupo: "Pago junto com C67-…".
- Configurações (admin): loja da entrega própria e a tabela.
