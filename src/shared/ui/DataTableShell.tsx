import React from "react";

export interface DataTableColumn<T = any> {
  key: string;
  header: React.ReactNode;
  width?: number | string;
  align?: "left" | "center" | "right";
  isNumeric?: boolean;
  render?: (row: T, rowIndex: number) => React.ReactNode;
}

export interface DataTableShellProps<T = any> {
  columns?: DataTableColumn<T>[];
  data?: T[];
  rowKey?: (row: T, index: number) => string;
  onRowClick?: (row: T, index: number) => void;
  emptyMessage?: React.ReactNode;
  density?: "compact" | "comfortable";
  className?: string;
  /** Optional custom table children when wrapping existing <thead> / <tbody> */
  children?: React.ReactNode;
}

export function DataTableShell<T = any>({
  columns,
  data,
  rowKey,
  onRowClick,
  emptyMessage = "표시할 데이터가 없습니다.",
  density,
  className = "",
  children,
}: DataTableShellProps<T>) {
  return (
    <div
      data-ui-v2="data-table-shell"
      data-density={density}
      className={[
        "w-full overflow-auto rounded-lg border border-[var(--sys-border-default)] bg-[var(--sys-surface-default)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <table className="w-full border-collapse text-left">
        {children ? (
          children
        ) : (
          <>
            <thead className="sticky top-0 z-10 bg-[var(--sys-surface-subtle)] border-b border-[var(--sys-border-default)]">
              <tr style={{ height: "var(--density-header-height, 34px)" }}>
                {(columns || []).map((col) => (
                  <th
                    key={col.key}
                    style={{
                      width: col.width,
                      paddingLeft: "var(--density-cell-px, 8px)",
                      paddingRight: "var(--density-cell-px, 8px)",
                    }}
                    className={[
                      "type-control text-[var(--sys-fg-secondary)] select-none whitespace-nowrap",
                      col.align === "right" || col.isNumeric
                        ? "text-right"
                        : col.align === "center"
                          ? "text-center"
                          : "text-left",
                    ].join(" ")}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sys-border-default)]">
              {!data || data.length === 0 ? (
                <tr>
                  <td
                    colSpan={(columns || []).length || 1}
                    className="py-8 text-center type-caption text-[var(--sys-fg-muted)]"
                  >
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                data.map((row, rIdx) => {
                  const key = rowKey ? rowKey(row, rIdx) : String(rIdx);
                  return (
                    <tr
                      key={key}
                      onClick={() => onRowClick?.(row, rIdx)}
                      style={{ height: "var(--density-row-height, 30px)" }}
                      className={[
                        "transition-colors duration-100 hover:bg-[var(--sys-surface-subtle)]",
                        onRowClick ? "cursor-pointer" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {(columns || []).map((col) => (
                        <td
                          key={col.key}
                          style={{
                            paddingLeft: "var(--density-cell-px, 8px)",
                            paddingRight: "var(--density-cell-px, 8px)",
                            paddingTop: "var(--density-cell-py, 4px)",
                            paddingBottom: "var(--density-cell-py, 4px)",
                          }}
                          className={[
                            "type-grid-cell text-[var(--sys-fg-primary)]",
                            col.isNumeric
                              ? "num-cell"
                              : col.align === "right"
                                ? "text-right"
                                : col.align === "center"
                                  ? "text-center"
                                  : "text-left",
                          ].join(" ")}
                        >
                          {col.render
                            ? col.render(row, rIdx)
                            : (row as any)?.[col.key]}
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </>
        )}
      </table>
    </div>
  );
}

export default DataTableShell;
