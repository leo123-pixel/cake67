# 18 · Natal 2026: chocotones da Loja 3 — Spec

**Decisão**: AD-033 (pedido do Leonardo, 2026-12-09)
**Status**: Código pronto; falta migration, PR e deploy

## Problema

O catálogo de Natal 2026 (PDF passado pelo Leonardo em 2026-12-09) precisa de uma área própria no site. Por enquanto entram só os chocotones (página "Chocotones" do catálogo), vendidos e enviados pela **Loja 3 (Jeribá)**; depois outras lojas.

Hoje um produto unitário do site sai **ou** por retirada (vitrine) **ou** por entrega (Delivery, AD-032). O chocotone precisa dos dois.

## Escolhas do Leonardo (2026-12-09)

- **Recebimento:** o cliente escolhe entrega (Juma, a partir da loja) ou retirada na loja.
- **Venda:** pronta entrega com estoque lançado no painel, como a vitrine (a Jeribá não aceita encomenda, AD-024).
- **Produtos:** só os 4 chocotones: Nutella (R$ 147,90), Kinder Bueno (R$ 147,90), Brigadeiro (R$ 139,90) e Chocotone Banhado (R$ 79,90). O Mini Chocotone dos brindes corporativos fica de fora.
- **Lugar:** página `/natal` com link "Natal" no menu e um destaque na home.

## O que muda

- **Tipo do produto** ganha a opção **Natal**: produto unitário com estoque por loja que aparece **só** na página `/natal` (nunca na vitrine nem no Delivery) e sai por entrega ou retirada, à escolha do cliente.
- **Página `/natal`**: visual do catálogo (vermelho, rosa claro, dourado, laço), os chocotones com foto, descrição, peso médio e preço, botão para pedir e "Esgotado" quando acaba o estoque. Com uma loja só vendendo, ela fica fixa; com mais de uma, o cliente escolhe.
- **Home**: faixa de Natal logo depois do topo, com foto e link para `/natal`, só enquanto houver produto de Natal ativo.
- **Menu**: link "Natal" antes de "Bolos", também só enquanto houver produto de Natal ativo.
- **Carrinho**: os itens de Natal formam um pedido próprio, como o Delivery: não se misturam com vitrine nem Delivery (o site pergunta antes de trocar) e podem ir junto com uma encomenda.
- **Checkout**: o pedido de Natal mostra "Receber em casa" ou "Retirar na loja"; com entrega, a taxa da Juma é calculada como no Delivery.

## Regras que não mudam

- Preço vem do banco; estoque só por função, por loja (`stock`).
- Pagamento online como a vitrine e o Delivery (AD-021).
- A atendente com "Pode cadastrar produtos da loja" (AD-031) também escolhe o tipo Natal para a loja dela.

## Aceite

1. No painel, Tipo mostra "Natal". Um produto Natal da Jeribá com estoque aparece em `/natal` e não aparece na vitrine nem no Delivery.
2. O pedido só de chocotones sai por entrega (com taxa da Juma) ou por retirada; o banco aceita os dois.
3. Chocotone com item da vitrine ou do Delivery no mesmo pedido é recusado (`CK017`, como antes).
4. Sem produto Natal ativo, o link do menu e a faixa da home somem e `/natal` mostra que os produtos de Natal ainda não estão disponíveis.
