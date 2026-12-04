"use client";
import Spinner from "@/components/ui/Spinner";
import { useState } from "react";
import { statusLabel } from "@/lib/status-label";
import Link from "next/link";
import { useCart } from "@/components/shop/CartProvider";
import { api } from "@/lib/api";
import { formatCents, formatPrice } from "@/lib/format-price";
import CartItemRow from "@/modules/orders/ui/components/CartItemRow";
import HoldNotice from "@/modules/orders/ui/components/HoldNotice";
import StoreAction from "@/components/ui/StoreAction";
import { HoodieThinIcon } from "@/components/icons/PhosphorThin";
import type { OrderReceipt } from "../../../../supabase/functions/_shared/contracts";

const fieldLabel = "text-xs font-semibold tracking-[0.1em] uppercase";
const fieldInput =
  "store-field mt-2 block w-full rounded-full border px-4 text-base sm:text-sm";

export default function Bag() {
  const { items, heldAt, subtotalCents, setQuantity, remove, clear } =
    useCart();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  const pieces = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8 space-y-3 sm:mb-10">
        <p className="store-eyebrow">Tu selección</p>
        <h1 className="font-display text-4xl font-bold uppercase sm:text-5xl">
          Tu bolsa
        </h1>
      </header>

      {receipt ? (
        <section className="store-panel store-receipt max-w-2xl space-y-4 p-5 sm:p-8">
          <h2 className="font-display text-3xl font-bold uppercase">
            Pedido #{receipt.orderNumber} · {statusLabel(receipt.status)}
          </h2>
          <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
            <dt className="text-muted">Total confirmado</dt>
            <dd className="font-semibold tabular-nums">
              {formatPrice(Number(receipt.totalAmount))}
            </dd>
            <dt className="text-muted">Reservado hasta</dt>
            <dd>{new Date(receipt.expiresAt).toLocaleString("es-MX")}</dd>
          </dl>
          <p className="text-muted text-sm leading-6">
            Escríbenos por WhatsApp para coordinar el pago y la entrega.
          </p>
          <StoreAction
            href={receipt.whatsappUrl}
            target="_blank"
            rel="noreferrer"
          >
            Continuar en WhatsApp
          </StoreAction>
        </section>
      ) : items.length ? (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-12">
          <section aria-label="Artículos" className="min-w-0 space-y-4">
            <HoldNotice heldAt={heldAt} />
            <ul
              aria-label="Artículos en tu bolsa"
              className="border-line border-y"
            >
              {items.map((i) => (
                <CartItemRow
                  key={i.variantId}
                  line={i}
                  disabled={busy}
                  onQuantity={(n) => setQuantity(i.variantId, n)}
                  onRemove={() => remove(i.variantId)}
                />
              ))}
            </ul>
            <Link
              href="/#catalogo"
              className="store-link inline-flex min-h-11 items-center text-sm font-medium"
            >
              ← Seguir comprando
            </Link>
          </section>

          <aside className="lg:sticky lg:top-28 lg:self-start">
            <form
              aria-labelledby="order-summary-title"
              className="border-line space-y-5 rounded-3xl border bg-[#fffcf7] p-5 shadow-[0_7px_28px_#63492b0d] sm:p-6"
              onSubmit={async (e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                setBusy(true);
                setError("");
                try {
                  const payload = {
                    clientName: data.get("name"),
                    clientPhone: data.get("phone"),
                    items: items.map(({ variantId, quantity }) => ({
                      variantId,
                      quantity,
                    })),
                  };
                  const signature = JSON.stringify(payload);
                  let pending;
                  try {
                    pending = JSON.parse(
                      localStorage.getItem("lowkey-pending-order") || "null"
                    );
                  } catch {}
                  if (!pending || pending.signature !== signature)
                    pending = { signature, key: crypto.randomUUID() };
                  localStorage.setItem(
                    "lowkey-pending-order",
                    JSON.stringify(pending)
                  );
                  const result = await api<OrderReceipt>("/orders", {
                    method: "POST",
                    body: JSON.stringify({
                      ...payload,
                      idempotencyKey: pending.key,
                    }),
                  });
                  setReceipt(result);
                  clear();
                  localStorage.removeItem("lowkey-pending-order");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <h2
                className="font-display text-2xl font-bold tracking-[0.04em] uppercase"
                id="order-summary-title"
              >
                Resumen
              </h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">
                    Subtotal ({pieces} {pieces === 1 ? "pieza" : "piezas"})
                  </dt>
                  <dd className="tabular-nums">{formatCents(subtotalCents)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">Entrega</dt>
                  <dd>Se coordina por WhatsApp</dd>
                </div>
                <div className="border-line flex justify-between gap-4 border-t pt-3 text-base">
                  <dt className="font-semibold">Total estimado</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatCents(subtotalCents)}
                  </dd>
                </div>
              </dl>
              <p className="text-muted text-xs leading-5">
                La disponibilidad y el precio se confirman al crear tu pedido.
              </p>
              <label className="block">
                <span className={fieldLabel}>Nombre</span>
                <input
                  autoComplete="name"
                  disabled={busy}
                  className={fieldInput}
                  name="name"
                  required
                  maxLength={100}
                />
              </label>
              <label className="block">
                <span className={fieldLabel}>Teléfono</span>
                <input
                  autoComplete="tel"
                  inputMode="tel"
                  disabled={busy}
                  className={fieldInput}
                  name="phone"
                  type="tel"
                  required
                  minLength={8}
                  maxLength={25}
                />
              </label>
              <p className="text-muted text-sm leading-6">
                Reservaremos tus piezas durante 24 horas. El pago y la entrega
                se coordinan por WhatsApp.
              </p>
              <StoreAction
                type="submit"
                disabled={busy}
                aria-busy={busy}
                className="w-full"
              >
                {busy ? (
                  <Spinner announce={false} label="Creando pedido…" />
                ) : (
                  "Crear pedido"
                )}
              </StoreAction>
              {error && (
                <p className="text-sale text-sm" role="alert">
                  {error}
                </p>
              )}
            </form>
          </aside>
        </div>
      ) : (
        <section className="flex flex-col items-center gap-4 py-12 text-center sm:py-16">
          <HoodieThinIcon className="text-muted opacity-50" size={64} />
          <p className="font-display text-3xl font-bold uppercase">
            Tu bolsa está vacía.
          </p>
          <p className="text-muted max-w-sm text-sm leading-6">
            Explora la colección y agrega tus piezas favoritas. Te las apartamos
            al crear tu pedido.
          </p>
          <StoreAction href="/#catalogo">Ver colección</StoreAction>
        </section>
      )}
    </main>
  );
}
