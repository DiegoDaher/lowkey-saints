/** Matemática del visor de imágenes: zoom, desplazamiento y gestos. */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
/** Zoom al hacer doble toque o doble clic. */
export const TAP_ZOOM = 2;
/** Distancia horizontal mínima (px) para cambiar de foto deslizando. */
export const SWIPE_PX = 50;

export interface Point {
  x: number;
  y: number;
}

export const clampZoom = (zoom: number) =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** Limita el desplazamiento para que la imagen ampliada no deje huecos. */
export function clampPan(
  pan: Point,
  zoom: number,
  size: { width: number; height: number }
): Point {
  const maxX = ((zoom - 1) * size.width) / 2;
  const maxY = ((zoom - 1) * size.height) / 2;
  return {
    x: Math.max(-maxX, Math.min(maxX, pan.x)) || 0,
    y: Math.max(-maxY, Math.min(maxY, pan.y)) || 0,
  };
}

export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** Zoom al pellizcar: proporcional a cuánto se separan los dedos. */
export function pinchZoom(
  startZoom: number,
  startDistance: number,
  currentDistance: number
): number {
  if (startDistance <= 0) return clampZoom(startZoom);
  return clampZoom((startZoom * currentDistance) / startDistance);
}

/**
 * Dirección de un deslizamiento: 1 = siguiente foto (dedo hacia la izquierda),
 * -1 = anterior, 0 = no fue un deslizamiento horizontal claro.
 */
export function swipeDirection(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

/** Índice siguiente/anterior con vuelta al inicio. */
export const wrapIndex = (index: number, length: number) =>
  length ? (index + length) % length : 0;
