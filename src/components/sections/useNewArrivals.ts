"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { catalogProduct } from "@/lib/catalog-product";
import type { CatalogCardProduct } from "../../../supabase/functions/_shared/contracts";
import type { Product } from "@/types/product";

export type NewArrivals =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; products: Product[] };

let request: Promise<Product[]> | null = null;

/** Primera página de lo más reciente; compartida por las secciones del home. */
function loadNewArrivals() {
  request ??= api<{ items: CatalogCardProduct[] }>(
    "/products?page=1&sort=recientes"
  )
    .then((result) => result.items.map(catalogProduct))
    .catch((error) => {
      request = null;
      throw error;
    });
  return request;
}

export function useNewArrivals(): NewArrivals {
  const [state, setState] = useState<NewArrivals>({ status: "loading" });
  useEffect(() => {
    let active = true;
    loadNewArrivals()
      .then((products) => active && setState({ status: "ready", products }))
      .catch(() => active && setState({ status: "error" }));
    return () => {
      active = false;
    };
  }, []);
  return state;
}
