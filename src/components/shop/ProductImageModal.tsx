"use client";
import { ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import ProductImage from "@/components/catalog/ProductImage";
import {
  MIN_ZOOM,
  TAP_ZOOM,
  clampPan,
  clampZoom,
  distance,
  pinchZoom,
  swipeDirection,
  wrapIndex,
  type Point,
} from "./zoom";

interface ViewerImage {
  url: string;
  alt: string;
}

interface ProductImageModalProps {
  isOpen: boolean;
  images: readonly ViewerImage[];
  currentIndex: number;
  onClose: () => void;
  onImageChange: (index: number) => void;
}

const ZOOM_STEP = 0.5;
const DOUBLE_TAP_MS = 300;

/**
 * Visor a pantalla completa. Funciona con mouse (rueda, arrastrar, doble
 * clic), toque (pellizcar, arrastrar, doble toque, deslizar para cambiar de
 * foto) y teclado (flechas, + / − / 0, Esc). Es un `<dialog>` nativo: atrapa el
 * foco y lo devuelve al cerrar.
 */
export default function ProductImageModal({
  isOpen,
  images,
  currentIndex,
  onClose,
  onImageChange,
}: ProductImageModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [gesturing, setGesturing] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{
    start: Point;
    pan: Point;
    zoom: number;
    pinch: number;
    moved: boolean;
  } | null>(null);
  const lastTap = useRef(0);
  const count = images.length;
  const current = images[currentIndex];

  const stageSize = () => ({
    width: stageRef.current?.clientWidth ?? 0,
    height: stageRef.current?.clientHeight ?? 0,
  });

  function applyZoom(next: number) {
    const value = clampZoom(next);
    setZoom(value);
    setPan((p) => clampPan(p, value, stageSize()));
  }

  function go(index: number) {
    setZoom(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
    onImageChange(wrapIndex(index, count));
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      root.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    applyZoom(zoom + (event.deltaY > 0 ? -0.15 : 0.15));
  });

  // React's onWheel is passive, so preventDefault needs a native listener.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !isOpen) return;
    const listener = (event: WheelEvent) => onWheel(event);
    stage.addEventListener("wheel", listener, { passive: false });
    return () => stage.removeEventListener("wheel", listener);
  }, [isOpen]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const points = [...pointers.current.values()];
    gesture.current = {
      start: points[0],
      pan,
      zoom,
      pinch: points.length > 1 ? distance(points[0], points[1]) : 0,
      moved: points.length > 1,
    };
    setGesturing(true);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const g = gesture.current;
    const points = [...pointers.current.values()];
    if (points.length > 1 && g.pinch) {
      applyZoom(pinchZoom(g.zoom, g.pinch, distance(points[0], points[1])));
      g.moved = true;
      return;
    }
    const dx = points[0].x - g.start.x;
    const dy = points[0].y - g.start.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;
    if (zoom > MIN_ZOOM)
      setPan(clampPan({ x: g.pan.x + dx, y: g.pan.y + dy }, zoom, stageSize()));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    const point = pointers.current.get(event.pointerId);
    pointers.current.delete(event.pointerId);
    if (pointers.current.size > 0) {
      // One finger lifted from a pinch: keep panning from the other one.
      const [rest] = [...pointers.current.values()];
      gesture.current = { start: rest, pan, zoom, pinch: 0, moved: true };
      return;
    }
    gesture.current = null;
    setGesturing(false);
    if (!g || !point) return;

    if (!g.moved) {
      // Tap: a quick second one toggles zoom.
      const now = event.timeStamp;
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0;
        if (zoom > MIN_ZOOM) {
          setZoom(MIN_ZOOM);
          setPan({ x: 0, y: 0 });
        } else applyZoom(TAP_ZOOM);
      } else lastTap.current = now;
      return;
    }
    if (g.zoom === MIN_ZOOM && zoom === MIN_ZOOM && count > 1) {
      const direction = swipeDirection(
        point.x - g.start.x,
        point.y - g.start.y
      );
      if (direction) go(currentIndex + direction);
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowLeft" && count > 1) go(currentIndex - 1);
    else if (event.key === "ArrowRight" && count > 1) go(currentIndex + 1);
    else if (event.key === "+" || event.key === "=")
      applyZoom(zoom + ZOOM_STEP);
    else if (event.key === "-") applyZoom(zoom - ZOOM_STEP);
    else if (event.key === "0") {
      setZoom(MIN_ZOOM);
      setPan({ x: 0, y: 0 });
    } else return;
    event.preventDefault();
  }

  const control =
    "inline-flex size-11 items-center justify-center rounded-full border border-white/70 bg-black/40 text-white transition-colors hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-40";

  return (
    <dialog
      aria-label="Imágenes del producto"
      className="store-viewer m-0 h-full max-h-none w-full max-w-none bg-black p-0 text-white"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={onKeyDown}
      ref={dialogRef}
    >
      {isOpen && current && (
        <div className="relative flex h-full w-full items-center justify-center">
          <div
            className="relative h-full max-h-[86svh] w-full max-w-[92vw] touch-none overflow-hidden select-none"
            data-zoomed={zoom > MIN_ZOOM}
            onPointerCancel={onPointerUp}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            ref={stageRef}
            style={{ cursor: zoom > MIN_ZOOM ? "grab" : "zoom-in" }}
          >
            <div
              className="relative h-full w-full"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transition: gesturing ? "none" : "transform 0.2s ease-out",
              }}
            >
              <ProductImage
                alt={current.alt || "Producto ampliado"}
                className="pointer-events-none object-contain"
                draggable={false}
                sizes="92vw"
                src={current.url || "/images/hero-editorial.svg"}
              />
            </div>
          </div>

          <div className="absolute top-4 right-4 left-4 flex items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm tabular-nums">
              {count > 1 && `${currentIndex + 1} / ${count}`}
              {zoom > MIN_ZOOM && (
                <span className="ml-3 text-white/70">
                  {Math.round(zoom * 100)}%
                </span>
              )}
            </p>
            <div className="flex gap-2">
              <button
                aria-label="Alejar"
                className={control}
                disabled={zoom <= MIN_ZOOM}
                onClick={() => applyZoom(zoom - ZOOM_STEP)}
                type="button"
              >
                <Minus aria-hidden="true" size={18} />
              </button>
              <button
                aria-label="Acercar"
                className={control}
                disabled={zoom >= 3}
                onClick={() => applyZoom(zoom + ZOOM_STEP)}
                type="button"
              >
                <Plus aria-hidden="true" size={18} />
              </button>
              <button
                aria-label="Cerrar visor"
                className={control}
                onClick={onClose}
                type="button"
              >
                <X aria-hidden="true" size={20} />
              </button>
            </div>
          </div>

          {count > 1 && (
            <>
              <button
                aria-label="Imagen anterior"
                className={`${control} absolute top-1/2 left-3 hidden -translate-y-1/2 sm:inline-flex`}
                onClick={() => go(currentIndex - 1)}
                type="button"
              >
                <ChevronLeft aria-hidden="true" size={22} />
              </button>
              <button
                aria-label="Imagen siguiente"
                className={`${control} absolute top-1/2 right-3 hidden -translate-y-1/2 sm:inline-flex`}
                onClick={() => go(currentIndex + 1)}
                type="button"
              >
                <ChevronRight aria-hidden="true" size={22} />
              </button>
              <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 gap-1">
                {images.map((_, i) => (
                  <button
                    aria-label={`Ver imagen ${i + 1}`}
                    aria-pressed={i === currentIndex}
                    className="flex size-6 items-center justify-center"
                    key={i}
                    onClick={() => go(i)}
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className={`block h-2 rounded-full transition-all ${
                        i === currentIndex ? "w-5 bg-white" : "w-2 bg-white/45"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </>
          )}

          <p className="pointer-events-none absolute bottom-12 left-1/2 hidden -translate-x-1/2 text-center text-xs text-white/60 sm:block">
            {zoom > MIN_ZOOM
              ? "Arrastra para mover · doble clic o 0 para restablecer"
              : "Rueda, doble clic o + para acercar · flechas para navegar"}
          </p>
        </div>
      )}
    </dialog>
  );
}
