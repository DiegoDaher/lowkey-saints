"use client";
import { AdminLoading } from "./AdminFeedback";
import AdminButton from "./AdminButton";
import AdminEmptyState from "./AdminEmptyState";
import AdminPagination from "./AdminPagination";
import { ArrowLeft, RotateCw, Users } from "lucide-react";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { Initial } from "./initial-data";
import {
  emptyCounts,
  emptyFilterTitle,
  type AdminUser,
  type UserFilter,
  type UsersListing,
} from "@/modules/admin-users/domain/user-status";
import InviteUserForm from "@/modules/admin-users/ui/InviteUserForm";
import UserCard, {
  actionKey,
  type UserAction,
} from "@/modules/admin-users/ui/UserCard";
import UserStatusFilter from "@/modules/admin-users/ui/UserStatusFilter";

export type { UsersListing };
const emptyListing: UsersListing = {
  users: [],
  page: 1,
  hasMore: false,
  counts: emptyCounts,
};

/** Request each card action maps to (ADM-06 contracts). */
function request(user: AdminUser, action: UserAction) {
  const base = `/admin/users/${user.id}`;
  switch (action.kind) {
    case "role":
      return {
        path: base + "/role",
        method: "PUT",
        body: { role: action.role },
      };
    case "status":
      return {
        path: base + "/status",
        method: "PUT",
        body: { status: action.status },
      };
    case "resend":
      return { path: base + "/invitation", method: "POST" };
    case "cancel":
      return { path: base, method: "DELETE" };
    case "password-link":
      return { path: base + "/password-link", method: "POST" };
  }
}

export default function UsersWorkspace({
  ownId,
  initialListing,
}: {
  ownId: string;
  initialListing?: Initial<UsersListing>;
}) {
  const [listing, setListing] = useState<UsersListing>(
    initialListing?.data ?? emptyListing
  );
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<UserFilter>("all");
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(!initialListing?.data);
  // The server loaded page 1 of "all"; skip that first fetch only.
  const seeded = useRef(initialListing?.data ? "1|all|0" : null);
  const [busy, setBusy] = useState(false);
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
          setListing(emptyListing);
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
    if (seeded.current === `${page}|${filter}|${version}`) return;
    seeded.current = null;
    const controller = new AbortController();
    void call<UsersListing>(`/admin/users?page=${page}&status=${filter}`, {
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
  }, [call, page, filter, version]);

  async function mutate(
    key: string,
    path: string,
    method: string,
    body?: unknown
  ) {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setOperation(key);
    setError("");
    setMessage("");
    try {
      const result = await call<{ message?: string }>(path, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setMessage(result.message || "Cambios guardados.");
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

  const disabled = busy || loading;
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
      <InviteUserForm
        pending={busy && operation === "invite"}
        disabled={disabled}
        onInvite={(input) => mutate("invite", "/admin/users", "POST", input)}
      />
      {error && (
        <div role="alert">
          {error}{" "}
          <AdminButton
            icon={RotateCw}
            disabled={disabled}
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
      <UserStatusFilter
        value={filter}
        counts={listing.counts ?? emptyCounts}
        disabled={disabled}
        onChange={(value) => {
          if (value === filter) return;
          setLoading(true);
          setError("");
          setPage(1);
          setFilter(value);
        }}
      />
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
        aria-busy={disabled}
      >
        {!loading && listing.users.length === 0 && (
          <div className="lg:col-span-2">
            <AdminEmptyState icon={Users} title={emptyFilterTitle[filter]} />
          </div>
        )}
        {listing.users.map((user) => (
          <UserCard
            key={user.id}
            user={user}
            self={user.id === ownId}
            busy={disabled}
            pending={busy ? operation : ""}
            onAction={(target, action) => {
              const { path, method, body } = request(target, action);
              void mutate(
                actionKey(target.id, action.kind),
                path,
                method,
                body
              );
            }}
          />
        ))}
      </section>
      <AdminPagination
        label="Paginación de usuarios"
        status={`Página ${page}`}
        prevDisabled={disabled || page === 1}
        nextDisabled={disabled || !listing.hasMore}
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
