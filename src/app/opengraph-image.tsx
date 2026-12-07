import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Lowkey Saints — Streetwear con propósito";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Imagen para compartir la tienda en redes y mensajería (1200×630). Solo usa
 * el logo ligero (PNG de 240 KB) para que generarla sea barato.
 */
export default async function OpenGraphImage() {
  const logo = `data:image/png;base64,${(
    await readFile(join(process.cwd(), "public", "lowkey Saints Imagen.png"))
  ).toString("base64")}`;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#f6f1e8",
        color: "#111111",
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 72px",
          gap: 28,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs a plain img */}
        <img
          alt=""
          height={132}
          src={logo}
          style={{ borderRadius: 999, border: "2px solid #c9a45c" }}
          width={132}
        />
        <div
          style={{
            display: "flex",
            fontSize: 76,
            fontWeight: 800,
            lineHeight: 1,
            letterSpacing: -1,
            textTransform: "uppercase",
          }}
        >
          Viste tu esencia
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#6b645a" }}>
          Streetwear independiente · Entrega en Durango
        </div>
      </div>
      <div
        style={{
          width: 420,
          display: "flex",
          alignItems: "flex-end",
          padding: 56,
          background: "#111111",
          color: "#c9a45c",
          fontSize: 44,
          fontWeight: 700,
          lineHeight: 1.1,
          textTransform: "uppercase",
        }}
      >
        Colección 01 / 2026
      </div>
    </div>,
    size
  );
}
