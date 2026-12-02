# 13 · Cardápio de delivery — Specification

**Status**: Approved (respostas no Claude Code, 2026-12-02) · decisão AD-022

## Problem Statement

A home tem a vitrine de pronta entrega, que hoje pode sair por retirada ou entrega. A Cake 67 quer um **Delivery** com cardápio próprio (produtos e preços diferentes da vitrine), no header do site, e a vitrine passa a ser **só retirada na loja**.

Esta etapa **muda a decisão "Entrega" da seção 1 do SPEC** (pedido no Claude Code em 2026-12-02).

## Decisões

- **D1 · Botão no header.** Os links ficam como estão e ganham **Delivery** depois de Vitrine (Bolos, Encomendas, Vitrine, Delivery, Lojas, Cakelovers). Leva à seção `#delivery` da home.
- **D2 · Cardápio próprio no site.** Categoria de tipo novo `delivery` (painel: Categorias → Tipo "Delivery"). Os produtos são do tipo unitário (`vitrine`), com preço próprio, cadastrados à parte dos da vitrine.
- **D3 · Estoque por loja.** Igual à vitrine: quantidade por loja no Estoque, reserva no pedido, volta ao cancelar ou expirar, `stock_movements` em tudo.
- **D4 · O cliente escolhe a loja.** A seção Delivery tem o mesmo seletor de loja da vitrine; cada loja mostra o seu cardápio de delivery.
- **D5 · Pedido de delivery é separado.** Só itens do delivery, sempre com entrega (endereço em campos e taxa da Juma, etapa 11). Não mistura com vitrine nem encomenda: ao misturar, o site pergunta se troca o pedido.
- **D6 · Vitrine só retirada.** Pedido com item de vitrine (`vitrine` ou `vitrine_kg` em categoria de vitrine) sai só por retirada. Encomenda continua com retirada ou entrega.
- **D7 · Pagamento online.** Como a vitrine hoje (AD-021): delivery com taxa calculada paga no site pela InfinitePay; taxa a combinar ou loja sem conta vai para o WhatsApp.
- **D8 · Banco decide.** `create_order` confere D5 e D6 pelos itens (erro `CK017`), e `quote_order` devolve `channel` para o checkout mostrar só a opção válida.

## Out of Scope

- Raio de entrega, pedido mínimo ou frete grátis para o delivery.
- Horário de delivery diferente do horário da loja.
- Página `/delivery` própria e o Delivery no assistente da home.
- Mesmo produto na vitrine e no delivery: são cadastros separados.

---

## User Stories

### P1: Pedir pelo Delivery ⭐ MVP

1. WHEN clico em Delivery no header THEN a home SHALL rolar até a seção Delivery.
2. WHEN escolho a loja THEN SHALL ver as categorias e produtos de delivery dela, com preço e "Esgotado" pelo estoque.
3. WHEN adiciono um item com o pedido vazio ou só com itens de delivery THEN ele SHALL entrar no pedido.
4. WHEN adiciono um item de delivery com itens da vitrine ou de encomenda no pedido (ou o contrário) THEN o site SHALL perguntar se troca o pedido; se eu não aceitar, nada muda.
5. WHEN vou ao checkout com itens de delivery THEN SHALL ver só "Entrega" com os campos de endereço e a taxa, sem a opção de retirada.

### P1: Vitrine só retirada ⭐ MVP

1. WHEN vou ao checkout com item da vitrine THEN SHALL ver só "Retirada na loja".
2. WHEN o pedido tem só encomenda THEN SHALL escolher retirada ou entrega, como hoje.
3. WHEN alguém envia pedido de vitrine com entrega (ou delivery com retirada, ou os dois juntos) direto pela API THEN `create_order` SHALL recusar com `CK017`.

### P1: Painel ⭐ MVP

1. WHEN crio uma categoria THEN SHALL poder escolher o tipo "Delivery (só entrega)".
2. WHEN salvo um produto numa categoria de delivery THEN ele SHALL ser do tipo unitário; outro tipo SHALL ser recusado com aviso no campo Categoria.
3. WHEN abro o Estoque THEN os produtos de delivery SHALL aparecer pela categoria, com quantidade por loja.

## Success Criteria

- [ ] Pedido de delivery sai com entrega, taxa da Juma e estoque reservado.
- [ ] Nenhum pedido de vitrine sai com entrega depois do deploy.
