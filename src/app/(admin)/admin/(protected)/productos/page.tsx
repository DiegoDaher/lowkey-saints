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

export default async function ProductsPage() {
  // Access check, first page and categories run in parallel; loading.tsx
  // shows until all three settle, then toolbar and table render together.
  const [, listing, categories] = await Promise.all([
    requireAdmin("catalog:write"),
    loadInitial<Listing>("/admin/products?" + listQuery(defaultListFilters)),
    loadInitial<Category[]>("/categories"),
  ]);
  return (
    <CatalogWorkspace
      mode="productos"
      isAdmin
      initialListing={listing}
      initialCategories={categories}
    />
  );
}
