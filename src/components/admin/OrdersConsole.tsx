"use client";
import { AdminLoading } from "./AdminFeedback";
import AdminButton from "./AdminButton";
import AdminBadge, { type AdminBadgeTone } from "./AdminBadge";
import AdminEmptyState from "./AdminEmptyState";
import AdminPagination from "./AdminPagination";
import { useConfirm, type ConfirmOptions } from "./ConfirmDialog";
import Spinner from "@/components/ui/Spinner";
import {
  ArrowLeft,
  Ban,
  BadgeCheck,
  ChevronDown,
  Clock,
  History as HistoryIcon,
  CreditCard,
  Inbox,
  Mail,
  Phone,
  RotateCw,
  Truck,
  User,
  type LucideIcon,
} from "lucide-react";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { statusLabel } from "@/lib/status-label";
import {
  availableOrderActions,
  orderStatuses,
} from "../../../supabase/functions/_shared/orders/domain/OrderStateValidator";
import type {
  AdminOrder,
  OrderAction,
  OrderStatus,
  OrderHistoryEntry,
} from "../../../supabase/functions/_shared/contracts";
import type { Initial } from "./initial-data";

const tones: Record<OrderStatus, AdminBadgeTone> = {
  PENDING_PAYMENT: "warning",
  CONFIRMED: "info",
  SHIPPED: "success",
  CANCELLED: "danger",
};
const actions: Record<OrderAction, string> = {
  CONFIRMED: "Confirmar pago",
  SHIPPED: "Marcar enviado",
  CANCELLED: "Cancelar",
};
const actionIcons: Record<OrderAction, LucideIcon> = {
  CONFIRMED: BadgeCheck,
  SHIPPED: Truck,
  CANCELLED: Ban,
};
const confirmations: Record<
  OrderAction,
  (order: AdminOrder) => ConfirmOptions
> = {
  CONFIRMED: (o) => ({
    title: `¿Confirmar el pago del pedido #${o.orderNumber}?`,
    description: `Total: $ ${o.totalAmount} MXN. La reserva de stock pasa a definitiva.`,
    confirmLabel: "Confirmar pago",
  }),
  SHIPPED: (o) => ({
    title: `¿Marcar el pedido #${o.orderNumber} como enviado?`,
    description: "Este cambio no se puede deshacer.",
    confirmLabel: "Marcar enviado",
  }),
  CANCELLED: (o) => ({
    title: `¿Cancelar el pedido #${o.orderNumber}?`,
    description:
      "Las prendas reservadas vuelven al inventario. Este cambio no se puede deshacer.",
    confirmLabel: "Cancelar pedido",
    cancelLabel: "Volver",
    tone: "danger",
  }),
};
const origins = {
  CHECKOUT: "Compra",
  MANUAL: "Manual",
  EXPIRATION: "Expiración automática",
  PAYMENT: "Pago en línea (Stripe)",
};
const paymentBadges: Record<
  AdminOrder["paymentStatus"],
  { tone: AdminBadgeTone; label: string } | null
> = {
  UNPAID: null,
  AWAITING_TRANSFER: { tone: "warning", label: "Esperando SPEI" },
  PAID: { tone: "success", label: "Pagado en línea" },
  FAILED: { tone: "danger", label: "Pago fallido" },
  PAID_AFTER_EXPIRY: {
    tone: "danger",
    label: "Pagó después de cancelar: reembolsar o reactivar",
  },
};
const date = (value: string) =>
  new Date(value).toLocaleString("es-MX", { timeZone: "America/Mexico_City" });

async function call<T>(path: string, options: RequestInit = {}) {
  const { data } = await supabaseBrowser().auth.getSession();
  try {
    if (!data.session) throw new ApiError(401, "Inicia sesión de nuevo");
    return await api<T>(path, options, data.session.access_token);
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) {
      window.dispatchEvent(new Event("admin-access-lost"));
      window.location.replace(
        error.status === 401 ? "/401" : "/140210/sin-acceso"
      );
    }
    throw error;
  }
}

function History({ orderId, revision }: { orderId: string; revision: number }) {
  const [entries, setEntries] = useState<OrderHistoryEntry[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void call<OrderHistoryEntry[]>(`/admin/orders/${orderId}/history`, {
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted) {
          setEntries(value);
          setError("");
        }
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [orderId, revision]);
  return (
    <div className="space-y-2 pt-3">
      {error && <p role="alert">{error}</p>}
      {!entries && !error && <Spinner label="Cargando historial…" />}
      {entries && !entries.some((entry) => entry.source === "CHECKOUT") && (
        <p>
          Historial previo no disponible. Este pedido puede tener un historial
          incompleto.
        </p>
      )}
      <ol className="space-y-2">
        {entries?.map((entry) => (
          <li key={entry.id}>
            <time dateTime={entry.createdAt}>{date(entry.createdAt)}</time>
            {" · "}
            {entry.fromStatus
              ? `${statusLabel(entry.fromStatus)} → `
              : "Creación → "}
            {statusLabel(entry.toStatus)} · {origins[entry.source]}
            {entry.actorId && (
              <span className="break-all"> · Operador: {entry.actorId}</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function OrdersConsole({
  initialOrders,
}: {
  initialOrders?: Initial<AdminOrder[]>;
}) {
  const [accessLost, setAccessLost] = useState(false);
  useEffect(() => {
    const clear = () => setAccessLost(true);
    window.addEventListener("admin-access-lost", clear);
    return () => window.removeEventListener("admin-access-lost", clear);
  }, []);
  const [orders, setOrders] = useState<AdminOrder[]>(initialOrders?.data ?? []);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!initialOrders?.data);
  const [error, setError] = useState("");
  // The server loaded page 1 without a filter; skip that first fetch only.
  const seeded = useRef(initialOrders?.data ? "1|" : null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(0);
  const saving = Object.values(busy).some(Boolean);
  const request = useRef<AbortController | null>(null);
  const pending = useRef(new Set<string>());
  const confirm = useConfirm();

  const refreshing = useRef(false);
  const lastRefresh = useRef(0);
  const load = useCallback(
    async (background = false) => {
      if (
        background &&
        (refreshing.current || Date.now() - lastRefresh.current < 1500)
      )
        return;
      refreshing.current = true;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setLoading(true);
      try {
        const value = await call<AdminOrder[]>(
          `/admin/orders?page=${page}${filter ? `&status=${filter}` : ""}`,
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        setOrders(value);
        setError("");
        setRevision((v) => v + 1);
        setNow(Date.now());
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          refreshing.current = false;
          lastRefresh.current = Date.now();
        }
      }
    },
    [page, filter]
  );

  useEffect(() => {
    if (seeded.current === `${page}|${filter}`) {
      // Seeded by the server: only start the clock for expiry labels.
      void Promise.resolve().then(() => setNow(Date.now()));
    } else {
      seeded.current = null;
      // Fetches external data; defer the loading update to the async task.
      void Promise.resolve().then(() => load());
    }
    const refresh = () => {
      if (document.visibilityState === "visible" && pending.current.size === 0)
        void load(true);
    };
    const poll = window.setInterval(refresh, 30_000);
    const tick = window.setInterval(() => setNow(Date.now()), 1_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      request.current?.abort();
      window.clearInterval(poll);
      window.clearInterval(tick);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, page, filter]);

  async function transition(order: AdminOrder, status: OrderAction) {
    if (pending.current.has(order.id)) return;
    if (!(await confirm(confirmations[status](order)))) return;
    if (pending.current.has(order.id)) return;
    pending.current.add(order.id);
    setBusy((value) => ({ ...value, [order.id]: true }));
    setNotice("");
    setError("");
    request.current?.abort();
    try {
      await call<AdminOrder>(`/admin/orders/${order.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await load();
      setNotice(`Pedido #${order.orderNumber}: ${statusLabel(status)}.`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        await load();
        setNotice(`${e.message}. Se actualizaron los pedidos.`);
      } else setError((e as Error).message);
    } finally {
      pending.current.delete(order.id);
      setBusy((value) => ({ ...value, [order.id]: false }));
      setLoading(false);
    }
  }

  if (accessLost)
    return <p role="alert">Tu acceso cambió. Verificando permisos…</p>;
  return (
    <main className="admin-form mx-auto w-full max-w-7xl space-y-6 p-6 md:p-10">
      <Link
        prefetch={false}
        href="/140210"
        className="inline-flex min-h-10 items-center gap-1.5 text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
      >
        <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.75} />
        Volver a administración
      </Link>
      <div>
        <h1 className="font-display text-4xl">Pedidos</h1>
        <p className="mt-2 text-[var(--admin-muted)]">
          Fechas en horario de Ciudad de México. Actualización automática cada
          30 segundos.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48">
          <label htmlFor="order-status">Estado</label>
          <select
            id="order-status"
            disabled={saving || loading}
            className="block w-full"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
              setLoading(true);
            }}
          >
            <option value="">Todos</option>
            {Object.keys(tones).map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
        </div>
        <AdminButton
          icon={RotateCw}
          disabled={loading || saving}
          onClick={() => void load()}
        >
          Actualizar
        </AdminButton>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <AdminLoading
          initial={!orders.length}
          label={orders.length ? "Actualizando pedidos…" : "Cargando pedidos…"}
        />
      ) : (
        notice && <p role="status">{notice}</p>
      )}
      {!loading && !error && orders.length === 0 && (
        <AdminEmptyState icon={Inbox} title="No hay pedidos en esta página.">
          Cambia el filtro de estado o vuelve a la página anterior.
        </AdminEmptyState>
      )}
      <div className="space-y-4" aria-busy={loading}>
        {orders.map((order) => {
          const availableActions = Array.isArray(order.availableActions)
            ? order.availableActions.filter((action) =>
                Object.hasOwn(actions, action)
              )
            : orderStatuses.includes(order.status)
              ? availableOrderActions(
                  order.status,
                  new Date(order.expiresAt),
                  new Date(now)
                ).filter(
                  // Stripe orders are confirmed only by their payment.
                  (a) => a !== "CONFIRMED" || order.paymentMethod !== "STRIPE"
                )
              : [];
          const payment =
            order.paymentMethod === "STRIPE"
              ? paymentBadges[order.paymentStatus]
              : null;
          const expired =
            order.status === "PENDING_PAYMENT" &&
            new Date(order.expiresAt).getTime() <= now;
          return (
            <section
              key={order.id}
              aria-label={`Pedido #${order.orderNumber}`}
              className="admin-card"
            >
              <div className="admin-card__header">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="admin-card__title text-lg">
                    #{order.orderNumber}
                  </h2>
                  <AdminBadge tone={tones[order.status]}>
                    {statusLabel(order.status)}
                  </AdminBadge>
                  {expired && (
                    <AdminBadge tone="danger" icon={Clock}>
                      Reserva vencida
                    </AdminBadge>
                  )}
                  {order.paymentMethod === "STRIPE" && (
                    <AdminBadge
                      tone={payment?.tone ?? "neutral"}
                      icon={CreditCard}
                    >
                      {payment?.label ?? "Stripe · sin pagar"}
                    </AdminBadge>
                  )}
                </div>
                <p className="text-lg font-semibold tabular-nums">
                  Total $ {order.totalAmount} MXN
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <div className="space-y-1.5">
                  <p className="flex items-center gap-2">
                    <User
                      aria-hidden="true"
                      size={15}
                      strokeWidth={1.75}
                      className="text-[var(--admin-muted)]"
                    />
                    {order.clientName}
                  </p>
                  <p className="flex items-center gap-2">
                    <Phone
                      aria-hidden="true"
                      size={15}
                      strokeWidth={1.75}
                      className="text-[var(--admin-muted)]"
                    />
                    <a
                      className="underline-offset-2 hover:underline"
                      href={`tel:${order.clientPhone}`}
                    >
                      {order.clientPhone}
                    </a>
                  </p>
                  {order.clientEmail && (
                    <p className="flex items-center gap-2">
                      <Mail
                        aria-hidden="true"
                        size={15}
                        strokeWidth={1.75}
                        className="text-[var(--admin-muted)]"
                      />
                      <a
                        className="underline-offset-2 hover:underline"
                        href={`mailto:${order.clientEmail}`}
                      >
                        {order.clientEmail}
                      </a>
                    </p>
                  )}
                  <p
                    suppressHydrationWarning
                    className="admin-card__meta flex items-start gap-2"
                  >
                    <Clock
                      aria-hidden="true"
                      size={15}
                      strokeWidth={1.75}
                      className="mt-0.5 shrink-0"
                    />
                    <span>
                      Creado: {date(order.createdAt)} · Vencimiento de reserva:{" "}
                      {date(order.expiresAt)}
                    </span>
                  </p>
                </div>
                <ul className="divide-y divide-[#ebece7] rounded-lg border border-[#ebece7]">
                  {order.items.map((item, index) => (
                    <li
                      key={index}
                      className="flex items-baseline justify-between gap-3 px-3 py-2"
                    >
                      <span>
                        {item.quantity} × {item.productName} / {item.size} /{" "}
                        {item.color}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        $ {item.price}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              {(availableActions.length > 0 || busy[order.id]) && (
                <div className="admin-card__footer">
                  {availableActions
                    .filter((action) => !(action === "CONFIRMED" && expired))
                    .sort(
                      (a, b) =>
                        Number(a === "CANCELLED") - Number(b === "CANCELLED")
                    )
                    .map((action) => (
                      <AdminButton
                        key={action}
                        icon={actionIcons[action]}
                        className={action === "CANCELLED" ? "sm:ml-auto" : ""}
                        disabled={busy[order.id] || loading}
                        pending={busy[order.id]}
                        variant={action === "CANCELLED" ? "danger" : "primary"}
                        onClick={() => void transition(order, action)}
                      >
                        {actions[action]}
                      </AdminButton>
                    ))}
                  {busy[order.id] && <Spinner label="Guardando…" />}
                </div>
              )}
              <details
                className="group"
                onToggle={(e) => {
                  const open = e.currentTarget.open;
                  setExpanded((value) => ({ ...value, [order.id]: open }));
                }}
              >
                <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 font-medium text-[var(--admin-muted)] hover:text-[var(--admin-ink)] [&::-webkit-details-marker]:hidden">
                  <HistoryIcon
                    aria-hidden="true"
                    size={15}
                    strokeWidth={1.75}
                  />
                  Historial
                  <ChevronDown
                    aria-hidden="true"
                    size={15}
                    strokeWidth={1.75}
                    className="transition-transform group-open:rotate-180"
                  />
                </summary>
                {expanded[order.id] && (
                  <History orderId={order.id} revision={revision} />
                )}
              </details>
            </section>
          );
        })}
      </div>
      <AdminPagination
        label="Paginación de pedidos"
        status={`Página ${page}`}
        prevDisabled={page === 1 || loading || saving}
        nextDisabled={orders.length < 50 || loading || saving}
        onPrev={() => {
          setPage((v) => v - 1);
          setLoading(true);
        }}
        onNext={() => {
          setPage((v) => v + 1);
          setLoading(true);
        }}
      />
    </main>
  );
}
