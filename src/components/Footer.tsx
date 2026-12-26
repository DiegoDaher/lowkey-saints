import { ArrowUpRight, Banknote, MessageCircle } from "lucide-react";
import Link from "next/link";
import Logo from "@/components/Logo";
import InstagramIcon from "@/components/icons/InstagramIcon";
import { INSTAGRAM, getWhatsApp } from "@/lib/store-contact";

const helpLinks = [
  { label: "Envíos y puntos de entrega", href: "/envios" },
  { label: "Preguntas frecuentes", href: "/preguntas-frecuentes" },
  { label: "Contacto", href: "/contacto" },
];

const policyLinks = [
  { label: "Cambios y devoluciones", href: "/cambios-y-devoluciones" },
  { label: "Aviso de privacidad", href: "/aviso-de-privacidad" },
];

const headingClass = "font-display mb-4 text-sm font-bold tracking-[0.14em]";
const linkClass =
  "store-link text-muted inline-flex min-h-11 items-center text-sm";

export default async function Footer() {
  const whatsApp = await getWhatsApp();
  return (
    <footer className="store-footer border-line bg-paper border-t">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-6 py-12 sm:grid-cols-2 sm:px-8 sm:py-16 lg:grid-cols-4 lg:px-12">
        <div className="flex flex-col items-start gap-5">
          <Logo />
          <p className="text-muted max-w-xs text-sm leading-6">
            Streetwear independiente para quienes eligen su propio camino.
          </p>
        </div>

        <div>
          <h2 className={headingClass}>AYUDA</h2>
          <ul className="space-y-3">
            {helpLinks.map((link) => (
              <li key={link.label}>
                <Link className={linkClass} href={link.href}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className={headingClass}>POLÍTICAS</h2>
          <ul className="space-y-3">
            {policyLinks.map((link) => (
              <li key={link.label}>
                <Link className={linkClass} href={link.href}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-muted mt-4 flex max-w-xs gap-2 text-sm leading-6">
            <Banknote
              aria-hidden="true"
              className="text-gold-dark mt-0.5 shrink-0"
              size={18}
              strokeWidth={1.6}
            />
            <span>
              <strong className="text-ink font-semibold">
                Formas de pago:
              </strong>{" "}
              efectivo o transferencia, coordinado por WhatsApp.
            </span>
          </p>
        </div>

        <div className="flex flex-col items-start gap-1">
          <h2 className={headingClass}>SÍGUENOS</h2>
          {whatsApp && (
            <a
              aria-label={`Escríbenos por WhatsApp (${whatsApp.display})`}
              className="store-link inline-flex min-h-11 items-center gap-2 text-sm font-medium"
              href={whatsApp.url}
              rel="noreferrer"
              target="_blank"
            >
              <MessageCircle aria-hidden="true" size={18} />
              {whatsApp.display}
              <ArrowUpRight aria-hidden="true" size={15} />
            </a>
          )}
          <a
            aria-label={`Lowkey Saints en Instagram (${INSTAGRAM.handle})`}
            className="store-link inline-flex min-h-11 items-center gap-2 text-sm font-medium"
            href={INSTAGRAM.url}
            rel="noreferrer"
            target="_blank"
          >
            <InstagramIcon size={18} />
            {INSTAGRAM.handle}
            <ArrowUpRight aria-hidden="true" size={15} />
          </a>
        </div>
      </div>

      <div className="border-line text-muted border-t px-6 py-5 text-center text-xs">
        © {new Date().getFullYear()} Lowkey Saints. Todos los derechos
        reservados.
      </div>
    </footer>
  );
}
