import type { ShopService } from "../../service.ts";
import { AppError } from "../../AppError.ts";

/**
 * Atomic 60-second cooldown per account and kind of email, stored in
 * RateLimit so concurrent clicks reserve a single delivery.
 */
export async function reserveDelivery(
  db: ShopService["db"],
  key: string,
  message: string
) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60_000);
  const updated = await db.rateLimit.updateMany({
    where: { key, expiresAt: { lte: now } },
    data: { expiresAt },
  });
  if (updated.count) return;
  try {
    await db.rateLimit.create({ data: { key, expiresAt } });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002")
      throw new AppError(429, message);
    throw error;
  }
}
