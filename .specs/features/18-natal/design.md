# 18 · Natal 2026 — Design

## Banco (migration `seasonal_products`, só acrescenta)

- `products.seasonal boolean not null default false`, com `check (not seasonal or (type = 'vitrine' and not delivery_only))`.
- `order_channel(lines)` passa a devolver `sazonal` quando todas as linhas são de produtos `seasonal`; produto `seasonal` junto com qualquer outro produto pronto (vitrine ou Delivery) é `misto`. `place_order` não muda: `sazonal` não cai em nenhuma das recusas de canal, então aceita `retirada` e `entrega` (com rua, taxa pela cotação da Juma guardada no servidor, como o Delivery).
- O site no ar antes do deploy não conhece `seasonal`; a coluna nasce desligada, então nada muda até o primeiro produto Natal.

## Site

- `lib/catalog.ts`: os cardápios da vitrine e do Delivery filtram `products.seasonal = false`; `listSeasonalMenu()` lê os produtos `seasonal` ativos com estoque por loja, agrupados por categoria.
- `lib/cart/cart.ts`: linha com `channel: "natal"`; `LinePart` e `ReadyKind` ganham `natal`; `mixesChannels` trata os três tipos de pronto; `readyFulfillment(kind, escolha)`.
- `use-cart.ts`: a pergunta de troca fala do Natal quando é o caso.
- Checkout: parte `natal` com rádio entrega/retirada (padrão entrega); `readyDelivery` vale para `delivery` e para `natal` com entrega. A action do servidor já é genérica (`ready_fulfillment`).
- `/natal` (`app/(site)/natal/page.tsx`) com componentes em `components/site/natal/`; fonte de destaque Pinyon Script (next/font) só nos títulos; fotos dos produtos do Storage (`seed/`), fundo e laço em CSS/SVG.
- Home: `NatalBanner` depois do hero (tira fina, não um segundo banner grande); header recebe `natal` (há produto ativo) do layout.
- Produto `/produto/[slug]` de Natal: botão leva o item como `natal`.

## Painel

- Tipo "Natal" no formulário (salvo como `vitrine` + `seasonal`), dica e rótulo na lista de produtos; duplicar copia `seasonal`.
- Estoque: o produto Natal é `vitrine`, então já aparece em Estoque.

## Dados

- Categoria de vitrine "Chocotones" (`chocotones`) e os 4 produtos Natal só na Jeribá, criados escondidos até as fotos subirem (`supabase/seed-images/` + `npm run seed`, como na etapa do cardápio do Canva).
- Fotos enviadas pelo Leonardo: granulado = Brigadeiro, pedaços de Kinder = Kinder Bueno, Nutella com cacau = Nutella, raspas sem recheio = Chocotone Banhado.
