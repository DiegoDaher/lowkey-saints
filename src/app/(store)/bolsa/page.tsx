"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useCart } from "@/components/shop/CartProvider";
import CartSuggestions from "@/components/shop/CartSuggestions";
import CartItemRow from "@/modules/orders/ui/components/CartItemRow";
import HoldNotice from "@/modules/orders/ui/components/HoldNotice";
import OrderForm from "@/modules/orders/ui/components/OrderForm";
import OrderReceiptCard from "@/modules/orders/ui/components/OrderReceiptCard";
import RemovedNotice from "@/modules/orders/ui/components/RemovedNotice";
import {
  clearLastOrder,
  isCheckoutUrl,
  isOrderExpired,
  saveLastOrder,
  useLastOrder,
} from "@/modules/orders/ui/last-order";
import StoreAction from "@/components/ui/StoreAction";
import { HoodieThinIcon } from "@/components/icons/PhosphorThin";
import { CATALOG_PATH } from "@/lib/catalog-url";

export default function Bag() {
  const { items, heldAt, subtotalCents, setQuantity, remove, clear } =
    useCart();
  const [busy, setBusy] = useState(false);
  const receipt = useLastOrder();

  // A receipt is useful only while the hold lasts.
  useEffect(() => {
    if (receipt && isOrderExpired(receipt, Date.now())) clearLastOrder();
  }, [receipt]);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8 space-y-3 sm:mb-10">
        <p className="store-eyebrow">Tu selección</p>
        <h1 className="font-display text-4xl font-bold uppercase sm:text-5xl">
          Tu bolsa
        </h1>
      </header>

      {items.length ? (
        <>
          {receipt && (
            <p className="store-order-banner mb-6" role="status">
              Tu pedido #{receipt.orderNumber} sigue apartado.{" "}
              {isCheckoutUrl(receipt.checkoutUrl) ? (
                <a
                  className="store-link font-semibold"
                  href={receipt.checkoutUrl}
                >
                  Pagar ahora
                </a>
              ) : (
                <a
                  className="store-link font-semibold"
                  href={receipt.whatsappUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  Continuar en WhatsApp
                </a>
              )}
            </p>
          )}
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-12">
            <section aria-label="Artículos" className="min-w-0 space-y-4">
              <RemovedNotice />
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
                href={CATALOG_PATH}
                className="store-link inline-flex min-h-11 items-center text-sm font-medium"
              >
                ← Seguir comprando
              </Link>
              <CartSuggestions
                className="border-line border-t pt-8"
                excludeSlugs={items.map((i) => i.slug)}
                gridClassName="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5"
                limit={4}
                title="Completa el look"
              />
            </section>

            <aside className="lg:sticky lg:top-28 lg:self-start">
              <OrderForm
                items={items}
                onBusyChange={setBusy}
                onCreated={(created) => {
                  saveLastOrder(created);
                  clear();
                  if (isCheckoutUrl(created.checkoutUrl))
                    window.location.assign(created.checkoutUrl);
                  else window.scrollTo({ top: 0 });
                }}
                subtotalCents={subtotalCents}
              />
            </aside>
          </div>
        </>
      ) : receipt ? (
        <OrderReceiptCard onDismiss={clearLastOrder} receipt={receipt} />
      ) : (
        <>
          <RemovedNotice />
          <section className="flex flex-col items-center gap-4 py-12 text-center sm:py-16">
            <HoodieThinIcon className="text-muted opacity-50" size={64} />
            <p className="font-display text-3xl font-bold uppercase">
              Tu bolsa está vacía.
            </p>
            <p className="text-muted max-w-sm text-sm leading-6">
              Explora la colección y agrega tus piezas favoritas. Te las
              apartamos al crear tu pedido.
            </p>
            <StoreAction href={CATALOG_PATH}>Ver colección</StoreAction>
          </section>
          <CartSuggestions
            className="border-line border-t pt-8"
            gridClassName="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5"
            limit={4}
            title="Te puede gustar"
          />
        </>
      )}
    </main>
  );
}
