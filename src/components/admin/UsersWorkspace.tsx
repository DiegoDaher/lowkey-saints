"use client";
import { AdminLoading } from "./AdminFeedback";
import AdminButton from "./AdminButton";
import AdminBadge from "./AdminBadge";
import AdminEmptyState from "./AdminEmptyState";
import AdminPagination from "./AdminPagination";
import { useConfirm } from "./ConfirmDialog";
import {
  ArrowLeft,
  KeyRound,
  RotateCw,
  Save,
  ShieldCheck,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { AdminRole } from "../../../supabase/functions/_shared/admin-access";
import type { Initial } from "./initial-data";

type User = { id: string; email: string; role: AdminRole; active: boolean };
export type UsersListing = { users: User[]; page: number; hasMore: boolean };

export default function UsersWorkspace({
  ownId,
  initialListing,
}: {
  ownId: string;
  initialListing?: Initial<UsersListing>;
}) {
  const [listing, setListing] = useState<UsersListing>(
    initialListing?.data ?? { users: [], page: 1, hasMore: false }
  );
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(!initialListing?.data);
  // The server loaded page 1; skip that first fetch only.
  const seeded = useRef(initialListing?.data ? "1|0" : null);
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const locked = useRef(false);
  const [operation, setOperation] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const call = useCallback(
    async <T,>(path: string, options: RequestInit = {}) => {
      try {
        const { data } = await supabaseBrowser().auth.getSession();
        if (!data.session) throw new ApiError(401, "Inicia sesión de nuevo");
        return await api<T>(path, options, data.session.access_token);
      } catch (e) {
        if (e instanceof ApiError && [401, 403].includes(e.status)) {
          setListing({ users: [], page: 1, hasMore: false });
          window.location.replace(
            e.status === 401 ? "/140210/login" : "/140210/sin-acceso"
          );
        }
        throw e;
      }
    },
    []
  );
  useEffect(() => {
    if (seeded.current === `${page}|${version}`) return;
    seeded.current = null;
    const controller = new AbortController();
    void call<UsersListing>("/admin/users?page=" + page, {
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted) {
          setListing(value);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error).message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [call, page, version]);

  async function mutate(path: string, method: string, body?: unknown) {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setOperation(
      path === "/admin/roles" ? path + "/" + (body as { id: string }).id : path
    );
    setError("");
    setMessage("");
    try {
      const result = await call<{ message?: string }>(path, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setMessage(result.message || "Permisos actualizados.");
      setLoading(true);
      setVersion((v) => v + 1);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
      setOperation("");
    }
  }

  return (
    <main className="admin-form mx-auto max-w-7xl space-y-6 p-6 md:p-10">
      <Link
        prefetch={false}
        className="inline-flex min-h-10 items-center gap-1.5 text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
        href="/140210"
      >
        <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.75} />
        Volver a administración
      </Link>
      <h1 className="font-display text-4xl">Usuarios</h1>
      <section className="space-y-4" aria-labelledby="create-user">
        <h2 id="create-user" className="text-2xl">
          Crear usuario
        </h2>
        <p className="text-[var(--admin-muted)]">
          Recibirá un enlace por correo para establecer su contraseña.
        </p>
        <form
          className="grid items-end gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            if (
              await mutate("/admin/users", "POST", {
                email: values.get("email"),
                role: values.get("role"),
              })
            )
              form.reset();
          }}
        >
          <label>
            Correo
            <input
              name="email"
              type="email"
              maxLength={254}
              required
              autoComplete="off"
            />
          </label>
          <label>
            Rol
            <select name="role" defaultValue="OPERATOR">
              <option>OPERATOR</option>
              <option>ADMIN</option>
            </select>
          </label>
          <AdminButton
            pending={busy && operation === "/admin/users"}
            className="shop-button mb-0!"
            icon={UserPlus}
            disabled={busy || loading}
          >
            Crear usuario
          </AdminButton>
        </form>
      </section>
      {error && (
        <div role="alert">
          {error}{" "}
          <AdminButton
            icon={RotateCw}
            disabled={busy || loading}
            onClick={() => {
              setLoading(true);
              setVersion((v) => v + 1);
            }}
          >
            Reintentar carga
          </AdminButton>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {loading && (
        <AdminLoading
          initial={!listing.users.length}
          label={
            listing.users.length
              ? "Actualizando usuarios…"
              : "Cargando usuarios…"
          }
        />
      )}
      <section
        className="grid gap-4 lg:grid-cols-2"
        aria-label="Usuarios existentes"
        aria-busy={busy || loading}
      >
        {!loading && listing.users.length === 0 && (
          <div className="lg:col-span-2">
            <AdminEmptyState
              icon={Users}
              title="No hay usuarios en esta página."
            />
          </div>
        )}
        {listing.users.map((user) => (
          <article className="admin-card content-start" key={user.id}>
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--admin-surface-muted)] text-[var(--admin-muted)]"
              >
                <UserRound size={20} strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="admin-card__title break-all">
                  {user.email}
                  {user.id === ownId ? " (tú)" : ""}
                </h2>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <AdminBadge
                    tone={user.role === "ADMIN" ? "info" : "neutral"}
                    icon={user.role === "ADMIN" ? ShieldCheck : undefined}
                  >
                    {user.role}
                  </AdminBadge>
                  <AdminBadge tone={user.active ? "success" : "danger"}>
                    {user.active ? "Activo" : "Inactivo"}
                  </AdminBadge>
                </div>
              </div>
            </div>
            <form
              key={`${user.role}-${user.active}`}
              className="flex flex-wrap items-end gap-4"
              onSubmit={async (event) => {
                event.preventDefault();
                const values = new FormData(event.currentTarget);
                await mutate("/admin/roles", "PUT", {
                  id: user.id,
                  role: values.get("role"),
                  active: values.get("active") === "on",
                });
              }}
            >
              <label>
                Rol de {user.email}
                <select
                  name="role"
                  defaultValue={user.role}
                  disabled={user.id === ownId || busy || loading}
                >
                  <option>OPERATOR</option>
                  <option>ADMIN</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  name="active"
                  defaultChecked={user.active}
                  disabled={user.id === ownId || busy || loading}
                />{" "}
                Activo
              </label>
              <AdminButton
                className="shop-button"
                icon={Save}
                pending={busy && operation === "/admin/roles/" + user.id}
                disabled={user.id === ownId || busy || loading}
              >
                Guardar permisos
              </AdminButton>
            </form>
            <div className="admin-card__footer">
              <AdminButton
                type="button"
                icon={KeyRound}
                pending={
                  busy && operation === `/admin/users/${user.id}/password-link`
                }
                disabled={!user.active || busy || loading}
                onClick={async () => {
                  const ok = await confirm({
                    title: "¿Enviar enlace de contraseña?",
                    description: `${user.email} recibirá un correo para establecer su contraseña.`,
                    confirmLabel: "Enviar enlace",
                  });
                  if (ok)
                    void mutate(
                      `/admin/users/${user.id}/password-link`,
                      "POST"
                    );
                }}
              >
                Enviar enlace para establecer contraseña
              </AdminButton>
            </div>
          </article>
        ))}
      </section>
      <AdminPagination
        label="Paginación de usuarios"
        status={`Página ${page}`}
        prevDisabled={busy || loading || page === 1}
        nextDisabled={busy || loading || !listing.hasMore}
        onPrev={() => {
          setLoading(true);
          setError("");
          setPage(page - 1);
        }}
        onNext={() => {
          setLoading(true);
          setError("");
          setPage(page + 1);
        }}
      />
    </main>
  );
}
