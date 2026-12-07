"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useCategories } from "@/components/catalog/useCategories";
import { catalogHref } from "@/lib/catalog-url";

/** Buscador del header: lleva a `/catalogo?q=…`. */
export default function SearchDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const categories = useCategories();
  const [query, setQuery] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    router.push(catalogHref({ q }));
    onClose();
  }

  return (
    <dialog
      aria-label="Buscar productos"
      className="store-search-dialog bg-paper text-ink backdrop:bg-ink/55 m-0 w-full max-w-none p-0"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      ref={dialogRef}
    >
      <div className="mx-auto max-w-3xl px-4 pt-5 pb-7 sm:px-8 sm:pt-8 sm:pb-10">
        <form
          className="flex items-center gap-2"
          onSubmit={submit}
          role="search"
        >
          <label className="store-search-field flex min-h-14 flex-1 items-center gap-3 rounded-full border px-5">
            <Search aria-hidden="true" className="text-muted" size={20} />
            <span className="sr-only">Buscar</span>
            <input
              autoFocus
              className="w-full bg-transparent text-base outline-none sm:text-lg"
              enterKeyHint="search"
              maxLength={100}
              name="q"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Busca hoodies, crew necks…"
              type="search"
              value={query}
            />
          </label>
          <button
            aria-label="Cerrar búsqueda"
            className="store-icon flex size-11 shrink-0 items-center justify-center"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={22} />
          </button>
        </form>

        {categories.length > 0 && (
          <div className="mt-6">
            <p className="text-muted mb-3 text-xs font-semibold tracking-[0.14em] uppercase">
              Explora por categoría
            </p>
            <ul className="flex flex-wrap gap-2">
              {categories.map((category) => (
                <li key={category.slug}>
                  <Link
                    className="store-chip"
                    href={catalogHref({ category: category.slug })}
                    onNavigate={onClose}
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </dialog>
  );
}
