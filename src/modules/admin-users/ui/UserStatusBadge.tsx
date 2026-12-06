import AdminBadge from "@/components/admin/AdminBadge";
import { describeUserStatus, type AdminUser } from "../domain/user-status";

export default function UserStatusBadge({
  user,
}: {
  user: Pick<AdminUser, "status" | "invitationExpired">;
}) {
  const { label, tone, icon } = describeUserStatus(user);
  return (
    <AdminBadge tone={tone} icon={icon}>
      {label}
    </AdminBadge>
  );
}
