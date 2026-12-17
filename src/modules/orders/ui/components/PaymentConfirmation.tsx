"use client";

import { useEffect, useState, type ReactNode } from "react";
import Spinner from "@/components/ui/Spinner";
import StoreAction from "@/components/ui/StoreAction";
import { api } from "@/lib/api";
import { formatPrice } from "@/lib/format-price";
import { CATALOG_PATH } from "@/lib/catalog-url";
import { clearLastOrder, useLastOrder } from "@/modules/orders/ui/last-order";
import type { PublicOrderStatus } from "../../../../../supabase/functions/_shared/contracts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Stripe's webhook usually lands in seconds; poll a little while it does. */
const POLL_MS = 3000;
const MAX_POLLS = 20;

type View =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "order"; order: PublicOrderStatus; settled: boolean };

/** Estado del pedido al volver de Stripe Checkout. */
export default function PaymentConfirmation({ orderId }: { orderId: string }) {
  const valid = UUID.test(orderId);
  const [view, setView] = useState<View>(
    valid ? { kind: "loading" } : { kind: "error" }
  );
  const receipt = useLastOrder();

  useEffect(() => {
    if (!valid) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(attempt: number) {
      try {
        const order = await api<PublicOrderStatus>("/orders/" + orderId);
        if (stop) return;
        // Pending card payments settle within seconds; SPEI waits for the bank.
        const settled =
          order.status !== "PENDING_PAYMENT" ||
          order.paymentStatus === "AWAITING_TRANSFER" ||
          attempt >= MAX_POLLS;
        setView({ kind: "order", order, settled });
        if (!settled) timer = setTimeout(() => poll(attempt + 1), POLL_MS);
      } catch {
        if (!stop) setView({ kind: "error" });
      }
    }
    poll(1);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [orderId, valid]);

  // Once paid, the "pay now" receipt for this order is no longer needed.
  const paid = view.kind === "order" && view.order.paymentStatus === "PAID";
  useEffect(() => {
    if (paid && receipt?.id === orderId) clearLastOrder();
  }, [paid, receipt, orderId]);

  if (view.kind === "loading") return <Spinner label="Revisando tu pago…" />;
  if (view.kind === "error")
    return (
      <section className="store-panel max-w-2xl space-y-4 p-5 sm:p-8">
        <h1 className="font-display text-3xl font-bold uppercase">
          No encontramos tu pedido
        </h1>
        <p className="text-muted text-sm leading-6">
          Si ya pagaste, no te preocupes: te confirmamos por correo. Para
          cualquier duda escríbenos por WhatsApp.
        </p>
        <StoreAction href={CATALOG_PATH}>Seguir comprando</StoreAction>
      </section>
    );

  const { order, settled } = view;
  const total = formatPrice(Number(order.totalAmount));
  let title: string;
  let body: ReactNode;
  if (order.paymentStatus === "PAID" && order.status !== "CANCELLED") {
    title = "¡Pago recibido!";
    body = (
      <p>
        Tu pedido #{order.orderNumber} por {total} está confirmado. Te
        escribimos por WhatsApp para coordinar la entrega.
      </p>
    );
  } else if (order.status === "CANCELLED") {
    title = "Pedido cancelado";
    body = (
      <p>
        El pedido #{order.orderNumber} venció o el pago no se completó, así que
        liberamos tus piezas. Si se te hizo un cargo, escríbenos por WhatsApp.
      </p>
    );
  } else if (order.paymentStatus === "AWAITING_TRANSFER") {
    title = "Esperando tu transferencia";
    body = (
      <>
        <p>
          Haz la transferencia SPEI de {total} a la CLABE que te dio Stripe
          (también te llegó por correo). La confirmamos automáticamente en
          cuanto llegue.
        </p>
        <p>
          Tu pedido #{order.orderNumber} está apartado hasta el{" "}
          {new Intl.DateTimeFormat("es-MX", {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(order.expiresAt))}
          .
        </p>
      </>
    );
  } else {
    title = settled ? "Seguimos esperando tu pago" : "Confirmando tu pago…";
    body = (
      <p>
        {settled
          ? "Aún no recibimos la confirmación de Stripe. Si ya pagaste, te avisamos en cuanto llegue; puedes cerrar esta página."
          : "Esto tarda solo unos segundos."}
      </p>
    );
  }

  return (
    <section
      aria-live="polite"
      className="store-panel store-receipt max-w-2xl space-y-5 p-5 sm:p-8"
    >
      <p className="store-eyebrow">Pedido #{order.orderNumber}</p>
      <h1 className="font-display text-3xl font-bold uppercase">{title}</h1>
      <div className="text-muted space-y-3 text-sm leading-6">{body}</div>
      {!settled && <Spinner announce={false} label="Actualizando…" />}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {order.paymentStatus === "AWAITING_TRANSFER" &&
          order.paymentInstructionsUrl?.startsWith("https://") && (
            <StoreAction
              href={order.paymentInstructionsUrl}
              rel="noreferrer"
              target="_blank"
            >
              Ver datos para transferir
            </StoreAction>
          )}
        <StoreAction href={CATALOG_PATH} variant="secondary">
          Seguir comprando
        </StoreAction>
      </div>
    </section>
  );
}
