"use client";
import Spinner from "@/components/ui/Spinner";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";

type BaseProps = ComponentProps<"button"> & {
  pending?: boolean;
  variant?: "primary" | "secondary" | "danger";
  size?: "md" | "sm";
  icon?: LucideIcon;
};

/**
 * Icon-only buttons must carry an aria-label: it is their accessible name and
 * the text of the visual tooltip.
 */
type Props =
  | (BaseProps & { iconOnly?: false })
  | (BaseProps & { iconOnly: true; icon: LucideIcon; "aria-label": string });

export default function AdminButton({
  children,
  className = "",
  pending = false,
  variant,
  size = "md",
  icon: Icon,
  iconOnly = false,
  disabled,
  ...props
}: Props) {
  const form = useFormStatus();
  const busy =
    pending ||
    props["aria-busy"] === true ||
    (props.type !== "button" && form.pending);
  const style =
    variant ?? (className.includes("shop-button") ? "primary" : "secondary");
  const classes = [
    "admin-button",
    `admin-button--${style}`,
    size === "sm" && "admin-button--sm",
    Icon && "admin-button--with-icon",
    iconOnly && "admin-button--icon",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      {...props}
      disabled={disabled || busy}
      aria-busy={busy || props["aria-busy"]}
      data-tooltip={iconOnly ? props["aria-label"] : undefined}
      className={classes}
    >
      {busy && <Spinner announce={false} />}
      {Icon && !busy && (
        <Icon
          aria-hidden="true"
          focusable="false"
          size={iconOnly ? 18 : 16}
          strokeWidth={1.75}
          className="admin-button__icon"
        />
      )}
      {!iconOnly && children}
    </button>
  );
}
