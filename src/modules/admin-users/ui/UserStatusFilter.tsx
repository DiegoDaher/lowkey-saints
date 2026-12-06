"use client";
import {
  userStatusFilters,
  type UserCounts,
  type UserFilter,
} from "../domain/user-status";

/** Status chips with counts; same look as the restock filters. */
export default function UserStatusFilter({
  value,
  counts,
  disabled,
  onChange,
}: {
  value: UserFilter;
  counts: UserCounts;
  disabled: boolean;
  onChange: (value: UserFilter) => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Filtrar usuarios por estado"
    >
      {userStatusFilters.map((filter) => {
        const active = value === filter.value;
        const attention = filter.value === "pending" && counts.pending > 0;
        return (
          <button
            key={filter.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(filter.value)}
            className={`min-h-10 rounded-full border px-3.5 py-1.5 text-sm tabular-nums transition-colors disabled:opacity-60 ${
              active
                ? "border-[var(--admin-primary)] bg-[var(--admin-primary)] text-white"
                : attention
                  ? "border-[var(--admin-warning-border)] bg-[var(--admin-warning-bg)] text-[var(--admin-warning-text)] hover:brightness-95"
                  : "border-[var(--admin-border)] bg-white hover:bg-[var(--admin-surface-muted)]"
            }`}
          >
            {filter.label} · {counts[filter.value]}
          </button>
        );
      })}
    </div>
  );
}
