import type { Metadata } from "next";
import InfoPage from "@/components/sections/InfoPage";
import PolicySection from "@/components/sections/PolicySection";
import { CONTACT_EMAIL } from "@/lib/store-contact";

export const metadata: Metadata = {
  title: "Aviso de privacidad — Lowkey Saints",
  description:
    "Qué datos personales recaba Lowkey Saints, para qué los usa y cómo ejercer tus derechos.",
};

const emailLink = (
  <a className="store-link text-ink" href={`mailto:${CONTACT_EMAIL}`}>
    {CONTACT_EMAIL}
  </a>
);

export default function PrivacyPage() {
  return (
    <InfoPage
      eyebrow="Políticas · Privacidad"
      title="Aviso de privacidad"
      intro={
        <p>
          Lowkey Saints es responsable del tratamiento de los datos personales
          que nos compartes en esta tienda. Solo pedimos lo necesario para
          atender tu pedido y los avisos que tú solicitas.
        </p>
      }
    >
      <PolicySection id="datos" title="Qué datos recabamos">
        <ul>
          <li>
            <strong className="text-ink font-semibold">
              Al crear un pedido:
            </strong>{" "}
            tu nombre y tu teléfono de WhatsApp.
          </li>
          <li>
            <strong className="text-ink font-semibold">
              Al pedir un aviso de reposición:
            </strong>{" "}
            tu correo electrónico y la prenda que te interesa.
          </li>
        </ul>
        <p>
          No necesitas crear una cuenta y no recabamos datos de tarjetas: el
          pago se coordina contigo directamente.
        </p>
      </PolicySection>

      <PolicySection id="finalidades" title="Para qué los usamos">
        <ul>
          <li>
            Apartar tus piezas y contactarte para confirmar pago y entrega.
          </li>
          <li>Avisarte cuando vuelva la prenda que pediste.</li>
        </ul>
        <p>
          No vendemos ni rentamos tus datos. Solo los comparten los servicios
          que hacen funcionar la tienda (alojamiento, base de datos y envío de
          correos), únicamente para estas finalidades.
        </p>
      </PolicySection>

      <PolicySection id="derechos" title="Tus derechos">
        <p>
          Puedes pedir acceso, corrección o eliminación de tus datos, u oponerte
          a su uso, escribiendo a {emailLink}. Para dejar de recibir avisos de
          reposición usa el enlace «Cancelar avisos» del correo que te enviamos.
        </p>
      </PolicySection>

      <PolicySection id="cambios" title="Cambios a este aviso">
        <p>
          Publicaremos cualquier cambio en esta página. Última actualización:
          diciembre de 2026.
        </p>
      </PolicySection>
    </InfoPage>
  );
}
