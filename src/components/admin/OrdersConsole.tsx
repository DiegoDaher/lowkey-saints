"use client";
import { AdminLoading } from "./AdminFeedback";
import AdminButton from "./AdminButton";
import Spinner from "@/components/ui/Spinner";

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

const colors: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "bg-amber-100 text-amber-950",
  CONFIRMED: "bg-blue-100 text-blue-950",
  SHIPPED: "bg-green-100 text-green-950",
  CANCELLED: "bg-red-100 text-red-950",
};
const actions: Record<OrderAction, string> = {
  CONFIRMED: "Confirmar pago",
  SHIPPED: "Marcar enviado",
  CANCELLED: "Cancelar",
};
const origins = {
  CHECKOUT: "Compra",
  MANUAL: "Manual",
  EXPIRATION: "Expiración automática",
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
    if (
      pending.current.has(order.id) ||
      !window.confirm(`${actions[status]} — pedido #${order.orderNumber}?`)
    )
      return;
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
      <Link prefetch={false} href="/140210" className="underline">
        Volver a administración
      </Link>
      <h1 className="font-display text-4xl">Pedidos</h1>
      <p>
        Fechas en horario de Ciudad de México. Actualización automática cada 30
        segundos.
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="order-status">Estado</label>
          <select
            id="order-status"
            disabled={saving || loading}
            className="ml-3 border p-2"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
              setLoading(true);
            }}
          >
            <option value="">Todos</option>
            {Object.keys(colors).map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
        </div>
        <AdminButton
          className="shop-button"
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
        <p role="status">{notice}</p>
      )}
      {!loading && !error && orders.length === 0 && (
        <p>No hay pedidos en esta página.</p>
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
                )
              : [];
          const expired =
            order.status === "PENDING_PAYMENT" &&
            new Date(order.expiresAt).getTime() <= now;
          return (
            <section
              key={order.id}
              aria-label={`Pedido #${order.orderNumber}`}
              className="space-y-3 border p-5"
            >
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-xl">#{order.orderNumber}</h2>
                <span
                  className={`rounded-full px-3 py-1 text-sm ${colors[order.status]}`}
                >
                  {statusLabel(order.status)}
                </span>
                {expired && <span>Reserva vencida</span>}
              </div>
              <p>
                {order.clientName} · {order.clientPhone}
              </p>
              <ul>
                {order.items.map((item, index) => (
                  <li key={index}>
                    {item.quantity} × {item.productName} / {item.size} /{" "}
                    {item.color} · $ {item.price}
                  </li>
                ))}
              </ul>
              <p>Total $ {order.totalAmount} MXN</p>
              <p suppressHydrationWarning>
                Creado: {date(order.createdAt)} · Vencimiento de reserva:{" "}
                {date(order.expiresAt)}
              </p>
              <div className="flex flex-wrap gap-3">
                {availableActions
                  .filter((action) => !(action === "CONFIRMED" && expired))
                  .map((action) => (
                    <AdminButton
                      key={action}
                      className="shop-button"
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
              <details
                onToggle={(e) => {
                  const open = e.currentTarget.open;
                  setExpanded((value) => ({ ...value, [order.id]: open }));
                }}
              >
                <summary className="cursor-pointer underline">
                  Historial
                </summary>
                {expanded[order.id] && (
                  <History orderId={order.id} revision={revision} />
                )}
              </details>
            </section>
          );
        })}
      </div>
      <nav
        className="flex items-center gap-4"
        aria-label="Paginación de pedidos"
      >
        <AdminButton
          disabled={page === 1 || loading || saving}
          onClick={() => {
            setPage((v) => v - 1);
            setLoading(true);
          }}
        >
          Anterior
        </AdminButton>
        <span>Página {page}</span>
        <AdminButton
          disabled={orders.length < 50 || loading || saving}
          onClick={() => {
            setPage((v) => v + 1);
            setLoading(true);
          }}
        >
          Siguiente
        </AdminButton>
      </nav>
    </main>
  );
}
