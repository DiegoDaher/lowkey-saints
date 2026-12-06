import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "../../AppError.ts";

export type AuthAccount = { email: string; confirmed: boolean };

/** Supabase Auth (service role) operations used by the Users module. */
export class AuthGateway {
  constructor(private readonly client: SupabaseClient) {}

  /** Sends Supabase's invite template; creates the Auth user when missing. */
  async invite(email: string): Promise<string> {
    const { data, error } =
      await this.client.auth.admin.inviteUserByEmail(email);
    if (error || !data.user) {
      if (
        error &&
        ["email_exists", "user_already_exists"].includes(error.code || "")
      )
        throw new AppError(
          409,
          "Ya existe una cuenta con ese correo. No se modificaron sus permisos ni contraseña."
        );
      throw new AppError(
        503,
        "No se pudo enviar la invitación. Intenta de nuevo."
      );
    }
    return data.user.id;
  }

  async account(id: string): Promise<AuthAccount> {
    const { data, error } = await this.client.auth.admin.getUserById(id);
    if (error || !data.user?.email)
      throw new AppError(503, "No se pudo consultar la cuenta.");
    return {
      email: data.user.email,
      confirmed: Boolean(data.user.email_confirmed_at),
    };
  }

  async remove(id: string) {
    const { error } = await this.client.auth.admin.deleteUser(id);
    if (error) throw error;
  }

  async sendPasswordLink(email: string) {
    // Supabase's configured template and SiteURL own the destination, never request input.
    const { error } = await this.client.auth.resetPasswordForEmail(email);
    if (error) throw error;
  }
}
