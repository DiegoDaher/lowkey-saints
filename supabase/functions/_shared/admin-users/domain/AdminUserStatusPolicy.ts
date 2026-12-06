import { AppError } from "../../AppError.ts";

/** ADM-06 · Life cycle of a staff account. */
export const adminUserStatuses = ["PENDING", "ACTIVE", "DISABLED"] as const;
export type AdminUserStatus = (typeof adminUserStatuses)[number];

/** Matches Supabase Auth's default email link lifetime (mailer OTP expiry). */
export const INVITATION_TTL_HOURS = 24;
const INVITATION_TTL_MS = INVITATION_TTL_HOURS * 60 * 60 * 1000;

/** A pending invitation whose link can no longer be used. */
export function isInvitationExpired(
  status: AdminUserStatus,
  invitedAt: Date | null,
  now: Date
): boolean {
  return (
    status === "PENDING" &&
    (!invitedAt || now.getTime() - invitedAt.getTime() > INVITATION_TTL_MS)
  );
}

/**
 * Status an ADMIN may set by hand. PENDING → ACTIVE is reserved to the invitee
 * confirming the email, which is what proves the address exists.
 */
export function requireManualTransition(
  from: AdminUserStatus,
  to: AdminUserStatus
) {
  if (from === to) return;
  if (from === "PENDING")
    throw new AppError(
      409,
      "La cuenta aún no confirma su correo. Reenvía la invitación o cancélala."
    );
  if (to === "PENDING")
    throw new AppError(409, "Una cuenta confirmada no vuelve a pendiente.");
}

/** Self-service guard: an ADMIN never edits or removes their own account. */
export function requireNotSelf(actorId: string, targetId: string) {
  if (actorId === targetId)
    throw new AppError(400, "No puedes modificar tu propia cuenta.");
}
