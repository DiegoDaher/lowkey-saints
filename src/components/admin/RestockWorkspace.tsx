"use client";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { notificationLabel, statusLabel } from "@/lib/status-label";
import {
  bulkRetryConfirmation,
  bulkRetryNotice,
  describeNotice,
  emptyRestockFilters,
  formatRestockDate,
  hasNextPage,
  hasRestockFilters,
  normalizeRestockListing,
  restockQuery,
  retryConfirmation,
  type AdminNotice,
  type NoticeTone,
  type RestockFilters,
  type RestockListing,
} from "@/modules/restock/domain/restock-admin";
import AdminButton from "./AdminButton";
import AdminBadge, { type AdminBadgeTone } from "./AdminBadge";
import AdminEmptyState from "./AdminEmptyState";
import AdminPagination from "./AdminPagination";
import { useConfirm } from "./ConfirmDialog";
import { AdminHeading, AdminLoading } from "./AdminFeedback";
import type { Initial } from "./initial-data";
import {
  BellOff,
  CircleCheck,
  CircleX,
  Clock,
  Hourglass,
  RotateCw,
  Search,
  SearchX,
  X,
  type LucideIcon,
} from "lucide-react";

const subscriptionTones: Record<string, AdminBadgeTone> = {
  ACTIVE: "info",
  NOTIFIED: "success",
  UNSUBSCRIBED: "neutral",
};
const noticeTones: Record<NoticeTone, AdminBadgeTone> = {
  waiting: "warning",
  queued: "info",
  sent: "success",
  failed: "danger",
  muted: "neutral",
};
const noticeIcons: Record<NoticeTone, LucideIcon> = {
  waiting: Hourglass,
  queued: Clock,
  sent: CircleCheck,
  failed: CircleX,
  muted: BellOff,
};
/** Chips in triage order: what needs attention first. */
const chips = ["FAILED", "PENDING", "SENT", "CANCELLED"] as const;
const chipLabels: Record<(typeof chips)[number], string> = {
  FAILED: "Requieren revisión",
  PENDING: "En cola",
  SENT: "Enviados",
  CANCELLED: "Cancelados",
};
const emptyListing: RestockListing = {
  items: [],
  total: null,
  page: 1,
  pages: null,
  counts: {},
};

async function call<T>(path: string, options: RequestInit = {}) {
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

export default function RestockWorkspace({
  initialListing,
}: {
  initialListing?: Initial<unknown>;
}) {
  // A copy, so "Limpiar" (which applies emptyRestockFilters) always refetches.
  const [filters, setFilters] = useState<RestockFilters>(() => ({
    ...emptyRestockFilters,
  }));
  const [listing, setListing] = useState<RestockListing>(() =>
    initialListing?.data
      ? normalizeRestockListing(initialListing.data, emptyRestockFilters.page)
      : emptyListing
  );
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(!initialListing?.data);
  const [error, setError] = useState("");
  // Skips refetching the page the server loaded for the initial filters.
  const seeded = useRef(initialListing?.data ? filters : null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const pending = useRef(new Set<string>());
  const confirm = useConfirm();
  // Reference time for "next attempt" labels, refreshed with each load.
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (seeded.current === filters && revision === 0) return;
    seeded.current = null;
    const controller = new AbortController();
    async function load() {
      try {
        const raw = await call<unknown>(restockQuery(filters), {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setListing(normalizeRestockListing(raw, filters.page));
          setNow(new Date());
          setError("");
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && [401, 403].includes(e.status))
          setListing(emptyListing);
        setError(
          e instanceof Error ? e.message : "No se pudo cargar la reposición."
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [filters, revision]);

  function apply(next: RestockFilters) {
    setLoading(true);
    setNotice("");
    setFilters(next);
  }
  const reload = () => {
    setLoading(true);
    setRevision((v) => v + 1);
  };

  async function mutate(key: string, work: () => Promise<string>) {
    if (pending.current.has(key)) return;
    pending.current.add(key);
    setBusy((v) => ({ ...v, [key]: true }));
    setNotice("");
    setError("");
    try {
      setNotice(await work());
    } catch (e) {
      if (e instanceof ApiError && e.status === 409)
        setNotice(e.message + ". Se actualizó la lista.");
      else setError(e instanceof Error ? e.message : "No se pudo reintentar.");
    } finally {
      pending.current.delete(key);
      setBusy((v) => ({ ...v, [key]: false }));
      reload();
    }
  }

  async function retry(n: AdminNotice, email: string) {
    if (!n.id) return;
    const question = retryConfirmation(n);
    if (
      question &&
      !(await confirm({
        title: question,
        confirmLabel: "Reintentar",
        tone: "danger",
      }))
    )
      return;
    void mutate(n.id, async () => {
      await call("/admin/restock/retry", {
        method: "POST",
        body: JSON.stringify({ notificationId: n.id, force: !!question }),
      });
      return `Aviso para ${email} en cola de nuevo.`;
    });
  }

  async function retryAll(failed: number) {
    if (
      !(await confirm({
        title: bulkRetryConfirmation(failed),
        confirmLabel: "Reintentar todos",
      }))
    )
      return;
    void mutate("all", async () => {
      const { count } = await call<{ count: number }>(
        "/admin/restock/retry-failed",
        { method: "POST", body: "{}" }
      );
      return bulkRetryNotice(count);
    });
  }

  const { items, counts } = listing;
  const failed = counts.FAILED ?? 0;
  const filtered = hasRestockFilters(filters);
  const anyBusy = Object.values(busy).some(Boolean);
  return (
    <main className="admin-form space-y-6">
      <AdminHeading title="Reposición">
        Suscripciones y avisos de disponibilidad de tus productos. Los correos
        se envían en segundo plano cada minuto; fechas en horario de Ciudad de
        México.
      </AdminHeading>
      {!!Object.keys(counts).length && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filtrar por estado del aviso"
        >
          {chips.map((status) => {
            const active = filters.delivery === status;
            return (
              <button
                key={status}
                type="button"
                aria-pressed={active}
                disabled={loading}
                onClick={() =>
                  apply({
                    ...filters,
                    delivery: active ? "" : status,
                    page: 1,
                  })
                }
                className={`min-h-10 rounded-full border px-3.5 py-1.5 text-sm tabular-nums transition-colors disabled:opacity-60 ${
                  active
                    ? "border-[var(--admin-primary)] bg-[var(--admin-primary)] text-white"
                    : status === "FAILED" && (counts.FAILED ?? 0) > 0
                      ? "border-[var(--admin-danger-border)] bg-[var(--admin-danger-bg)] text-[var(--admin-danger-text)] hover:brightness-95"
                      : "border-[var(--admin-border)] bg-white hover:bg-[var(--admin-surface-muted)]"
                }`}
              >
                {chipLabels[status]} · {counts[status] ?? 0}
              </button>
            );
          })}
          {failed > 0 && (
            <AdminButton
              type="button"
              className="ml-auto"
              icon={RotateCw}
              disabled={loading || anyBusy}
              pending={!!busy.all}
              onClick={() => void retryAll(failed)}
            >
              Reintentar todos los fallidos
            </AdminButton>
          )}
        </div>
      )}
      <form
        key={JSON.stringify(filters)}
        className="grid items-end gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(11rem,1fr)_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          apply({
            q: String(form.get("q") ?? ""),
            status: String(form.get("status") ?? ""),
            delivery: String(form.get("delivery") ?? ""),
            page: 1,
          });
        }}
      >
        <label>
          Buscar por correo o producto
          <input
            name="q"
            type="search"
            defaultValue={filters.q}
            maxLength={100}
            className="w-full"
          />
        </label>
        <label>
          Suscripción
          <select
            name="status"
            defaultValue={filters.status}
            className="w-full"
          >
            <option value="">Todas</option>
            {Object.keys(subscriptionTones).map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Aviso
          <select
            name="delivery"
            defaultValue={filters.delivery}
            className="w-full"
          >
            <option value="">Todos</option>
            {["FAILED", "PENDING", "PROCESSING", "SENT", "CANCELLED"].map(
              (s) => (
                <option key={s} value={s}>
                  {notificationLabel(s)}
                </option>
              )
            )}
          </select>
        </label>
        <AdminButton className="shop-button" icon={Search} disabled={loading}>
          Aplicar filtros
        </AdminButton>
        <AdminButton
          type="button"
          icon={X}
          disabled={loading || !filtered}
          onClick={() => apply(emptyRestockFilters)}
        >
          Limpiar
        </AdminButton>
      </form>
      {error && (
        <div role="alert">
          {error}{" "}
          <AdminButton disabled={loading} icon={RotateCw} onClick={reload}>
            Reintentar carga
          </AdminButton>
        </div>
      )}
      {loading ? (
        <AdminLoading
          initial={!items.length}
          label={
            items.length
              ? "Actualizando suscripciones…"
              : "Cargando suscripciones…"
          }
        />
      ) : (
        notice && <p role="status">{notice}</p>
      )}
      {!loading && !error && !items.length && (
        <AdminEmptyState
          icon={filtered ? SearchX : BellOff}
          title={
            filtered
              ? "No hay avisos con estos filtros."
              : "No hay suscripciones en esta página."
          }
        />
      )}
      {!!items.length && (
        <div className="overflow-x-auto" aria-busy={loading}>
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr>
                {[
                  "Producto",
                  "Correo",
                  "Suscrito",
                  "Estado",
                  "Último aviso",
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const [latest, ...older] = row.notifications;
                const view =
                  latest && describeNotice(latest, row.variant.stock, now);
                return (
                  <tr key={row.id} className="align-top">
                    <td>
                      <p className="font-medium">{row.variant.product.name}</p>
                      <p className="text-[var(--admin-muted)]">
                        {row.variant.size} / {row.variant.color}
                        {typeof row.variant.stock === "number" &&
                          ` · ${row.variant.stock} en stock`}
                      </p>
                    </td>
                    <td className="break-all">{row.email}</td>
                    <td className="whitespace-nowrap" suppressHydrationWarning>
                      {row.createdAt ? formatRestockDate(row.createdAt) : "—"}
                    </td>
                    <td>
                      <AdminBadge
                        tone={subscriptionTones[row.status] ?? "neutral"}
                      >
                        {statusLabel(row.status)}
                      </AdminBadge>
                    </td>
                    <td className="space-y-2">
                      {!latest || !view ? (
                        <span className="text-[var(--admin-muted)]">
                          Sin avisos todavía
                        </span>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <AdminBadge
                              tone={noticeTones[view.tone]}
                              icon={noticeIcons[view.tone]}
                            >
                              {view.label}
                            </AdminBadge>
                            {latest.retry && latest.id && (
                              <AdminButton
                                type="button"
                                variant={
                                  latest.retry === "needs-confirmation"
                                    ? "danger"
                                    : "secondary"
                                }
                                size="sm"
                                iconOnly
                                icon={RotateCw}
                                disabled={loading || anyBusy}
                                pending={!!busy[latest.id]}
                                aria-label={`Reintentar aviso para ${row.email}`}
                                onClick={() => void retry(latest, row.email)}
                              />
                            )}
                          </div>
                          {view.detail && (
                            <p className="text-xs text-[var(--admin-muted)]">
                              {view.detail}
                            </p>
                          )}
                          {older.length > 0 && (
                            <p className="text-xs text-[var(--admin-muted)]">
                              {older.length === 1
                                ? "1 aviso anterior"
                                : `${older.length} avisos anteriores`}
                            </p>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <AdminPagination
        label="Paginación de reposición"
        status={`Página ${filters.page}${listing.pages ? ` de ${listing.pages}` : ""}${
          listing.total !== null
            ? ` · ${listing.total} ${listing.total === 1 ? "suscripción" : "suscripciones"}`
            : ""
        }`}
        prevDisabled={loading || filters.page === 1}
        nextDisabled={loading || !!error || !hasNextPage(listing)}
        onPrev={() => apply({ ...filters, page: filters.page - 1 })}
        onNext={() => apply({ ...filters, page: filters.page + 1 })}
      />
    </main>
  );
}
