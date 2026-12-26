import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../AppError.ts";
import { readSettings } from "../domain/ChannelSettings.ts";
import {
  ChannelConfigError,
  ProviderError,
} from "../infra/WhatsAppCloudGateway.ts";
import type { GatewayFactory } from "../infra/MessagingGateway.ts";
import type {
  AdminWhatsAppChannel,
  ChannelInput,
  ChannelUpdateInput,
} from "../contracts.ts";

type Channel = Awaited<
  ReturnType<PrismaClient["whatsAppChannel"]["findMany"]>
>[number];

/**
 * Phone numbers of the store. Switching numbers is data, not a deploy: add the
 * new number, try it in SHADOW, mark it default, turn the old one OFF.
 */
export class ManageChannelsUseCase {
  constructor(
    private readonly db: PrismaClient,
    private readonly gateways: GatewayFactory,
    private readonly hasSecret: (name: string) => boolean = (name) =>
      !!Deno.env.get(name)
  ) {}

  private view(c: Channel): AdminWhatsAppChannel {
    return {
      id: c.id,
      label: c.label,
      phoneNumberId: c.phoneNumberId,
      wabaId: c.wabaId,
      displayPhone: c.displayPhone,
      verifiedName: c.verifiedName,
      graphApiVersion: c.graphApiVersion,
      accessTokenSecret: c.accessTokenSecret,
      mode: c.mode,
      isDefault: c.isDefault,
      settings: readSettings(c.settings),
      tokenConfigured: this.hasSecret(c.accessTokenSecret),
      version: c.version,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  }

  async list() {
    const rows = await this.db.whatsAppChannel.findMany({
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    return rows.map((c) => this.view(c));
  }

  async create(input: ChannelInput) {
    try {
      const created = await this.db.$transaction(async (tx) => {
        if (input.isDefault)
          await tx.whatsAppChannel.updateMany({
            where: { isDefault: true },
            data: { isDefault: false, version: { increment: 1 } },
          });
        return tx.whatsAppChannel.create({
          data: {
            ...input,
            wabaId: input.wabaId ?? null,
            settings: input.settings as Prisma.InputJsonValue,
          },
        });
      });
      return this.view(created);
    } catch (e) {
      throw duplicate(e);
    }
  }

  async update(id: string, input: ChannelUpdateInput) {
    const { version, settings, ...fields } = input;
    try {
      const updated = await this.db.$transaction(async (tx) => {
        if (fields.isDefault)
          await tx.whatsAppChannel.updateMany({
            where: { isDefault: true, id: { not: id } },
            data: { isDefault: false, version: { increment: 1 } },
          });
        const changed = await tx.whatsAppChannel.updateMany({
          where: { id, version },
          data: {
            ...fields,
            ...(settings
              ? { settings: settings as Prisma.InputJsonValue }
              : {}),
            version: { increment: 1 },
          },
        });
        if (changed.count !== 1) {
          const exists = await tx.whatsAppChannel.findUnique({ where: { id } });
          throw exists
            ? new AppError(
                409,
                "Otra persona modificó este número; recarga la página"
              )
            : new AppError(404, "Número no encontrado");
        }
        return tx.whatsAppChannel.findUniqueOrThrow({ where: { id } });
      });
      return this.view(updated);
    } catch (e) {
      throw duplicate(e);
    }
  }

  /** Asks Meta for the number behind the id: proves the id and the token. */
  async test(id: string) {
    const channel = await this.db.whatsAppChannel.findUnique({ where: { id } });
    if (!channel) throw new AppError(404, "Número no encontrado");
    try {
      const info = await this.gateways(channel).phoneNumberInfo();
      const updated = await this.db.whatsAppChannel.update({
        where: { id },
        data: {
          displayPhone: info.displayPhone,
          verifiedName: info.verifiedName,
          version: { increment: 1 },
        },
      });
      return {
        ok: true,
        qualityRating: info.qualityRating,
        channel: this.view(updated),
      };
    } catch (e) {
      if (e instanceof ChannelConfigError) throw new AppError(503, e.message);
      if (e instanceof ProviderError)
        throw new AppError(502, "Meta rechazó la prueba: " + e.message);
      throw e;
    }
  }
}

function duplicate(e: unknown) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
    return new AppError(409, "Ese phone_number_id ya está registrado");
  return e;
}
