# 14 · Checkout dividido: pronta entrega e encomenda — Specification

**Status**: Draft (aguardando aprovação do Leonardo) · respostas no Claude Code em 2026-12-02

## Problem Statement

Hoje um pedido tem uma data, uma entrega e um pagamento. Por isso o Delivery (AD-022) não mistura com nada, e vitrine com encomenda vira um pedido só, com a data da encomenda. Na operação são duas coisas diferentes: o **Delivery e a vitrine saem no mesmo dia**, a **encomenda precisa de 48 h** para ser produzida.

A Cake 67 quer que o cliente monte um carrinho só e, no checkout, veja as partes **separadas**, cada uma com a sua loja, data, entrega e pagamento.

Esta etapa muda a AD-022 (D5: delivery separado), a AD-021 (D2: encomenda no WhatsApp) e a AD-020 (entrega da encomenda pela Juma).

## Decisões

- **D1 · Um carrinho, até duas partes.** O carrinho junta **uma parte de pronta entrega** (Delivery **ou** Vitrine) e **uma parte de encomenda**. Delivery e Vitrine continuam sem se misturar (a pergunta de trocar o pedido continua só entre elas).
- **D2 · Checkout em blocos.** Nome, WhatsApp e CPF/CNPJ uma vez só. Depois, um bloco por parte:
  - **Delivery · hoje:** loja, endereço e taxa da Juma (etapa 11).
  - **Vitrine · retirada hoje:** loja e o aviso "retire em até N horas" (AD-009).
  - **Encomenda · a partir de 48 h:** loja, data e hora (antecedência do produto), retirada ou entrega.
- **D3 · Dois pedidos ligados.** Ao finalizar, o sistema cria **um pedido por parte**, cada um com seu código (`C67-…`), data e status. Os dois ficam ligados: a página de cada pedido e o painel mostram o outro. Se um falhar (esgotou, horário inválido), nenhum é criado.
- **D4 · Loja por parte.** O cliente escolhe a loja de cada bloco. Exceção: encomenda **com entrega** sai sempre da **Afonso Pena** (D5).
- **D5 · Entrega da encomenda: carro próprio, pela Afonso Pena.** A taxa segue a tabela da arte "Taxa de Entrega · Bolos e encomendas para eventos":
  - até 4 km: R$ 20,00;
  - depois, + R$ 5,00 **por km começado**, até 7 km (4,3 km = R$ 25,00; 7 km = R$ 35,00);
  - acima de 7 km: **taxa a combinar** no WhatsApp ("consulte a disponibilidade").
  
  A distância vem da estimativa da Juma (já usada no site), da Afonso Pena até o endereço; só os km são usados, o valor da Juma é descartado. Sem estimativa (Juma fora, endereço não encontrado): taxa a combinar. A loja de saída e a tabela ficam em Configurações (admin), não no código.
- **D6 · CEP pelo ViaCEP.** O endereço começa pelo **CEP**: o site busca rua e bairro no ViaCEP e o cliente completa número, complemento e referência. CEP fora de Campo Grande - MS é recusado. Se o ViaCEP não responder, o cliente digita como hoje. Delivery e encomenda usam o **mesmo endereço** (o cliente digita uma vez).
- **D7 · Pagamento: um link por loja.** Cada loja recebe no seu CNPJ (AD-021, D3).
  - Partes na **mesma loja**: **um link** com o total das duas.
  - **Lojas diferentes**: **dois links seguidos**. Depois do primeiro, a página mostra "Falta pagar a parte da loja X" com **Pagar agora**.
  - Parte não paga expira como hoje (a reserva volta ao estoque); a outra continua valendo.
- **D8 · Encomenda passa a pagar online.** Toda encomenda (sozinha ou junto) pode ser paga no site, com **Prefiro combinar no WhatsApp** ao lado, como a vitrine hoje. Continua no WhatsApp: taxa a combinar, loja sem conta na InfinitePay, bolo com preço a definir.
- **D9 · Vitrine + encomenda também separa.** Mesma regra: a vitrine vira um pedido de retirada no dia e a encomenda outro, na data dela.

## Pontos a confirmar

1. **"Encomenda sempre online e por WhatsApp"** entendido como D8: online, com a opção de combinar no WhatsApp. Correto?
2. **Retirada da encomenda** em qualquer loja que o cliente escolher (só a entrega é da Afonso Pena). Correto?
3. **Horário da entrega da encomenda:** o cliente escolhe data e hora dentro do horário da Afonso Pena, como hoje. Precisa de faixas (manhã/tarde) ou de horário diferente da loja?
4. **Contas da InfinitePay:** só a Jeribá tem hoje. Estiva e Afonso Pena vão ter conta? Até lá, a parte delas vai para o WhatsApp (D8).

## Out of Scope

- Chamar o motorista, rota ou rastreio da entrega própria.
- Frete grátis, pedido mínimo ou desconto por levar as duas partes.
- Juntar a entrega do delivery com a da encomenda.
- Mais de uma encomenda com datas diferentes no mesmo carrinho (uma data por parte de encomenda).
- Vitrine e Delivery no mesmo carrinho (continua a pergunta de trocar).

---

## User Stories

### P1: Carrinho com duas partes ⭐ MVP

1. WHEN tenho itens do Delivery e adiciono um bolo de encomenda (ou o contrário) THEN os dois SHALL ficar no carrinho, sem pergunta.
2. WHEN tenho itens da Vitrine e adiciono itens do Delivery (ou o contrário) THEN o site SHALL perguntar se troca, como hoje.
3. WHEN abro o carrinho THEN SHALL ver os itens separados em "Delivery · hoje" (ou "Vitrine · retirada hoje") e "Encomenda".

### P1: Checkout dividido ⭐ MVP

1. WHEN o carrinho tem duas partes THEN o checkout SHALL mostrar um bloco por parte, cada um com loja, data e forma de receber, e o total de cada parte e o total geral.
2. WHEN escolho entrega na encomenda THEN a loja SHALL virar Afonso Pena e a taxa SHALL seguir a tabela (D5), com a distância mostrada ("5,2 km · R$ 30,00").
3. WHEN o endereço passa de 7 km THEN a taxa da encomenda SHALL ser "a combinar no WhatsApp".
4. WHEN digito o CEP THEN rua e bairro SHALL ser preenchidos; CEP fora de Campo Grande SHALL mostrar erro no campo.
5. WHEN finalizo THEN SHALL ser criado um pedido por parte; se um falhar, SHALL ver o erro no bloco dele e nenhum pedido SHALL ser criado.

### P1: Pagamento ⭐ MVP

1. WHEN as duas partes são da mesma loja com conta THEN SHALL pagar uma vez, com o total das duas.
2. WHEN são de lojas diferentes THEN SHALL pagar a primeira e, na volta, ver **Pagar agora** da segunda.
3. WHEN uma parte vai para o WhatsApp (taxa a combinar ou loja sem conta) THEN a outra SHALL poder ser paga online, e a página SHALL dizer o que falta combinar.
4. WHEN o pagamento é confirmado THEN cada pedido SHALL aparecer como pago no painel, com o seu valor.

### P1: Painel ⭐ MVP

1. WHEN abro um pedido que tem outra parte THEN SHALL ver "Junto com C67-…" com o link.
2. WHEN a encomenda tem entrega própria THEN o detalhe e a comanda SHALL mostrar "Entrega da loja (carro) · X km" e a taxa.
3. WHEN abro Configurações THEN o admin SHALL editar a loja que entrega encomendas e a tabela (até quantos km, valor base, valor por km, km máximo).

## Success Criteria

- [ ] Carrinho com Delivery e encomenda gera dois pedidos ligados, com estoque reservado só no delivery.
- [ ] Taxa da encomenda: 3,9 km = R$ 20,00; 4,1 km = R$ 25,00; 7,0 km = R$ 35,00; 7,1 km = a combinar.
- [ ] Mesma loja = um pagamento com a soma; lojas diferentes = dois pagamentos; cada pedido fica pago com o próprio valor.
- [ ] Preço e taxa continuam calculados no banco (regra 1); o navegador não manda km nem valor.
- [ ] `lint`, `typecheck`, `test`, `test:integration` e `build` passando.
