"use client";

import { MessageCircle } from "lucide-react";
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
      <ol className="text-muted space-y-1 text-sm leading-6">
        <li>
          <strong className="text-ink font-semibold">1. Escríbenos</strong> por
          WhatsApp con tu número de pedido.
        </li>
        <li>2. Confirmamos el pago contigo.</li>
        <li>3. Recoges en el punto, día y hora que acordemos.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <StoreAction
          href={receipt.whatsappUrl}
          rel="noreferrer"
          target="_blank"
        >
          <span className="inline-flex items-center gap-2">
            <MessageCircle aria-hidden="true" size={17} />
            Continuar en WhatsApp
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
