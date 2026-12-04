import { requireAdmin } from "@/server/auth/supabase";
import { loadInitial } from "@/server/admin/initial";
import CatalogWorkspace, {
  type Listing,
} from "@/components/admin/CatalogWorkspace";
import {
  defaultListFilters,
  listQuery,
  type Category,
} from "@/components/admin/initial-data";

export default async function InventoryPage() {
  const [profile, listing, categories] = await Promise.all([
    requireAdmin("stock:write"),
    loadInitial<Listing>("/admin/products?" + listQuery(defaultListFilters)),
    loadInitial<Category[]>("/categories"),
  ]);
  return (
    <CatalogWorkspace
      mode="inventario"
      isAdmin={profile.role === "ADMIN"}
      initialListing={listing}
      initialCategories={categories}
    />
  );
}
