import React from "react";

export type CardPadding = "compact" | "comfortable" | "none";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: CardPadding;
  subtle?: boolean;
}

const PADDING_STYLES: Record<CardPadding, string> = {
  none: "p-0",
  compact: "p-[12px]",
  comfortable: "p-[16px]",
};

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ padding = "compact", subtle = false, className = "", children, ...rest }, ref) => {
    return (
      <div
        ref={ref}
        data-ui-v2="card"
        className={[
          subtle
            ? "bg-[var(--sys-surface-subtle)]"
            : "bg-[var(--sys-surface-default)]",
          "border border-[var(--sys-border-default)] rounded-lg text-[var(--sys-fg-primary)]",
          PADDING_STYLES[padding],
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...rest}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";
export default Card;
