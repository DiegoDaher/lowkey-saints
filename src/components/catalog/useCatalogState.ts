"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import {
  catalogSearch,
  parseCatalogParams,
  type CatalogState,
} from "@/lib/catalog-url";

/**
 * Lee y cambia el estado del catálogo en la URL. Cada cambio agrega una
 * entrada al historial, así el botón de regresar recupera la vista anterior.
 * Cambiar cualquier filtro vuelve a la página 1, salvo que se pida otra.
 */
export function useCatalogState() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const state = useMemo(() => parseCatalogParams(params), [params]);

  const update = useCallback(
    (next: Partial<CatalogState>) => {
      const search = catalogSearch({ ...state, page: 1, ...next });
      router.push(search ? `${pathname}?${search}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, state]
  );

  return { state, update };
}
