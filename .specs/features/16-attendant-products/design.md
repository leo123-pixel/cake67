# 16 · Atendente que cadastra produtos da própria loja — Design

**Spec**: `spec.md`

## Banco (`supabase/migrations/20261208211918_attendant_products.sql`)

- `staff.can_manage_products boolean not null default false`. A coluna herda os GRANTs da tabela; quem muda é só o admin (policy "admin manages staff").
- Funções `security definer`, `search_path = ''`, só para `authenticated`:
  - `product_manager_store()`: loja do atendente ativo com a opção ligada; `null` para os outros (admin incluso).
  - `can_hold_store_product(p_store_ids uuid[], p_type product_type)`: `p_store_ids = {product_manager_store()}` e, se o tipo for de encomenda, a loja aceita encomenda.
  - `can_edit_store_product(p_product_id uuid)`: o produto existe e `can_hold_store_product(store_ids, type)`.
  - `can_edit_product_file(p_name text)`: caminho `products/<uuid>/…` de um produto que `can_edit_store_product`.
- Policies novas (somam com as do admin, que não mudam):
  - `products`: `select` e `update` com `using (store_ids = array[product_manager_store()])`; `insert` e `update` com `with check (can_hold_store_product(store_ids, type))`. Sem `delete`.
  - `product_images` e `product_addons`: `for all` com `can_edit_store_product(product_id)`.
  - `storage.objects` (bucket `produtos`): `insert`, `update`, `delete` com `can_edit_product_file(name)`; `select` para quem tem `product_manager_store()` (duplicar copia fotos `seed/…`; o bucket já é público).
- `delete_product` não muda (exige admin).

A migration precisa ir para o projeto **antes** do deploy: o painel passa a ler `staff.can_manage_products` em toda página.

## App

- `lib/auth.ts`: `Staff.canManageProducts` (admin sempre `true`); `requireProductManager()` e `getProductManagerContext()`. `productStoreId(staff)`: `null` para admin, loja para o atendente.
- `app/admin/(panel)/produtos/*`: páginas e actions passam de admin para product manager. Para atendente:
  - lista filtrada por `store_ids = {loja}` (`listAdminProducts`, filtro novo);
  - página de edição de produto de fora → `/admin/sem-permissao`;
  - `saveProduct` força `store_ids`, recusa tipo de encomenda em loja sem encomenda (mensagem no campo Tipo) e confere que o `update` mudou uma linha;
  - `setProductActive`, `duplicateProduct`, fotos: conferem que o produto é editável (o banco também recusa);
  - `deleteProduct` continua admin.
- `ProductForm`: prop `fixedStore` (nome e se aceita encomenda): esconde as Lojas e limita os tipos.
- `ProductActions` e botão Excluir só para admin.
- Menu e atalhos do início: "Produtos" para quem tem a opção.
- Usuários: caixa "Pode cadastrar produtos da loja" no convite e na edição, só com perfil Atendente; selo na lista. Validador limpa o campo para admin.
- `lib/database.types.ts`: coluna nova.

## Testes

- Unitários: validador de staff (campo limpo para admin), `allowedProductTypes`.
- Integração (`tests/integration/attendant-products.test.ts`): atendente com a opção cria e edita produto da sua loja, não cria de todas nem de outra loja, não cria encomenda em loja sem encomenda, não edita produto de fora, não exclui, não muda a loja; fotos só no próprio produto; sem a opção, nada.
