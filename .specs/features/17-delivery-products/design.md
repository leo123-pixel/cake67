# 17 · Tipo "Delivery" no produto — Design

## Banco (`20261208230000_delivery_products.sql`, só acrescenta)

- `products.delivery_only boolean not null default false`, com `check (not delivery_only or type = 'vitrine')`: o produto Delivery é um unitário com estoque, então nenhuma função de estoque, reserva ou preço muda.
- Backfill: os produtos `vitrine` em categorias de tipo `delivery` ficam com `delivery_only = true` (3 em 2026-12-08: Copo Palha, Coxinha de costela, Tiramissú).
- `order_channel` passa a ler o produto: `delivery` quando `delivery_only` (ou, até as categorias antigas serem esvaziadas, categoria de tipo `delivery`); `retirada` quando há `vitrine` ou `vitrine_kg`; `livre` só com encomenda. `create_order`, `create_checkout` e `quote_order` já usam essa função, então não mudam.
- O enum `category_kind` mantém `delivery` (Postgres não remove valor de enum); fica só para as categorias antigas.
- Sem tabela nova, sem GRANT novo (a coluna herda os privilégios da tabela; anon lê o catálogo como antes).

Ordem: migration antes do deploy. O site no ar continua igual com ela (as categorias de delivery seguem valendo).

## Aplicação

- Formulário: "Delivery" é um tipo só do formulário (`FormProductType`); salva `type = 'vitrine'` e `delivery_only = true` (`toProductRow`, `storedProductType`, `formProductType`). Dica abaixo do Tipo diz onde o produto aparece. Categorias agrupadas por tipo (Vitrine, Encomenda, Delivery antiga).
- `productCategoryProblem`: Delivery vai em qualquer categoria; categoria antiga de delivery só aceita produto Delivery; bolo inteiro continua só em categoria de vitrine.
- Categorias: o tipo "Delivery" some da criação (`createCategory` recusa) e só aparece ao editar uma categoria antiga desse tipo.
- Site: `loadVitrineCategories` filtra `products.delivery_only` (vitrine = false e só categorias de vitrine; delivery = true em qualquer categoria). A página do produto usa `delivery_only` para o botão do carrinho.
- Lista de produtos do painel mostra "Delivery" no lugar de "Vitrine".
- Duplicar produto copia `delivery_only`.
