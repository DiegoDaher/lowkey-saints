import type { Metadata } from "next";
import PaymentConfirmation from "@/modules/orders/ui/components/PaymentConfirmation";

export const metadata: Metadata = {
  title: "Confirmación de pago",
  robots: { index: false },
};

/** Stripe Checkout regresa aquí con `?pedido=<id>` (success_url). */
export default async function ConfirmationPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const pedido = (await searchParams).pedido;
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PaymentConfirmation orderId={typeof pedido === "string" ? pedido : ""} />
    </main>
  );
}
