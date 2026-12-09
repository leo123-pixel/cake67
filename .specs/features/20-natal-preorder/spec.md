# 20 · Encomenda de Natal — Spec

**Decisão**: AD-036 (pedido do Leonardo, 2026-12-09)
**Status**: Em andamento

## Problema

Desde a etapa 18 (AD-033) os produtos de Natal são só pronta entrega: cada loja vende o que tem em estoque e, quando acaba, aparece "Esgotado". O cliente não consegue garantir o chocotone para uma data (a ceia, um presente), e a loja perde a venda.

## Escolhas do Leonardo (2026-12-09)

- **Modelo:** pronta entrega **e** encomenda. Enquanto houver estoque, o cliente compra para hoje; a qualquer momento pode encomendar para uma data, sem depender do estoque.
- **Lojas:** Jeribá, Estiva e Afonso Pena recebem encomenda de Natal.
- **Saída:** retirada na loja ou entrega pela Juma (como a pronta entrega de Natal), não pelo carro próprio das encomendas de bolo.
- **Prazo:** antecedência mínima de **24 h**. Sem data final: depois do Natal, o produto é desativado no painel.

## O que muda

- **Painel, produto de Natal:** caixinha **"Aceita encomenda"** e o campo de antecedência (horas). Os 4 chocotones começam com encomenda ligada e 24 h.
- **Site, `/natal`:** cada chocotone com encomenda tem o botão **"Encomendar para outra data"**, mesmo esgotado. O item entra no carrinho como encomenda de Natal.
- **Carrinho:** a encomenda de Natal é a parte "Encomenda de Natal", com a loja escolhida entre as que vendem o produto (a Jeribá entra, mesmo sem fazer outras encomendas). Ela não se mistura com encomenda de bolo, cento ou kit no mesmo carrinho (pergunta antes de trocar). Com pronta entrega (de Natal, vitrine ou Delivery) vira dois pedidos ligados, como hoje.
- **Checkout:** a encomenda de Natal escolhe "Receber em casa" (taxa da Juma a partir da loja) ou "Retirar na loja", e o dia e horário dentro do expediente da loja, com a antecedência do produto.
- **Estoque:** a encomenda não reserva nem devolve estoque. A loja produz para a data.

## Regras que não mudam

- Preço vem do banco; a taxa de entrega vem de cotação guardada no servidor.
- Pronta entrega de Natal continua só com estoque e não se mistura com vitrine ou Delivery (`CK017`).
- Loja sem encomenda (`accepts_made_to_order`, AD-024) continua recusando bolo, cento e kit (`CK019`); só a encomenda de Natal passa.
- Encomenda de bolo continua com entrega pelo carro da loja configurada (AD-023).

## Aceite

1. Com o chocotone esgotado na loja, o cliente encomenda para daqui a 2 dias, com entrega ou retirada; o estoque não muda.
2. Encomenda de Natal com data antes de 24 h ou fora do expediente da loja é recusada (`CK013`).
3. A Jeribá aceita a encomenda de Natal e continua recusando encomenda de bolo (`CK019`).
4. Encomenda de Natal com entrega cobra a taxa da Juma da loja escolhida.
5. Cancelar ou expirar uma encomenda de Natal não mexe no estoque; cancelar um pedido de pronta entrega devolve o estoque como antes.
6. Produto sem "Aceita encomenda" não pode ser encomendado (o banco recusa a linha).

## Pendências

- A Jeribá está sem horário de funcionamento no painel: sem horário, o site não oferece dia para a encomenda nela. O Leonardo preenche em Lojas.
- Marcar Estiva e Afonso Pena nos chocotones (lojas do produto) para eles aparecerem nessas lojas.
