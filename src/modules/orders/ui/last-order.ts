"use client";

import { useSyncExternalStore } from "react";
import type { OrderReceipt } from "../../../../supabase/functions/_shared/contracts";

/**
 * Último pedido creado en este navegador. Se guarda para que el recibo y el
 * enlace de WhatsApp no se pierdan si se recarga o se cierra la pestaña. Se
 * descarta cuando vence el apartado.
 */
export const LAST_ORDER_KEY = "lowkey-last-order";
const EVENT = "lowkey-last-order";

let raw: string | null = null;
let cached: OrderReceipt | null = null;

function isReceipt(value: unknown): value is OrderReceipt {
  const r = value as OrderReceipt;
  return (
    !!r &&
    typeof r.orderNumber === "number" &&
    typeof r.status === "string" &&
    typeof r.totalAmount === "string" &&
    typeof r.expiresAt === "string" &&
    typeof r.whatsappUrl === "string" &&
    /^https:\/\/wa\.me\//.test(r.whatsappUrl) &&
    (r.checkoutUrl === undefined || isCheckoutUrl(r.checkoutUrl))
  );
}

/** Solo se redirige a Stripe Checkout, nunca a una URL arbitraria guardada. */
export function isCheckoutUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^https:\/\/checkout\.stripe\.com\//.test(value)
  );
}

function snapshot(): OrderReceipt | null {
  const next = localStorage.getItem(LAST_ORDER_KEY);
  if (next !== raw) {
    raw = next;
    try {
      const parsed = JSON.parse(next ?? "null");
      cached = isReceipt(parsed) ? parsed : null;
    } catch {
      cached = null;
    }
  }
  return cached;
}

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(EVENT, notify);
  };
}

export function saveLastOrder(receipt: OrderReceipt) {
  localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(receipt));
  window.dispatchEvent(new Event(EVENT));
}

export function clearLastOrder() {
  localStorage.removeItem(LAST_ORDER_KEY);
  window.dispatchEvent(new Event(EVENT));
}

export function isOrderExpired(receipt: OrderReceipt, now: number) {
  const expires = Date.parse(receipt.expiresAt);
  return !Number.isFinite(expires) || expires <= now;
}

export function useLastOrder(): OrderReceipt | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}
