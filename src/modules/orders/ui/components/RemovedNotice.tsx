"use client";

import { Undo2, X } from "lucide-react";
import { useEffect } from "react";
import { useCart } from "@/components/shop/CartProvider";

/** Cuánto tiempo se ofrece «Deshacer» tras quitar una pieza. */
export const UNDO_MS = 8000;

/** Aviso tras quitar una pieza de la bolsa, con opción de deshacer. */
export default function RemovedNotice() {
  const { lastRemoved, undoRemove, dismissRemoved } = useCart();

  useEffect(() => {
    if (!lastRemoved) return;
    const timer = window.setTimeout(dismissRemoved, UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [lastRemoved, dismissRemoved]);

  return (
    <div aria-live="polite" role="status">
      {lastRemoved && (
        <div className="store-removed-notice">
          <p className="min-w-0 flex-1 text-sm">
            Quitaste{" "}
            <strong className="font-semibold">{lastRemoved.name}</strong>{" "}
            <span className="text-muted">
              ({lastRemoved.size} / {lastRemoved.color})
            </span>
          </p>
          <button
            className="store-link inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold"
            onClick={undoRemove}
            type="button"
          >
            <Undo2 aria-hidden="true" size={16} />
            Deshacer
          </button>
          <button
            aria-label="Cerrar aviso"
            className="store-icon flex size-9 shrink-0 items-center justify-center"
            onClick={dismissRemoved}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
