import React from "react";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  withDot?: boolean;
}

const TONE_STYLES: Record<BadgeTone, { container: string; dot: string }> = {
  neutral: {
    container:
      "bg-[color-mix(in_oklch,var(--sys-fg-muted)_12%,var(--sys-surface-default))] text-[var(--sys-fg-secondary)] border-[color-mix(in_oklch,var(--sys-fg-muted)_24%,transparent)]",
    dot: "bg-[var(--sys-fg-muted)]",
  },
  accent: {
    container:
      "bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] border-[color-mix(in_oklch,var(--sys-accent)_28%,transparent)]",
    dot: "bg-[var(--sys-accent)]",
  },
  success: {
    container:
      "bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] border-[color-mix(in_oklch,var(--status-success-fg)_28%,transparent)]",
    dot: "bg-[var(--status-success-fg)]",
  },
  warning: {
    container:
      "bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] border-[color-mix(in_oklch,var(--status-warning-fg)_28%,transparent)]",
    dot: "bg-[var(--status-warning-fg)]",
  },
  danger: {
    container:
      "bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)] border-[color-mix(in_oklch,var(--status-danger-fg)_28%,transparent)]",
    dot: "bg-[var(--status-danger-fg)]",
  },
};

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ tone = "neutral", withDot = false, className = "", children, ...rest }, ref) => {
    const styleSet = TONE_STYLES[tone];
    return (
      <span
        ref={ref}
        data-ui-v2="badge"
        className={[
          "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border type-caption whitespace-nowrap shrink-0 select-none",
          styleSet.container,
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...rest}
      >
        {withDot && (
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${styleSet.dot}`}
          />
        )}
        <span className="truncate">{children}</span>
      </span>
    );
  }
);

Badge.displayName = "Badge";
export default Badge;
