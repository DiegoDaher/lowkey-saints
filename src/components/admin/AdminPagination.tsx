"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import AdminButton from "./AdminButton";

/**
 * Shared pager. `status` is the visible position text ("Página 2 de 5");
 * callers keep their own wording because some views know the total and others
 * only know whether there is a next page.
 */
export default function AdminPagination({
  label,
  status,
  prevDisabled,
  nextDisabled,
  onPrev,
  onNext,
}: {
  label: string;
  status: ReactNode;
  prevDisabled: boolean;
  nextDisabled: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <nav className="admin-pagination" aria-label={label}>
      <AdminButton
        type="button"
        icon={ChevronLeft}
        disabled={prevDisabled}
        onClick={onPrev}
      >
        Anterior
      </AdminButton>
      <span className="admin-pagination__status">{status}</span>
      <AdminButton
        type="button"
        className="admin-button--icon-end"
        icon={ChevronRight}
        disabled={nextDisabled}
        onClick={onNext}
      >
        Siguiente
      </AdminButton>
    </nav>
  );
}
