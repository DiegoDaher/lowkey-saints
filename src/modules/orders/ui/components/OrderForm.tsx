"use client";

import { useRef, useState, type FormEvent } from "react";
import Spinner from "@/components/ui/Spinner";
import StoreAction from "@/components/ui/StoreAction";
import { api, ApiError } from "@/lib/api";
import { formatCents } from "@/lib/format-price";
import type { CartLine } from "@/modules/orders/domain/cart";
import {
  formatPhoneInput,
  onlinePaymentsEnabled,
  orderErrorMessage,
  validateOrderForm,
  type OrderFormErrors,
  type OrderPaymentChoice,
} from "@/modules/orders/domain/order-form";
import type { OrderReceipt } from "../../../../../supabase/functions/_shared/contracts";

const PENDING_KEY = "lowkey-pending-order";
const fieldLabel = "block text-xs font-semibold tracking-[0.1em] uppercase";
const fieldInput =
  "store-field mt-2 block w-full rounded-full border px-4 text-base sm:text-sm";

interface OrderFormProps {
  items: CartLine[];
  subtotalCents: number;
  onBusyChange: (busy: boolean) => void;
  onCreated: (receipt: OrderReceipt) => void;
}

/** Resumen y formulario de `/bolsa`: valida, crea el pedido y reintenta seguro. */
export default function OrderForm({
  items,
  subtotalCents,
  onBusyChange,
  onCreated,
}: OrderFormProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [values, setValues] = useState({
    name: "",
    phone: "",
    email: "",
    paymentMethod: (onlinePaymentsEnabled
      ? "STRIPE"
      : "WHATSAPP") as OrderPaymentChoice,
  });
  const [errors, setErrors] = useState<OrderFormErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const online = values.paymentMethod === "STRIPE";
  const pieces = items.reduce((sum, item) => sum + item.quantity, 0);

  function change(
    field: "name" | "phone" | "email" | "paymentMethod",
    value: string
  ) {
    const next = {
      ...values,
      [field]: field === "phone" ? formatPhoneInput(value) : value,
    };
    setValues(next);
    // After the first attempt, errors update as the customer fixes them.
    if (submitted) setErrors(validateOrderForm(next));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    const found = validateOrderForm(values);
    setErrors(found);
    if (found.name) return nameRef.current?.focus();
    if (found.phone) return phoneRef.current?.focus();
    if (found.email) return emailRef.current?.focus();

    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      const payload = {
        clientName: values.name.trim(),
        clientPhone: values.phone.trim(),
        items: items.map(({ variantId, quantity }) => ({
          variantId,
          quantity,
        })),
        ...(online
          ? { paymentMethod: "STRIPE", clientEmail: values.email.trim() }
          : {}),
      };
      // Same payload, same key: a retry after a network error never creates
      // a second order.
      const signature = JSON.stringify(payload);
      let pending;
      try {
        pending = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
      } catch {}
      if (!pending || pending.signature !== signature)
        pending = { signature, key: crypto.randomUUID() };
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
      const receipt = await api<OrderReceipt>("/orders", {
        method: "POST",
        body: JSON.stringify({ ...payload, idempotencyKey: pending.key }),
      });
      localStorage.removeItem(PENDING_KEY);
      onCreated(receipt);
    } catch (e) {
      setError(
        orderErrorMessage(
          e instanceof ApiError ? e.status : undefined,
          (e as Error).message
        )
      );
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <form
      aria-labelledby="order-summary-title"
      className="border-line space-y-5 rounded-3xl border bg-[var(--store-surface)] p-5 shadow-[var(--store-card-shadow)] sm:p-6"
      noValidate
      onSubmit={submit}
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
          <dd>Sin costo en Durango</dd>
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

      <div>
        <label className={fieldLabel} htmlFor="order-name">
          Nombre
        </label>
        <input
          aria-describedby={errors.name ? "order-name-error" : undefined}
          aria-invalid={errors.name ? true : undefined}
          autoComplete="name"
          className={fieldInput}
          disabled={busy}
          id="order-name"
          maxLength={100}
          name="name"
          onBlur={() => submitted && setErrors(validateOrderForm(values))}
          onChange={(e) => change("name", e.target.value)}
          ref={nameRef}
          required
          value={values.name}
        />
        {errors.name && (
          <span className="store-field-error" id="order-name-error">
            {errors.name}
          </span>
        )}
      </div>
      <div>
        <label className={fieldLabel} htmlFor="order-phone">
          Teléfono (WhatsApp)
        </label>
        <input
          aria-describedby={
            errors.phone ? "order-phone-error" : "order-phone-hint"
          }
          aria-invalid={errors.phone ? true : undefined}
          autoComplete="tel"
          className={fieldInput}
          disabled={busy}
          id="order-phone"
          inputMode="tel"
          maxLength={25}
          name="phone"
          onBlur={() => submitted && setErrors(validateOrderForm(values))}
          onChange={(e) => change("phone", e.target.value)}
          placeholder="618 123 4567"
          ref={phoneRef}
          required
          type="tel"
          value={values.phone}
        />
        {errors.phone ? (
          <span className="store-field-error" id="order-phone-error">
            {errors.phone}
          </span>
        ) : (
          <span
            className="text-muted mt-1.5 block text-xs"
            id="order-phone-hint"
          >
            10 dígitos. Ahí te escribimos para confirmar.
          </span>
        )}
      </div>

      {online && (
        <div>
          <label className={fieldLabel} htmlFor="order-email">
            Correo
          </label>
          <input
            aria-describedby={
              errors.email ? "order-email-error" : "order-email-hint"
            }
            aria-invalid={errors.email ? true : undefined}
            autoComplete="email"
            className={fieldInput}
            disabled={busy}
            id="order-email"
            inputMode="email"
            maxLength={254}
            name="email"
            onBlur={() => submitted && setErrors(validateOrderForm(values))}
            onChange={(e) => change("email", e.target.value)}
            placeholder="nombre@correo.com"
            ref={emailRef}
            required
            type="email"
            value={values.email}
          />
          {errors.email ? (
            <span className="store-field-error" id="order-email-error">
              {errors.email}
            </span>
          ) : (
            <span
              className="text-muted mt-1.5 block text-xs"
              id="order-email-hint"
            >
              Ahí te llega el comprobante y, si pagas por SPEI, la CLABE.
            </span>
          )}
        </div>
      )}

      {onlinePaymentsEnabled && (
        <fieldset className="space-y-2" disabled={busy}>
          <legend className={fieldLabel}>Pago</legend>
          {(
            [
              [
                "STRIPE",
                "Pagar en línea",
                "Tarjeta o transferencia SPEI, seguro con Stripe.",
              ],
              [
                "WHATSAPP",
                "Acordar por WhatsApp",
                "Te escribimos para coordinar el pago.",
              ],
            ] as const
          ).map(([value, title, hint]) => (
            <label
              className="border-line has-[:checked]:border-ink flex cursor-pointer gap-3 rounded-2xl border p-3 text-sm"
              key={value}
            >
              <input
                checked={values.paymentMethod === value}
                className="mt-1"
                name="paymentMethod"
                onChange={() => change("paymentMethod", value)}
                type="radio"
                value={value}
              />
              <span>
                <span className="block font-semibold">{title}</span>
                <span className="text-muted block text-xs">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <ol className="text-muted space-y-1 text-sm leading-6">
        <li>1. Apartamos tus piezas por 24 horas.</li>
        {online ? (
          <li>2. Pagas con tarjeta o SPEI y lo confirmamos al instante.</li>
        ) : (
          <li>2. Te escribimos por WhatsApp para el pago.</li>
        )}
        <li>3. Recoges en el punto de entrega que elijas.</li>
      </ol>
      <StoreAction
        aria-busy={busy}
        className="w-full"
        disabled={busy}
        type="submit"
      >
        {busy ? (
          <Spinner
            announce={false}
            label={online ? "Abriendo el pago…" : "Creando pedido…"}
          />
        ) : online ? (
          "Ir a pagar"
        ) : (
          "Crear pedido"
        )}
      </StoreAction>
      {error && (
        <p className="text-sale text-sm leading-6" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
