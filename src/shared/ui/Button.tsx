import React from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "style"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--sys-accent)] text-[var(--sys-accent-on)] border border-transparent hover:bg-[var(--sys-accent-hover)]",
  secondary:
    "bg-[var(--sys-surface-default)] text-[var(--sys-fg-primary)] border border-[var(--sys-border-strong)] hover:bg-[var(--sys-surface-subtle)]",
  ghost:
    "bg-transparent text-[var(--sys-fg-secondary)] border border-transparent hover:bg-[var(--sys-surface-subtle)] hover:text-[var(--sys-fg-primary)]",
  danger:
    "bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)] border border-[color-mix(in_oklch,var(--status-danger-fg)_32%,transparent)] hover:bg-[color-mix(in_oklch,var(--status-danger-fg)_22%,var(--sys-surface-default))]",
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: "h-[28px] px-2.5 text-sm gap-1.5 rounded-md",
  md: "h-[34px] px-3.5 text-sm gap-1.5 rounded-md",
  lg: "h-[40px] px-4 text-base gap-2 rounded-lg",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "secondary",
      size = "md",
      loading = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      disabled,
      className = "",
      children,
      type = "button",
      ...rest
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        data-ui-v2="button"
        disabled={isDisabled}
        className={[
          "inline-flex items-center justify-center font-medium whitespace-nowrap shrink-0 select-none transition-colors duration-150",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sys-accent)] focus-visible:ring-offset-1",
          "disabled:opacity-50 disabled:pointer-events-none cursor-pointer",
          VARIANT_STYLES[variant],
          SIZE_STYLES[size],
          fullWidth ? "w-full" : "",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...rest}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : (
          leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>
        )}
        {children && <span className="truncate">{children}</span>}
        {!loading && rightIcon && (
          <span className="inline-flex shrink-0">{rightIcon}</span>
        )}
      </button>
    );
  }
);

Button.displayName = "Button";
export default Button;
