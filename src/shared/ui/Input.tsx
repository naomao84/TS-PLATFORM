import React from "react";

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  density?: "compact" | "comfortable";
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  error?: boolean;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      density,
      leftIcon,
      rightSlot,
      error = false,
      containerClassName = "",
      className = "",
      ...rest
    },
    ref
  ) => {
    const heightClass =
      density === "comfortable"
        ? "h-[36px]"
        : density === "compact"
          ? "h-[32px]"
          : "h-[var(--density-control-height,32px)]";

    return (
      <div
        data-ui-v2="input-wrapper"
        className={[
          "relative inline-flex items-center w-full rounded-md bg-[var(--sys-surface-default)] transition-shadow duration-150",
          heightClass,
          error
            ? "border border-[var(--status-danger-fg)] focus-within:ring-2 focus-within:ring-[var(--status-danger-fg)]"
            : "border border-[var(--sys-border-default)] focus-within:border-[var(--sys-accent)] focus-within:ring-2 focus-within:ring-[var(--sys-accent)]",
          containerClassName,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {leftIcon && (
          <span className="pl-2.5 pr-1 text-[var(--sys-fg-muted)] inline-flex items-center shrink-0 pointer-events-none">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          data-ui-v2="input"
          className={[
            "w-full h-full bg-transparent text-[var(--sys-fg-primary)] placeholder:text-[var(--sys-fg-muted)] type-control focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed",
            leftIcon ? "pl-1.5" : "pl-2.5",
            rightSlot ? "pr-1.5" : "pr-2.5",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...rest}
        />
        {rightSlot && (
          <span className="pr-2 pl-1 inline-flex items-center shrink-0">
            {rightSlot}
          </span>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
export default Input;
