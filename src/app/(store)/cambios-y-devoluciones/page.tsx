import type { Metadata } from "next";
import Link from "next/link";
import InfoPage from "@/components/sections/InfoPage";
import PolicySection from "@/components/sections/PolicySection";

export const metadata: Metadata = {
  title: "Cambios y devoluciones — Lowkey Saints",
  description:
    "Cómo solicitar un cambio de talla o reportar un problema con tu prenda de Lowkey Saints.",
};

export default function ReturnsPage() {
  return (
    <InfoPage
      eyebrow="Políticas · Cambios"
      title="Cambios y devoluciones"
      intro={
        <p>
          Queremos que tu prenda te quede como esperabas. Como entregamos en
          persona, la mejor forma de evitar cambios es revisarla al recibirla.
        </p>
      }
    >
      <PolicySection id="al-recibir" title="Al recibir tu pedido">
        <p>
          Revisa talla, color y estado de cada pieza en el punto de entrega. Si
          algo no coincide con tu pedido, dínoslo en ese momento y lo resolvemos
          ahí mismo o acordamos una nueva entrega.
        </p>
      </PolicySection>

      <PolicySection id="cambio-de-talla" title="Cambio de talla">
        <p>
          Si la talla no te quedó, escríbenos por WhatsApp con tu número de
          pedido. El cambio depende de la disponibilidad de la talla que
          necesitas.
        </p>
        <ul>
          <li>La prenda debe estar sin uso, sin lavar y con sus etiquetas.</li>
          <li>Coordinamos contigo el punto, día y hora para el cambio.</li>
        </ul>
      </PolicySection>

      <PolicySection id="defectos" title="Prendas con defecto">
        <p>
          Si encuentras un defecto de fabricación, mándanos fotos por WhatsApp.
          Revisamos el caso y te ofrecemos un cambio por la misma pieza o, si ya
          no hay, otra opción que acordemos contigo.
        </p>
      </PolicySection>

      <PolicySection id="dudas" title="¿Dudas?">
        <p>
          Consulta las{" "}
          <Link className="store-link text-ink" href="/preguntas-frecuentes">
            preguntas frecuentes
          </Link>{" "}
          o{" "}
          <Link className="store-link text-ink" href="/contacto">
            contáctanos
          </Link>
          .
        </p>
      </PolicySection>
    </InfoPage>
  );
}
