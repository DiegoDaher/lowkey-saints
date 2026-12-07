"use client";

import { useEffect } from "react";
import StoreAction from "@/components/ui/StoreAction";
import { HoodieThinIcon } from "@/components/icons/PhosphorThin";
import { CATALOG_PATH } from "@/lib/catalog-url";

export default function StoreError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60svh] max-w-md flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <HoodieThinIcon className="text-muted opacity-50" size={56} />
      <h1 className="font-display text-3xl font-bold tracking-[0.04em] uppercase">
        Algo salió mal
      </h1>
      <p className="text-muted text-sm leading-6">
        No pudimos cargar esta página. Tu bolsa sigue guardada; inténtalo de
        nuevo o sigue explorando la colección.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <StoreAction onClick={() => retry()}>Reintentar</StoreAction>
        <StoreAction href={CATALOG_PATH} variant="secondary">
          Ver catálogo
        </StoreAction>
      </div>
    </main>
  );
}
