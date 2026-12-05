import { requireAdmin } from "@/server/auth/supabase";
import { loadInitial } from "@/server/admin/initial";
import OrdersConsole from "@/components/admin/OrdersConsole";
import type { AdminOrder } from "../../../../../../supabase/functions/_shared/contracts";

export default async function OrdersPage() {
  const [, orders] = await Promise.all([
    requireAdmin("orders"),
    loadInitial<AdminOrder[]>("/admin/orders?page=1"),
  ]);
  return <OrdersConsole initialOrders={orders} />;
}
