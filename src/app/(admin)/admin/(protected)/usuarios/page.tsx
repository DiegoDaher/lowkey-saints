import UsersWorkspace, {
  type UsersListing,
} from "@/components/admin/UsersWorkspace";
import { requireAdmin } from "@/server/auth/supabase";
import { loadInitial } from "@/server/admin/initial";

export default async function UsersPage() {
  const [profile, listing] = await Promise.all([
    requireAdmin("roles"),
    loadInitial<UsersListing>("/admin/users?page=1&status=all"),
  ]);
  return <UsersWorkspace ownId={profile.id} initialListing={listing} />;
}
