"use client";

import { CreditCard, MessageCircle } from "lucide-react";
import { isCheckoutUrl } from "@/modules/orders/ui/last-order";
import StoreAction from "@/components/ui/StoreAction";
import { formatPrice } from "@/lib/format-price";
import { statusLabel } from "@/lib/status-label";
import { CATALOG_PATH } from "@/lib/catalog-url";
import type { OrderReceipt } from "../../../../../supabase/functions/_shared/contracts";

const dateTime = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** Recibo tras crear el pedido. Sobrevive a recargas (`last-order.ts`). */
export default function OrderReceiptCard({
  receipt,
  onDismiss,
}: {
  receipt: OrderReceipt;
  onDismiss: () => void;
}) {
  const online =
    receipt.status === "PENDING_PAYMENT" && isCheckoutUrl(receipt.checkoutUrl);
  return (
    <section className="store-panel store-receipt max-w-2xl space-y-5 p-5 sm:p-8">
      <p className="store-eyebrow">¡Listo! Tu pedido está apartado</p>
      <h2 className="font-display text-3xl font-bold uppercase">
        Pedido #{receipt.orderNumber} · {statusLabel(receipt.status)}
      </h2>
      <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
        <dt className="text-muted">Total confirmado</dt>
        <dd className="font-semibold tabular-nums">
          {formatPrice(Number(receipt.totalAmount))}
        </dd>
        <dt className="text-muted">Reservado hasta</dt>
        <dd>{dateTime.format(new Date(receipt.expiresAt))}</dd>
      </dl>
      {online ? (
        <ol className="text-muted space-y-1 text-sm leading-6">
          <li>
            <strong className="text-ink font-semibold">1. Paga en línea</strong>{" "}
            con tarjeta o transferencia SPEI antes de que venza el apartado.
          </li>
          <li>2. Te confirmamos el pedido en cuanto Stripe recibe el pago.</li>
          <li>3. Coordinamos la entrega por WhatsApp.</li>
        </ol>
      ) : (
        <ol className="text-muted space-y-1 text-sm leading-6">
          <li>
            <strong className="text-ink font-semibold">1. Escríbenos</strong>{" "}
            por WhatsApp con tu número de pedido.
          </li>
          <li>2. Confirmamos el pago contigo.</li>
          <li>3. Recoges en el punto, día y hora que acordemos.</li>
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {online && (
          <StoreAction href={receipt.checkoutUrl}>
            <span className="inline-flex items-center gap-2">
              <CreditCard aria-hidden="true" size={17} />
              Pagar ahora
            </span>
          </StoreAction>
        )}
        <StoreAction
          href={receipt.whatsappUrl}
          rel="noreferrer"
          target="_blank"
          variant={online ? "secondary" : undefined}
        >
          <span className="inline-flex items-center gap-2">
            <MessageCircle aria-hidden="true" size={17} />
            {online ? "Dudas por WhatsApp" : "Continuar en WhatsApp"}
          </span>
        </StoreAction>
        <StoreAction href={CATALOG_PATH} variant="secondary">
          Seguir comprando
        </StoreAction>
      </div>
      <p className="text-muted text-xs leading-5">
        Guardamos este recibo en este dispositivo hasta que venza el apartado.{" "}
        <button
          className="store-link text-ink font-medium"
          onClick={onDismiss}
          type="button"
        >
          Ocultar recibo
        </button>
      </p>
    </section>
  );
}
