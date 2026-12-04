import "server-only";
import { redirect, unauthorized, unstable_rethrow } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { getAdminToken } from "@/server/auth/supabase";
import type { Initial } from "@/components/admin/initial-data";

/**
 * Loads a workspace's first page of data during the server render. Access
 * errors behave like requireAdmin; any other failure is reported to the
 * workspace, which then loads the data from the browser as before.
 */
export async function loadInitial<T>(path: string): Promise<Initial<T>> {
  try {
    return { data: await api<T>(path, {}, await getAdminToken()) };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ApiError && error.status === 401) unauthorized();
    if (error instanceof ApiError && error.status === 403)
      redirect("/140210/sin-acceso");
    return {
      error:
        error instanceof Error
          ? error.message
          : "No se pudo cargar la información.",
    };
  }
}
