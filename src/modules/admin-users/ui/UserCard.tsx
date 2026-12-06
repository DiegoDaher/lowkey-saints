"use client";
import {
  KeyRound,
  MailPlus,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserRound,
  UserX,
} from "lucide-react";
import AdminBadge from "@/components/admin/AdminBadge";
import AdminButton from "@/components/admin/AdminButton";
import { useConfirm } from "@/components/admin/ConfirmDialog";
import type { AdminRole } from "../../../../supabase/functions/_shared/admin-access";
import {
  describeUserStatus,
  userTimeline,
  type AdminUser,
} from "../domain/user-status";
import UserStatusBadge from "./UserStatusBadge";

export type UserAction =
  | { kind: "role"; role: AdminRole }
  | { kind: "status"; status: "ACTIVE" | "DISABLED" }
  | { kind: "resend" }
  | { kind: "cancel" }
  | { kind: "password-link" };

/** Key that identifies an in-flight action, to show its spinner. */
export const actionKey = (id: string, kind: UserAction["kind"]) =>
  `${id}:${kind}`;

/** One staff account: status, meaning, and only the actions its state allows. */
export default function UserCard({
  user,
  self,
  busy,
  pending,
  onAction,
}: {
  user: AdminUser;
  self: boolean;
  busy: boolean;
  pending: string;
  onAction: (user: AdminUser, action: UserAction) => void;
}) {
  const confirm = useConfirm();
  const status = describeUserStatus(user);
  const timeline = userTimeline(user);
  const locked = self || busy;
  const isPending = (kind: UserAction["kind"]) =>
    pending === actionKey(user.id, kind);
  const ask = async (
    action: UserAction,
    options: Parameters<typeof confirm>[0]
  ) => {
    if (await confirm(options)) onAction(user, action);
  };
  return (
    <article
      className="admin-card content-start"
      aria-labelledby={`user-${user.id}`}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--admin-surface-muted)] text-[var(--admin-muted)]"
        >
          <UserRound size={20} strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`user-${user.id}`} className="admin-card__title break-all">
            {user.email}
            {self ? " (tú)" : ""}
          </h2>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <AdminBadge
              tone={user.role === "ADMIN" ? "info" : "neutral"}
              icon={user.role === "ADMIN" ? ShieldCheck : undefined}
            >
              {user.role}
            </AdminBadge>
            <UserStatusBadge user={user} />
          </div>
          <p className="admin-card__meta mt-2">{status.hint}</p>
          {timeline && <p className="admin-card__meta">{timeline}</p>}
        </div>
      </div>
      <form
        key={user.role}
        className="flex flex-wrap items-end gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const role = new FormData(event.currentTarget).get(
            "role"
          ) as AdminRole;
          if (role !== user.role) onAction(user, { kind: "role", role });
        }}
      >
        <label>
          Rol de {user.email}
          <select name="role" defaultValue={user.role} disabled={locked}>
            <option>OPERATOR</option>
            <option>ADMIN</option>
          </select>
        </label>
        <AdminButton icon={Save} pending={isPending("role")} disabled={locked}>
          Guardar rol
        </AdminButton>
      </form>
      <div
        className="admin-card__footer"
        role="group"
        aria-label={`Acciones para ${user.email}`}
      >
        {self && (
          <p className="admin-card__meta">
            No puedes cambiar tu propio rol ni tu acceso.
          </p>
        )}
        {!self && user.status === "PENDING" && (
          <>
            <AdminButton
              type="button"
              icon={MailPlus}
              className={user.invitationExpired ? "shop-button" : ""}
              pending={isPending("resend")}
              disabled={locked}
              onClick={() =>
                void ask(
                  { kind: "resend" },
                  {
                    title: "¿Reenviar invitación?",
                    description: `${user.email} recibirá un nuevo enlace para confirmar su cuenta. El anterior deja de servir.`,
                    confirmLabel: "Reenviar invitación",
                  }
                )
              }
            >
              Reenviar invitación
            </AdminButton>
            <AdminButton
              type="button"
              variant="danger"
              icon={Trash2}
              pending={isPending("cancel")}
              disabled={locked}
              onClick={() =>
                void ask(
                  { kind: "cancel" },
                  {
                    title: "¿Cancelar invitación?",
                    description: `Se eliminará la cuenta invitada de ${user.email}. Podrás invitarla de nuevo después.`,
                    confirmLabel: "Cancelar invitación",
                    cancelLabel: "Conservar",
                    tone: "danger",
                  }
                )
              }
            >
              Cancelar invitación
            </AdminButton>
          </>
        )}
        {!self && user.status === "ACTIVE" && (
          <>
            <AdminButton
              type="button"
              icon={KeyRound}
              pending={isPending("password-link")}
              disabled={locked}
              onClick={() =>
                void ask(
                  { kind: "password-link" },
                  {
                    title: "¿Enviar enlace de contraseña?",
                    description: `${user.email} recibirá un correo para establecer su contraseña.`,
                    confirmLabel: "Enviar enlace",
                  }
                )
              }
            >
              Enviar enlace de contraseña
            </AdminButton>
            <AdminButton
              type="button"
              variant="danger"
              icon={UserX}
              pending={isPending("status")}
              disabled={locked}
              onClick={() =>
                void ask(
                  { kind: "status", status: "DISABLED" },
                  {
                    title: "¿Desactivar cuenta?",
                    description: `${user.email} perderá el acceso al panel de inmediato.`,
                    confirmLabel: "Desactivar",
                    tone: "danger",
                  }
                )
              }
            >
              Desactivar
            </AdminButton>
          </>
        )}
        {!self && user.status === "DISABLED" && (
          <AdminButton
            type="button"
            icon={UserCheck}
            pending={isPending("status")}
            disabled={locked}
            onClick={() =>
              void ask(
                { kind: "status", status: "ACTIVE" },
                {
                  title: "¿Reactivar cuenta?",
                  description: `${user.email} recuperará el acceso según su rol.`,
                  confirmLabel: "Reactivar",
                }
              )
            }
          >
            Reactivar
          </AdminButton>
        )}
      </div>
    </article>
  );
}
