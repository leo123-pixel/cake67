# 17 · Tipo "Delivery" no produto — Spec

**Decisão**: AD-032 (pedido do Leonardo, 2026-12-08)
**Status**: Migration aplicada (2026-12-08)

## Problema

Desde a etapa 13 (AD-022) o produto entra no cardápio do Delivery porque a **categoria** é do tipo `delivery`. O Leonardo precisou criar uma categoria chamada "Delivery" para a Coxinha de costela aparecer, o que não faz sentido, e o Tipo do produto mostrava "Unitário (vitrine ou delivery)", juntando duas coisas diferentes.

## O que muda

- **Tipo do produto** ganha a opção **Delivery**, separada de **Unitário (vitrine)**.
- Produto **Delivery** entra em **qualquer categoria** (Docinhos, Salgados, Potes...) e aparece **só** no cardápio do Delivery, na aba dessa categoria. Nunca aparece na vitrine.
- Produto **Unitário (vitrine)** aparece só na vitrine, só para retirada (como antes).
- Categoria não tem mais o tipo "Delivery" para criar. As categorias antigas desse tipo continuam funcionando até os produtos serem movidos; depois o admin exclui.

## Regras que não mudam

- Delivery continua com estoque por loja, pedido separado, sempre com entrega e taxa da Juma (AD-020, AD-022, AD-023).
- Preço continua vindo do banco; estoque só por função.
- A atendente com "Pode cadastrar produtos" (AD-031) também escolhe o tipo Delivery para a loja dela.

## Aceite

1. No painel, Tipo mostra "Unitário (vitrine)" e "Delivery" como opções separadas.
2. Um produto Delivery numa categoria de vitrine (ex. Potes) aparece no Delivery da loja, na aba "Potes", e não na vitrine.
3. O pedido com esse produto só sai por entrega e sozinho (`CK017` como antes).
4. A categoria "Delivery" antiga continua mostrando os produtos até ser esvaziada; o painel não deixa criar outra.
