import { requireAdmin } from "@/server/auth/supabase";
import { loadInitial } from "@/server/admin/initial";
import FinanceWorkspace from "@/components/admin/FinanceWorkspace";
import {
  defaultListFilters,
  listQuery,
  type Category,
} from "@/components/admin/initial-data";
import type { FinancialDashboard } from "../../../../../../supabase/functions/_shared/financial-contracts";
export default async function FinancePage() {
  const [, dashboard, categories] = await Promise.all([
    requireAdmin("finances"),
    loadInitial<FinancialDashboard>(
      "/admin/finances/dashboard?" + listQuery(defaultListFilters)
    ),
    loadInitial<Category[]>("/categories"),
  ]);
  return (
    <FinanceWorkspace
      initialDashboard={dashboard}
      initialCategories={categories}
    />
  );
}
