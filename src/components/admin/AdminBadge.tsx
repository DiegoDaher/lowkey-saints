import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type AdminBadgeTone =
  "neutral" | "success" | "warning" | "danger" | "info";

/** Status pill. Colour is never the only signal: always pair it with text. */
export default function AdminBadge({
  tone = "neutral",
  icon: Icon,
  children,
  className = "",
}: {
  tone?: AdminBadgeTone;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`admin-badge admin-badge--${tone} ${className}`}>
      {Icon && (
        <Icon aria-hidden="true" focusable="false" size={13} strokeWidth={2} />
      )}
      {children}
    </span>
  );
}
