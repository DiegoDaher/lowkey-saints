import { requireAdmin } from "@/server/auth/supabase";
import { loadInitial } from "@/server/admin/initial";
import RestockWorkspace from "@/components/admin/RestockWorkspace";
import {
  emptyRestockFilters,
  restockQuery,
} from "@/modules/restock/domain/restock-admin";
export default async function RestockPage() {
  const [, listing] = await Promise.all([
    requireAdmin("restock"),
    loadInitial<unknown>(restockQuery(emptyRestockFilters)),
  ]);
  return <RestockWorkspace initialListing={listing} />;
}
