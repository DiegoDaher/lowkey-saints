/** URL pública de la tienda (`SITE_URL`); localhost si falta o es inválida. */
export function siteUrl(): URL {
  try {
    return new URL(process.env.SITE_URL || "http://localhost:3000");
  } catch {
    return new URL("http://localhost:3000");
  }
}
