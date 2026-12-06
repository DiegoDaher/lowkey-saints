import type { ShopService } from "../../service.ts";
import { AppError } from "../../AppError.ts";
import type { AuthGateway } from "../infra/AuthGateway.ts";

/** The invitee opened the email link: their address exists, so grant access. */
export class AcceptInvitationUseCase {
  constructor(
    private readonly db: ShopService["db"],
    private readonly auth: AuthGateway
  ) {}

  async execute(userId: string) {
    const account = await this.auth.account(userId);
    if (!account.confirmed)
      throw new AppError(403, "Confirma tu correo desde la invitación.");
    const { count } = await this.db.adminProfile.updateMany({
      where: { id: userId, status: "PENDING" },
      data: { status: "ACTIVE", confirmedAt: new Date() },
    });
    if (count) return { status: "ACTIVE" as const };
    const profile = await this.db.adminProfile.findUnique({
      where: { id: userId },
    });
    // Idempotent: a second click on the same link is fine.
    if (profile?.status === "ACTIVE") return { status: "ACTIVE" as const };
    throw new AppError(403, "No tienes acceso administrativo");
  }
}
