import {
  Ban,
  CircleCheck,
  Clock,
  MailQuestion,
  type LucideIcon,
} from "lucide-react";
import type {
  AdminRole,
  AdminUserStatus,
} from "../../../../supabase/functions/_shared/admin-access";
import type { adminUserFilters } from "../../../../supabase/functions/_shared/contracts";
import type { AdminBadgeTone } from "@/components/admin/AdminBadge";

/** Pure helpers for the Users workspace (ADM-06). */
export type AdminUser = {
  id: string;
  email: string;
  role: AdminRole;
  status: AdminUserStatus;
  invitedAt: string | null;
  confirmedAt: string | null;
  invitationExpired: boolean;
};
export type UserFilter = (typeof adminUserFilters)[number];
export type UserCounts = Record<UserFilter, number>;
export type UsersListing = {
  users: AdminUser[];
  page: number;
  hasMore: boolean;
  counts: UserCounts;
};
export const emptyCounts: UserCounts = {
  all: 0,
  pending: 0,
  active: 0,
  disabled: 0,
};

export const userStatusFilters: { value: UserFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "pending", label: "Pendientes" },
  { value: "active", label: "Activos" },
  { value: "disabled", label: "Desactivados" },
];

export const emptyFilterTitle: Record<UserFilter, string> = {
  all: "No hay usuarios en esta página.",
  pending: "No hay invitaciones pendientes.",
  active: "No hay usuarios activos en esta página.",
  disabled: "No hay usuarios desactivados.",
};

export type StatusDescription = {
  label: string;
  tone: AdminBadgeTone;
  icon: LucideIcon;
  /** One line telling the admin what the state means and what to do. */
  hint: string;
};

export function describeUserStatus(
  user: Pick<AdminUser, "status" | "invitationExpired">
): StatusDescription {
  if (user.status === "PENDING")
    return user.invitationExpired
      ? {
          label: "Invitación vencida",
          tone: "danger",
          icon: Clock,
          hint: "El enlace venció sin confirmarse. Reenvía la invitación o cancélala.",
        }
      : {
          label: "Pendiente de confirmación",
          tone: "warning",
          icon: MailQuestion,
          hint: "Sin acceso hasta que confirme desde el correo de invitación.",
        };
  if (user.status === "DISABLED")
    return {
      label: "Desactivado",
      tone: "neutral",
      icon: Ban,
      hint: "Sin acceso al panel. Puedes reactivarlo cuando lo necesites.",
    };
  return {
    label: "Activo",
    tone: "success",
    icon: CircleCheck,
    hint: "Confirmó su correo y tiene acceso según su rol.",
  };
}

export const formatUserDate = (value: string) =>
  new Date(value).toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    dateStyle: "medium",
    timeStyle: "short",
  });

/** "Invitado el …" / "Confirmó el …" line under the email. */
export function userTimeline(user: AdminUser): string {
  if (user.status === "PENDING")
    return user.invitedAt
      ? `Invitado el ${formatUserDate(user.invitedAt)}`
      : "Invitación sin fecha registrada";
  return user.confirmedAt
    ? `Confirmó el ${formatUserDate(user.confirmedAt)}`
    : "";
}
