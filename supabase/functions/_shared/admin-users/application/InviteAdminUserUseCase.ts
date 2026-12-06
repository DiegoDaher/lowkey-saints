import type { ShopService } from "../../service.ts";
import { AppError } from "../../AppError.ts";
import type { AdminRole } from "../../admin-access.ts";
import type { AuthGateway } from "../infra/AuthGateway.ts";
import { reserveDelivery } from "../infra/DeliveryReservation.ts";

const COOLDOWN = "Espera 60 segundos antes de reenviar la invitación.";
export const invitationKey = (id: string) => "admin-invitation:" + id;

/**
 * ADM-06 · Staff accounts are invited, never auto-confirmed: the profile stays
 * PENDING (no access) until the invitee confirms from the email.
 */
export class InviteAdminUserUseCase {
  constructor(
    private readonly db: ShopService["db"],
    private readonly auth: AuthGateway
  ) {}

  async invite(email: string, role: AdminRole) {
    const id = await this.auth.invite(email);
    const invitedAt = new Date();
    try {
      await this.db.adminProfile.create({
        data: { id, role, status: "PENDING", invitedAt },
      });
    } catch (error) {
      // Supabase re-invites an unconfirmed address with the same user id: the
      // profile already exists, so keep the account and point to "Reenviar".
      if ((error as { code?: string }).code === "P2002")
        throw new AppError(
          409,
          "Ya hay una invitación pendiente para ese correo. Usa «Reenviar invitación» en su tarjeta."
        );
      try {
        await this.auth.remove(id);
      } catch {
        console.error("admin_user_cleanup_required", { userId: id });
      }
      throw new AppError(
        503,
        "No se pudo guardar el perfil. Si el correo aparece ocupado al reintentar, contacta al responsable del sistema."
      );
    }
    // The invite just went out: start the resend cooldown.
    await reserveDelivery(this.db, invitationKey(id), COOLDOWN).catch(() => {});
    return {
      id,
      email,
      role,
      status: "PENDING" as const,
      message:
        "Invitación enviada. La cuenta quedará pendiente hasta que confirme su correo.",
    };
  }

  async resend(id: string) {
    const profile = await this.db.adminProfile.findUnique({ where: { id } });
    if (!profile) throw new AppError(404, "Usuario no encontrado.");
    if (profile.status !== "PENDING")
      throw new AppError(
        409,
        "Esta cuenta ya no tiene una invitación pendiente."
      );
    const account = await this.auth.account(id);
    if (account.confirmed) {
      // Confirmed but activation never ran (e.g. the tab closed): finish it.
      await this.db.adminProfile.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "ACTIVE", confirmedAt: new Date() },
      });
      return {
        message: "La cuenta ya había confirmado su correo; quedó activa.",
      };
    }
    await reserveDelivery(this.db, invitationKey(id), COOLDOWN);
    try {
      await this.auth.invite(account.email);
    } catch {
      throw new AppError(
        503,
        "No se pudo reenviar la invitación. Espera un minuto y vuelve a intentarlo."
      );
    }
    await this.db.adminProfile.update({
      where: { id },
      data: { invitedAt: new Date() },
    });
    return {
      message:
        "Invitación reenviada. Pide al usuario revisar su bandeja y spam.",
    };
  }
}
