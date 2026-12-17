"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import AdminModal from "./AdminModal";
import AdminButton from "./AdminButton";
import CharCounter from "./fields/CharCounter";
import ProductMediaEditor, { type ProductPhoto } from "./ProductMediaEditor";
import Spinner from "@/components/ui/Spinner";
import type { ProductProposal } from "../../../supabase/functions/_shared/contracts";

const MAX_PHOTOS = 8;
const MAX_NOTES = 2000;

/** Photos plus notes → proposal. Nothing is saved until the editor does it. */
export default function ProductAssistant({
  call,
  onProposal,
  onClose,
}: {
  call: <T>(path: string, options?: RequestInit) => Promise<T>;
  onProposal: (proposal: ProductProposal) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [photos, setPhotos] = useState<ProductPhoto[]>([]);
  const [notes, setNotes] = useState("");
  const [uploading, setUploading] = useState(false);
  const [unresolved, setUnresolved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function generate() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setGenerating(true);
    setError("");
    try {
      const proposal = await call<ProductProposal>("/admin/products/draft", {
        method: "POST",
        body: JSON.stringify({
          imagePaths: photos.map((p) => p.path),
          notes,
        }),
        signal: controller.signal,
      });
      if (!controller.signal.aborted) onProposal(proposal);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error
            ? e.message
            : "No se pudo generar el borrador. Intenta de nuevo."
        );
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setGenerating(false);
    }
  }
  const tooMany = photos.length > MAX_PHOTOS;
  return (
    <AdminModal
      title="Nuevo producto con IA"
      dirty={photos.length > 0 || unresolved || notes.trim() !== ""}
      busy={uploading}
      onClose={onClose}
      footer={
        <>
          <p role="status">
            {uploading
              ? "Subiendo fotografías…"
              : generating
                ? "Leyendo fotos y notas. Puede tardar hasta un minuto y medio."
                : unresolved
                  ? "Resuelve o elimina las fotografías pendientes."
                  : photos.length
                    ? "Revisarás el borrador antes de guardar."
                    : "Sube al menos una fotografía para empezar."}
          </p>
          <div className="flex flex-wrap gap-3">
            {generating && (
              <AdminButton
                type="button"
                icon={X}
                onClick={() => {
                  request.current?.abort();
                  setGenerating(false);
                }}
              >
                Cancelar
              </AdminButton>
            )}
            <AdminButton
              type="button"
              variant="primary"
              icon={Sparkles}
              pending={generating}
              disabled={!photos.length || tooMany || uploading || unresolved}
              onClick={() => void generate()}
            >
              Generar borrador
            </AdminButton>
          </div>
        </>
      }
    >
      <div className="space-y-5">
        {error && <p role="alert">{error}</p>}
        {tooMany && (
          <p role="alert">
            El asistente lee hasta {MAX_PHOTOS} fotografías. Quita algunas;
            podrás agregarlas después en el editor.
          </p>
        )}
        {generating && <Spinner label="Generando borrador…" />}
        <p>
          Sube fotos de una sola prenda, con todos sus colores. Si fotografías
          la etiqueta, también se leerán la composición y la talla.
        </p>
        <ProductMediaEditor
          initialImages={[]}
          name=""
          call={call}
          disabled={generating}
          details={false}
          onChange={setPhotos}
          onState={(active, pending) => {
            setUploading(active);
            setUnresolved(pending);
          }}
        />
        <div>
          <label htmlFor={id + "notes"}>Notas</label>
          <textarea
            id={id + "notes"}
            rows={4}
            maxLength={MAX_NOTES}
            value={notes}
            disabled={generating}
            placeholder="Hoodie Alo, 1999, CH a G, negro y azul marino, 2 de cada una"
            aria-describedby={`${id}notescount ${id}privacy`}
            onChange={(e) => setNotes(e.target.value)}
          />
          <CharCounter
            id={id + "notescount"}
            length={notes.length}
            max={MAX_NOTES}
          />
          <p id={id + "privacy"} className="text-[var(--admin-muted)]">
            Incluye precio, tallas y existencias: no se inventan. Las fotos y
            notas se envían a Google, que puede usarlas para mejorar sus
            productos. No escribas costos, proveedores ni datos de clientes.
          </p>
        </div>
      </div>
    </AdminModal>
  );
}
