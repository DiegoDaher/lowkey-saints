"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Category, Initial } from "./initial-data";
export function useCategories(initial?: Initial<Category[]>) {
  const [categories, setCategories] = useState<Category[]>(initial?.data ?? []);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  // Server-loaded categories skip the first fetch; a retry always refetches.
  const seeded = useRef<number | null>(initial?.data ? 0 : null);
  useEffect(() => {
    if (seeded.current === revision) return;
    seeded.current = null;
    const controller = new AbortController();
    void api<Category[]>("/categories", { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) {
          setCategories(value);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [revision]);
  return {
    categories,
    categoriesError: error,
    retryCategories: () => setRevision((v) => v + 1),
  };
}
