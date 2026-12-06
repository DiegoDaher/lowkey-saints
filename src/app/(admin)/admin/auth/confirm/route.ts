import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/server/auth/supabase";
import { api } from "@/lib/api";

/**
 * Email links land here. `recovery` sets a new password; `invite` (ADM-06)
 * proves the invited address exists, so the API activates the PENDING
 * profile before the invitee chooses a password.
 */
export async function GET(request: NextRequest) {
  const token_hash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const code = request.nextUrl.searchParams.get("code");
  const redirect = (path: string) =>
    NextResponse.redirect(new URL(path, request.url));
  if (code || (token_hash && (type === "recovery" || type === "invite"))) {
    let client: Awaited<ReturnType<typeof supabaseServer>> | undefined;
    try {
      client = await supabaseServer();
      const { data, error } = code
        ? await client.auth.exchangeCodeForSession(code)
        : await client.auth.verifyOtp({
            token_hash: token_hash!,
            type: type as "recovery" | "invite",
          });
      if (!error && data.session) {
        const accept = api(
          "/admin/invitation/accept",
          { method: "POST" },
          data.session.access_token
        );
        if (type === "invite") {
          await accept;
          return redirect("/140210/restablecer?invitacion=1");
        }
        // PKCE links do not say their type: activating is idempotent and
        // only applies to a PENDING profile, so a failure here is harmless.
        await accept.catch(() => {});
        return redirect("/140210/restablecer");
      }
    } catch {
      /* Never expose verification details or tokens. */
      if (type === "invite") {
        await client?.auth.signOut().catch(() => {});
        return redirect("/140210/login?enlace=invitacion");
      }
    }
  }
  return redirect(
    type === "invite"
      ? "/140210/login?enlace=invitacion"
      : "/140210/login?enlace=invalido"
  );
}
