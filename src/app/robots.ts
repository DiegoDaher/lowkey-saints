import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Panel, carrito personal y bajas no aportan a buscadores.
      disallow: ["/admin", "/140210", "/bolsa", "/baja"],
    },
    sitemap: new URL("/sitemap.xml", siteUrl()).href,
  };
}
