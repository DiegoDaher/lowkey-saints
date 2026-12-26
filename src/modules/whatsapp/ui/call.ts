"use client";
import { api, ApiError } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";

/** Authenticated API call from the browser; lost access leaves the page. */
export async function call<T>(path: string, options: RequestInit = {}) {
  const {
    data: { session },
  } = await supabaseBrowser().auth.getSession();
  try {
    if (!session) throw new ApiError(401, "Inicia sesión de nuevo");
    return await api<T>(path, options, session.access_token);
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status))
      window.location.replace(
        error.status === 401 ? "/401" : "/140210/sin-acceso"
      );
    throw error;
  }
}
