import { AdminShell, type NavItem } from "@/components/admin/admin-shell";
import { OrdersLive } from "@/components/admin/orders-live";
import { requireStaff } from "@/lib/auth";

const ADMIN_ITEMS: NavItem[] = [
  { href: "/admin", label: "Início" },
  { href: "/admin/pedidos", label: "Pedidos" },
  { href: "/admin/relatorio", label: "Relatório" },
  { href: "/admin/estoque", label: "Estoque" },
  { href: "/admin/produtos", label: "Produtos" },
  { href: "/admin/categorias", label: "Categorias" },
  { href: "/admin/adicionais", label: "Adicionais" },
  { href: "/admin/lojas", label: "Lojas" },
  { href: "/admin/destaques", label: "Destaques" },
  { href: "/admin/cupons", label: "Cupons" },
  { href: "/admin/usuarios", label: "Usuários" },
  { href: "/admin/configuracoes", label: "Configurações" },
];

const ATTENDANT_ITEMS: NavItem[] = [
  { href: "/admin", label: "Início" },
  { href: "/admin/pedidos", label: "Pedidos" },
  { href: "/admin/estoque", label: "Estoque" },
];

// Attendant with "Pode cadastrar produtos" (stage 16).
const PRODUCT_MANAGER_ITEMS: NavItem[] = [...ATTENDANT_ITEMS, { href: "/admin/produtos", label: "Produtos" }];

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { supabase, staff } = await requireStaff();

  let subtitle = "Administrador";
  if (staff.role === "atendente") {
    const { data } = await supabase.from("stores").select("name").eq("id", staff.storeId ?? "").maybeSingle();
    subtitle = `Atendente · ${data?.name ?? "loja"}`;
  }

  return (
    <AdminShell
      items={staff.role === "admin" ? ADMIN_ITEMS : staff.canManageProducts ? PRODUCT_MANAGER_ITEMS : ATTENDANT_ITEMS}
      userName={staff.name}
      subtitle={subtitle}
    >
      {children}
      <OrdersLive />
    </AdminShell>
  );
}
