import type { ShopService } from "../../service.ts";
import { AppError } from "../../AppError.ts";
import type { AuthGateway } from "../infra/AuthGateway.ts";
import {
  adminUserStatuses,
  isInvitationExpired,
  type AdminUserStatus,
} from "../domain/AdminUserStatusPolicy.ts";

export const PAGE_SIZE = 25;
export type AdminUserFilter = "all" | Lowercase<AdminUserStatus>;

/** Paginated staff accounts with their Auth email and per-status counts. */
export class ListAdminUsersUseCase {
  constructor(
    private readonly db: ShopService["db"],
    private readonly auth: AuthGateway
  ) {}

  async execute(page: number, filter: AdminUserFilter, now = new Date()) {
    const where =
      filter === "all"
        ? {}
        : { status: filter.toUpperCase() as AdminUserStatus };
    const [rows, groups] = await Promise.all([
      this.db.adminProfile.findMany({
        where,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE + 1,
      }),
      this.db.adminProfile.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
    ]);
    const counts = { all: 0, pending: 0, active: 0, disabled: 0 };
    for (const group of groups) {
      const key = group.status.toLowerCase() as Lowercase<AdminUserStatus>;
      if (adminUserStatuses.includes(group.status)) {
        counts[key] = group._count._all;
        counts.all += group._count._all;
      }
    }
    const users = await Promise.all(
      rows.slice(0, PAGE_SIZE).map(async (profile) => {
        const account = await this.auth.account(profile.id).catch(() => {
          throw new AppError(
            503,
            "No se pudieron consultar los correos. Intenta de nuevo."
          );
        });
        return {
          id: profile.id,
          email: account.email,
          role: profile.role,
          status: profile.status,
          invitedAt: profile.invitedAt,
          confirmedAt: profile.confirmedAt,
          invitationExpired: isInvitationExpired(
            profile.status,
            profile.invitedAt,
            now
          ),
        };
      })
    );
    return { users, page, hasMore: rows.length > PAGE_SIZE, counts };
  }
}
