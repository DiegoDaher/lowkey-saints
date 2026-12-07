import Hero from "@/components/sections/Hero";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import CategoryTiles from "@/components/sections/CategoryTiles";
import HowToBuy from "@/components/sections/HowToBuy";
import NewArrivalsRail from "@/components/sections/NewArrivalsRail";
import InstagramIcon from "@/components/icons/InstagramIcon";
import Reveal from "@/components/ui/Reveal";
import StoreAction from "@/components/ui/StoreAction";
import { CATALOG_PATH } from "@/lib/catalog-url";
import { INSTAGRAM } from "@/lib/store-contact";

export default function Home() {
  return (
    <main className="store-home">
      <Hero
        collection="Colección 01 / 2026"
        images={[
          {
            src: "/images/editorial/essentials-bone.webp",
            alt: "Hoodie Essentials color hueso, vista trasera",
          },
          {
            src: "/images/editorial/alo-coffee.webp",
            alt: "Hoodie Alo color café, vista frontal",
          },
        ]}
        subtitle="Prendas para moverte a tu manera. Hechas para quedarse."
        title={
          <>
            Viste tu
            <br />
            <span className="font-script text-gold font-normal tracking-normal normal-case">
              esencia
            </span>
          </>
        }
      />
      <Reveal>
        <NewArrivalsRail />
      </Reveal>
      <Reveal>
        <CategoryTiles />
      </Reveal>
      <Reveal>
        <section className="store-editorial" aria-labelledby="editorial-title">
          <div>
            <p className="store-eyebrow">Menos ruido. Más tú.</p>
            <h2 className="font-display" id="editorial-title">
              Tu ritmo.
              <br />
              <span>Tu uniforme.</span>
            </h2>
            <p className="store-editorial-lead">
              Piezas que van contigo, todos los días.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <StoreAction href={CATALOG_PATH}>Ver la colección</StoreAction>
              <a
                aria-label={`Síguenos en Instagram (${INSTAGRAM.handle})`}
                className="store-link inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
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
          <div className="store-editorial-art" aria-hidden="true">
            <Image
              src="/images/editorial/essentials-bone.webp"
              alt=""
              fill
              sizes="(max-width: 767px) 70vw, 30vw"
              className="object-contain"
            />
          </div>
        </section>
      </Reveal>
      <Reveal>
        <HowToBuy />
      </Reveal>
    </main>
  );
}
