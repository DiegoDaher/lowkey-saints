import StoreAction from "@/components/ui/StoreAction";
import { CATALOG_PATH } from "@/lib/catalog-url";

const steps = [
  {
    title: "Elige tus piezas",
    text: "Agrega a tu bolsa la talla y el color que quieras.",
  },
  {
    title: "Haz tu pedido",
    text: "Solo tu nombre y teléfono. Te apartamos todo por 24 horas.",
  },
  {
    title: "Paga y recoge",
    text: "Confirmamos por WhatsApp y te entregamos en Durango.",
  },
];

export default function HowToBuy() {
  return (
    <section aria-labelledby="how-to-buy-title" className="store-home-section">
      <div className="store-how">
        <div className="store-how__intro">
          <p className="store-eyebrow">Sin complicaciones</p>
          <h2
            className="store-section-title font-display"
            id="how-to-buy-title"
          >
            Cómo comprar
          </h2>
          <p className="text-muted mt-3 max-w-xs text-sm leading-6">
            Sin cuentas ni tarjetas: tu pedido se confirma en una conversación.
          </p>
          <StoreAction className="mt-6" href={CATALOG_PATH} variant="secondary">
            Empezar a comprar
          </StoreAction>
        </div>
        <ol className="store-how__steps">
          {steps.map((step, index) => (
            <li key={step.title}>
              <span
                aria-hidden="true"
                className="store-how__number font-display"
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="font-display text-xl font-bold tracking-[0.06em] uppercase">
                {step.title}
              </h3>
              <p className="text-muted mt-1 text-sm leading-6">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
