import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export default function AdminEmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="admin-empty">
      <span className="admin-empty__icon">
        <Icon
          aria-hidden="true"
          focusable="false"
          size={24}
          strokeWidth={1.5}
        />
      </span>
      <p className="admin-empty__title">{title}</p>
      {children && <p className="admin-empty__text">{children}</p>}
      {action}
    </div>
  );
}
