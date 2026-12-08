# 16 · Atendente que cadastra produtos da própria loja — Spec

**Status**: Approved (Leonardo, 2026-12-08, no Claude Code)
**Decisão**: AD-031

## Problema

A atendente da Loja 3 (Jeribá) precisa cadastrar os produtos da loja (vitrine e cardápio de delivery). Hoje só o admin cadastra produtos (SPEC §8), e a regra está no banco (RLS `is_admin()`).

## Decisões do Leonardo (2026-12-08)

| # | Pergunta | Escolha |
|---|---|---|
| D1 | Quem recebe | **Por pessoa**: opção "Pode cadastrar produtos" em Usuários, só para atendente. Admin já tem tudo. |
| D2 | Alcance | **Só produtos da loja dela**: cria produtos vendidos só na sua loja e edita apenas produtos cujo `store_ids` é exatamente `{sua loja}`. Produtos de outras lojas ou de todas (`store_ids` vazio) continuam só com o admin, porque o preço é um por produto. |
| D3 | Categorias | **Só escolhe** entre as que existem. Criar, renomear e ordenar continua com o admin. |
| D4 | Excluir | **Só desativa**. Excluir continua com o admin (`delete_product` já exige admin). |

## Requisitos

- R1. `staff.can_manage_products` (padrão desligado). Só vale para atendente ativo; admin ignora o campo. Tirar a opção, desativar a pessoa ou trocar de loja muda o acesso na hora (lido do banco a cada pedido).
- R2. Atendente com a opção vê "Produtos" no menu e no início do painel. A lista mostra só os produtos que ela pode editar.
- R3. No formulário, a loja é fixa (sem as caixas de Lojas; texto "Vendido só na <loja>"). O servidor grava `store_ids = {loja dela}`, venha o que vier do navegador.
- R4. Tipos: Unitário e Bolo inteiro (vitrine) sempre; os de encomenda (bolo por kg, cento, kit) só se a loja aceita encomenda (`stores.accepts_made_to_order`, AD-024). A Jeribá não aceita.
- R5. Pode: criar, editar (inclusive preço e "Preço a definir"), fotos (enviar, ordenar, texto alternativo, remover), duplicar, ativar e desativar. Não pode: excluir, mudar a loja do produto, mexer em produto de outra loja ou de todas, categorias, adicionais.
- R6. Tudo garantido no banco (RLS e Storage), não só na tela. Abrir pela URL um produto de fora mostra "sem permissão".
- R7. Atendente sem a opção continua como hoje.

## Fora

- Preço por loja (o produto continua com um preço só).
- Histórico de quem mudou o produto.
