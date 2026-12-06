import type { ShopService } from "../../service.ts";
import { AppError } from "../../AppError.ts";
import type { AuthGateway } from "../infra/AuthGateway.ts";
import { reserveDelivery } from "../infra/DeliveryReservation.ts";

/** Password (re)set link for a confirmed, active account. */
export class SendPasswordLinkUseCase {
  constructor(
    private readonly db: ShopService["db"],
    private readonly auth: AuthGateway
  ) {}

  async execute(id: string) {
    const profile = await this.db.adminProfile.findUnique({ where: { id } });
    if (profile?.status !== "ACTIVE")
      throw new AppError(400, "El usuario debe tener una cuenta activa.");
    const { email } = await this.auth.account(id);
    await reserveDelivery(
      this.db,
      "admin-password-link:" + id,
      "Espera 60 segundos antes de enviar otro enlace."
    );
    try {
      await this.auth.sendPasswordLink(email);
    } catch {
      throw new AppError(
        503,
        "No se pudo enviar el enlace. Espera un minuto y vuelve a intentarlo."
      );
    }
    return {
      message:
        "Solicitud de correo aceptada. Pide al usuario revisar su bandeja y spam.",
    };
  }
}
