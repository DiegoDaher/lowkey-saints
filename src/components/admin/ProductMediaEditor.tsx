"use client";
import AdminButton from "./AdminButton";
import AdminBadge, { type AdminBadgeTone } from "./AdminBadge";
import { useConfirm } from "./ConfirmDialog";
import { ArrowLeft, ImagePlus, RotateCw, Star, Trash2 } from "lucide-react";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { prepareProductImage } from "@/lib/prepare-product-image";
import { fieldLimits } from "../../../supabase/functions/_shared/contracts";

export type ProductPhoto = {
  path: string;
  url: string;
  alt: string;
  /** Variant color shown in the photo; null = general photo. */
  color: string | null;
};
export type PhotoColor = {
  name: string;
  hex: string;
  /** Stored in the photo instead of the name while the color can be renamed. */
  key?: string;
};
type Uploaded = Pick<ProductPhoto, "path" | "url"> & {
  id: string;
  expiresAt: string;
};
type Item = {
  key: string;
  photo?: ProductPhoto;
  uploadId?: string;
  file?: File;
  preview?: string;
  status: "pending" | "processing" | "uploading" | "done" | "error";
  error?: string;
};
type Call = <T>(path: string, options?: RequestInit) => Promise<T>;
const labels = {
  pending: "Pendiente",
  processing: "Procesando",
  uploading: "Subiendo",
  done: "Completado",
  error: "Error",
};
const tones: Record<Item["status"], AdminBadgeTone> = {
  pending: "neutral",
  processing: "info",
  uploading: "info",
  done: "success",
  error: "danger",
};

export default function ProductMediaEditor({
  initialImages,
  name,
  colors = [],
  call,
  disabled,
  details = true,
  onChange,
  onState,
}: {
  initialImages: ProductPhoto[];
  name: string;
  /** Colors of the product variants, offered as photo color. */
  colors?: PhotoColor[];
  call: Call;
  disabled: boolean;
  /** Description and color fields; hidden while the assistant fills them. */
  details?: boolean;
  onChange: (images: ProductPhoto[]) => void;
  onState: (uploading: boolean, unresolved: boolean) => void;
}) {
  const [items, setItems] = useState<Item[]>(() =>
    initialImages.map((photo) => ({ key: photo.path, photo, status: "done" }))
  );
  const current = useRef(items);
  const running = useRef(false);
  const [active, setActive] = useState(false);
  const mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const previews = useRef(new Set<string>());
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState(false);
  const confirm = useConfirm();
  useEffect(() => {
    mounted.current = true;
    const urls = previews.current;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);
  function publish(next: Item[]) {
    if (!mounted.current) return;
    current.current = next;
    setItems(next);
    onChange(next.flatMap((item) => (item.photo ? [item.photo] : [])));
    onState(
      running.current,
      next.some((item) => item.status !== "done")
    );
  }
  function patch(key: string, change: Partial<Item>) {
    publish(
      current.current.map((item) =>
        item.key === key ? { ...item, ...change } : item
      )
    );
  }
  async function process(batch: Item[]) {
    if (running.current || disabled) return;
    running.current = true;
    setActive(true);
    onState(true, true);
    controller.current = new AbortController();
    for (const item of batch) {
      if (!mounted.current) break;
      try {
        patch(item.key, { status: "processing", error: undefined });
        const blob = await prepareProductImage(item.file!);
        if (!mounted.current) break;
        const preview = URL.createObjectURL(blob);
        previews.current.add(preview);
        const previous = current.current.find(
          (v) => v.key === item.key
        )?.preview;
        if (previous) {
          URL.revokeObjectURL(previous);
          previews.current.delete(previous);
        }
        patch(item.key, { status: "uploading", preview });
        const uploaded = await call<Uploaded>("/admin/images", {
          method: "POST",
          headers: { "Content-Type": blob.type },
          body: blob,
          signal: controller.current.signal,
        });
        patch(item.key, {
          status: "done",
          uploadId: uploaded.id,
          photo: {
            path: uploaded.path,
            url: uploaded.url,
            alt: (name || item.file!.name).slice(0, 200),
            color: null,
          },
          file: undefined,
        });
      } catch (error) {
        if (mounted.current)
          patch(item.key, {
            status: "error",
            error:
              error instanceof Error
                ? error.message
                : "No se pudo procesar la imagen",
          });
      }
    }
    running.current = false;
    if (mounted.current) {
      setActive(false);
      onState(
        false,
        current.current.some((item) => item.status !== "done")
      );
    }
  }
  function add(files: File[]) {
    if (running.current || disabled || !files.length) return;
    if (current.current.length + files.length > 12) {
      setMessage("Máximo 12 fotografías, incluidas las pendientes");
      return;
    }
    setMessage("");
    const batch: Item[] = files.map((file) => ({
      key: crypto.randomUUID(),
      file,
      status: "pending",
    }));
    publish([...current.current, ...batch]);
    void process(batch);
  }
  function remove(item: Item) {
    if (running.current || disabled) return;
    publish(current.current.filter((v) => v.key !== item.key));
    if (item.preview) {
      URL.revokeObjectURL(item.preview);
      previews.current.delete(item.preview);
    }
    if (item.uploadId)
      void call("/admin/images/" + item.uploadId, { method: "DELETE" }).catch(
        () => {
          if (mounted.current)
            setMessage(
              "La foto se quitó del borrador. Su limpieza se reintentará al caducar."
            );
        }
      );
  }
  const blocked = disabled || active;
  async function confirmRemove(item: Item, index: number) {
    const ok = await confirm({
      title: `¿Quitar la foto ${index + 1}?`,
      description:
        index === 0
          ? "Es la portada: la siguiente foto ocupará su lugar."
          : "Se quitará del borrador de esta prenda.",
      confirmLabel: "Quitar foto",
      tone: "danger",
    });
    if (ok) remove(item);
  }
  return (
    <section aria-label="Fotografías del producto" className="space-y-3">
      <div
        className={`grid justify-items-center gap-2 rounded-[10px] border-2 border-dashed p-6 text-center transition-colors ${dragging ? "border-[var(--admin-primary)] bg-stone-100" : "border-[var(--admin-border)]"}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!blocked) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(Array.from(e.dataTransfer.files));
        }}
      >
        <ImagePlus
          aria-hidden="true"
          size={28}
          strokeWidth={1.5}
          className="text-[var(--admin-muted)]"
        />
        <label>
          Fotografías: selecciona o arrastra archivos
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            disabled={blocked || items.length >= 12}
            onChange={(e) => {
              add(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
        </label>
        <p className="text-[var(--admin-muted)]">
          Máximo 12. JPG, PNG o WebP de hasta 15 MiB. La primera será la
          portada.
        </p>
        <p className="text-[var(--admin-muted)]">
          Las fotos nuevas sin guardar caducan en 24 horas.
        </p>
      </div>
      {message && <p role="alert">{message}</p>}
      <p role="status" aria-live="polite">
        {items.filter((v) => v.status === "done").length} de {items.length}{" "}
        fotografías listas
      </p>
      <div className="flex flex-wrap gap-4">
        {items.map((item, i) => (
          <div
            className="w-40 space-y-2 rounded-[10px] border border-[var(--admin-line)] bg-white p-2"
            key={item.key}
          >
            {(item.preview || item.photo) && (
              <div className="relative h-40 overflow-hidden rounded-md">
                <Image
                  unoptimized
                  fill
                  sizes="160px"
                  className="object-cover"
                  src={item.preview || item.photo!.url}
                  alt={item.photo?.alt || item.file?.name || "Vista previa"}
                />
              </div>
            )}
            <p className="break-words">{item.file?.name}</p>
            <p role="status" className="flex flex-wrap gap-1.5">
              <AdminBadge tone={tones[item.status]}>
                {labels[item.status]}
              </AdminBadge>
              {i === 0 && (
                <AdminBadge tone="info" icon={Star}>
                  Portada
                </AdminBadge>
              )}
            </p>
            {item.error && <p role="alert">{item.error}</p>}
            {details && item.photo && (
              <input
                aria-label={`Descripción de la foto ${i + 1}`}
                maxLength={fieldLimits.alt}
                disabled={blocked}
                value={item.photo.alt}
                onChange={(e) =>
                  patch(item.key, {
                    photo: { ...item.photo!, alt: e.target.value },
                  })
                }
              />
            )}
            {details && item.photo && (
              <PhotoColorField
                index={i}
                photo={item.photo}
                colors={colors}
                disabled={blocked}
                onChange={(color) =>
                  patch(item.key, { photo: { ...item.photo!, color } })
                }
              />
            )}
            {item.status === "error" && (
              <AdminButton
                type="button"
                size="sm"
                icon={RotateCw}
                disabled={blocked}
                onClick={() => void process([item])}
              >
                Reintentar
              </AdminButton>
            )}
            <div className="flex justify-end gap-1.5">
              <AdminButton
                type="button"
                size="sm"
                iconOnly
                icon={ArrowLeft}
                aria-label={`Mover la foto ${i + 1} a la izquierda`}
                disabled={blocked || i === 0}
                onClick={() => {
                  const next = [...current.current];
                  [next[i - 1], next[i]] = [next[i], next[i - 1]];
                  publish(next);
                }}
              />
              <AdminButton
                type="button"
                size="sm"
                variant="danger"
                iconOnly
                icon={Trash2}
                aria-label={`Quitar la foto ${i + 1}`}
                disabled={blocked}
                onClick={() => void confirmRemove(item, i)}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function PhotoColorField({
  index,
  photo,
  colors,
  disabled,
  onChange,
}: {
  index: number;
  photo: ProductPhoto;
  colors: PhotoColor[];
  disabled: boolean;
  onChange: (color: string | null) => void;
}) {
  // A color removed from the variants stays visible until the user changes it.
  const value = (c: PhotoColor) => c.key ?? c.name;
  const keyed = colors.some((c) => c.key);
  const options =
    photo.color && !keyed && !colors.some((c) => c.name === photo.color)
      ? [...colors, { name: photo.color, hex: "" }]
      : colors;
  const selected = options.find((c) => value(c) === photo.color);
  const hex = selected?.hex;
  return (
    <div className="grid gap-1">
      <span className="flex items-center gap-1.5">
        {hex && (
          <span
            aria-hidden="true"
            className="size-4 shrink-0 rounded-full border border-black/10"
            style={{ backgroundColor: hex }}
          />
        )}
        <select
          aria-label={`Color de la foto ${index + 1}`}
          className="min-w-0 flex-1"
          disabled={disabled || !options.length}
          value={selected ? value(selected) : ""}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">General (todos los colores)</option>
          {options.map((c) => (
            <option key={value(c)} value={value(c)}>
              {c.name}
            </option>
          ))}
        </select>
      </span>
      {!colors.length && (
        <small className="text-[var(--admin-muted)]">
          Añade variantes para asignar colores.
        </small>
      )}
    </div>
  );
}
