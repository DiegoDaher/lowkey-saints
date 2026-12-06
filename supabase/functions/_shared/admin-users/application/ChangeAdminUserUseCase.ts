import type { ShopService } from "../../service.ts";
import { AppError } from "../../AppError.ts";
import type { AdminRole } from "../../admin-access.ts";
import {
  requireManualTransition,
  requireNotSelf,
  type AdminUserStatus,
} from "../domain/AdminUserStatusPolicy.ts";

/** Role and access changes an ADMIN makes on another staff account. */
export class ChangeAdminUserUseCase {
  constructor(private readonly db: ShopService["db"]) {}

  private async profile(id: string) {
    const profile = await this.db.adminProfile.findUnique({ where: { id } });
    if (!profile) throw new AppError(404, "Usuario no encontrado.");
    return profile;
  }

  async role(actorId: string, id: string, role: AdminRole) {
    requireNotSelf(actorId, id);
    await this.profile(id);
    await this.db.adminProfile.update({ where: { id }, data: { role } });
    return { message: "Rol actualizado." };
  }

  async status(actorId: string, id: string, status: AdminUserStatus) {
    requireNotSelf(actorId, id);
    const current = await this.profile(id);
    requireManualTransition(current.status, status);
    // Conditional update: a concurrent change never gets silently overwritten.
    const { count } = await this.db.adminProfile.updateMany({
      where: { id, status: current.status },
      data: { status },
    });
    if (!count)
      throw new AppError(409, "La cuenta cambió; actualiza la vista.");
    return {
      message:
        status === "DISABLED"
          ? "Cuenta desactivada. Perdió el acceso de inmediato."
          : "Cuenta reactivada.",
    };
  }
}
