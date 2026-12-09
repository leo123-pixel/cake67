# 19 · Produto na vitrine e no Delivery — Spec

**Decisão**: AD-035 (pedido do Leonardo, 2026-12-09)
**Status**: Código pronto; falta ensaio da migration no projeto, migration, PR e deploy

## Problema

Desde a etapa 17 (AD-032) um produto unitário é **ou** da vitrine (retirada) **ou** do Delivery (entrega). Para vender o mesmo item nos dois lugares era preciso duplicar o produto, com dois estoques e dois cadastros.

## Escolhas do Leonardo (2026-12-09)

- **Estoque:** um só por loja. Uma venda na vitrine ou no Delivery tira das mesmas unidades.
- **Cadastro:** os tipos "Unitário (vitrine)" e "Delivery" viram um só, **Unitário**, com duas caixinhas: **Vitrine** e **Delivery** (pelo menos uma marcada).
- **Produtos que já existem:** ficam como estão. Os da vitrine continuam só na vitrine; os 3 de Delivery continuam só no Delivery. Ele marca "Delivery" um por um no painel.

## O que muda

- **Painel, produto:** Tipo "Unitário (vitrine e/ou delivery)" com "Onde aparece": Vitrine (retirada na loja) e Delivery (entrega, na aba da categoria). Produto novo começa só com Vitrine.
- **Painel, lista de produtos:** mostra "Vitrine", "Delivery" ou "Vitrine e Delivery".
- **Site:** o produto marcado nos dois aparece no cardápio da vitrine e no do Delivery. Adicionado pela vitrine, vai no pedido de retirada; pelo Delivery, no pedido de entrega (o carrinho já guarda de onde veio).
- **Página do produto:** o botão adiciona para retirada e há um link para o Delivery.

## Regras que não mudam

- Vitrine é só retirada e Delivery é só entrega; um pedido não mistura os dois (`CK017`).
- Preço vem do banco; estoque só por função, por loja.
- Natal (AD-033) e bolo inteiro por peso não vão para o Delivery.
- Categoria antiga de tipo Delivery só aceita produto que esteja **só** no Delivery.

## Aceite

1. No painel, um produto Unitário com Vitrine e Delivery marcados aparece na vitrine e no Delivery da loja.
2. O pedido só com ele sai por retirada ou por entrega, e o estoque da loja baixa nos dois casos.
3. Com item só da vitrine, ele vai por retirada; com item só do Delivery, por entrega. Ao contrário, o banco recusa (`CK017`).
4. Unitário sem nenhuma caixinha marcada não salva ("Marque Vitrine, Delivery ou os dois").
5. Os produtos que já existiam continuam onde estavam.
