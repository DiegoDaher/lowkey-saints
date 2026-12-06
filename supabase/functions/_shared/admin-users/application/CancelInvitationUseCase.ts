import type { ShopService } from "../../service.ts";
import { AppError } from "../../AppError.ts";
import type { AuthGateway } from "../infra/AuthGateway.ts";
import { requireNotSelf } from "../domain/AdminUserStatusPolicy.ts";

/** Removes an unconfirmed account; the profile goes with it (ON DELETE CASCADE). */
export class CancelInvitationUseCase {
  constructor(
    private readonly db: ShopService["db"],
    private readonly auth: AuthGateway
  ) {}

  async execute(actorId: string, id: string) {
    requireNotSelf(actorId, id);
    const profile = await this.db.adminProfile.findUnique({ where: { id } });
    if (!profile) throw new AppError(404, "Usuario no encontrado.");
    if (profile.status !== "PENDING")
      throw new AppError(
        409,
        "Solo se pueden cancelar invitaciones pendientes. Desactiva la cuenta en su lugar."
      );
    try {
      await this.auth.remove(id);
    } catch {
      throw new AppError(
        503,
        "No se pudo cancelar la invitación. Intenta de nuevo."
      );
    }
    // Cascade already removed it; this covers databases without the FK (tests).
    await this.db.adminProfile.deleteMany({ where: { id } });
    return { message: "Invitación cancelada." };
  }
}
