import type { Metadata } from "next";
import { siteUrl } from "@/lib/site-url";
import { Barlow_Condensed, Inter, Kaushan_Script } from "next/font/google";
import "./globals.css";
import "./store-interactions.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
});

const kaushanScript = Kaushan_Script({
  variable: "--font-kaushan-script",
  subsets: ["latin"],
  weight: "400",
});

const description =
  "Prendas esenciales y drops independientes. Descubre la colección más reciente de Lowkey Saints.";

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: "Lowkey Saints — Streetwear con propósito",
  description,
  openGraph: {
    type: "website",
    locale: "es_MX",
    siteName: "Lowkey Saints",
    title: "Lowkey Saints — Streetwear con propósito",
    description,
    // The image comes from src/app/opengraph-image.tsx.
  },
  icons: {
    icon: [{ url: "/lowkey%20Saints%20Imagen.png", type: "image/png" }],
    apple: [{ url: "/lowkey%20Saints%20Imagen.png", type: "image/png" }],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es-MX"
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${barlowCondensed.variable} ${kaushanScript.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
