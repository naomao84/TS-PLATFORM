import React from "react";
import { ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  density?: "compact" | "comfortable";
  options?: SelectOption[];
  error?: boolean;
  containerClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      density,
      options,
      error = false,
      containerClassName = "",
      className = "",
      children,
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
        data-ui-v2="select-wrapper"
        className={[
          "relative inline-flex items-center rounded-md bg-[var(--sys-surface-default)] transition-shadow duration-150",
          heightClass,
          error
            ? "border border-[var(--status-danger-fg)] focus-within:ring-2 focus-within:ring-[var(--status-danger-fg)]"
            : "border border-[var(--sys-border-default)] focus-within:border-[var(--sys-accent)] focus-within:ring-2 focus-within:ring-[var(--sys-accent)]",
          containerClassName,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <select
          ref={ref}
          data-ui-v2="select"
          className={[
            "w-full h-full appearance-none bg-transparent pl-2.5 pr-7 text-[var(--sys-fg-primary)] type-control focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...rest}
        >
          {options
            ? options.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  disabled={opt.disabled}
                  className="bg-[var(--sys-surface-default)] text-[var(--sys-fg-primary)]"
                >
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="w-3.5 h-3.5 text-[var(--sys-fg-muted)] absolute right-2 pointer-events-none shrink-0"
        />
      </div>
    );
  }
);

Select.displayName = "Select";
export default Select;
