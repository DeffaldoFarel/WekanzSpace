import { Checkbox } from "@/components/ui/checkbox"
import { formatValue, valueType } from "@/lib/table"
import { cn } from "@/lib/utils"
import type { CellProps } from "./cells"

/** Hasil rumus atau ringkasan: hanya untuk dibaca. */
export function ComputedCell({
  column,
  value,
  rowName,
  wrap,
}: Pick<CellProps, "column" | "value" | "rowName" | "wrap">) {
  const type = valueType(column)
  const label = `${column.name}, ${rowName}`
  if (column.error) {
    return (
      <p
        title={column.error}
        className="flex min-h-9 items-center px-2 text-sm text-muted-foreground"
      >
        {wrap ? column.error : "–"}
      </p>
    )
  }
  if (type === "checkbox") {
    return (
      <div className="flex h-9 items-center px-2">
        <Checkbox disabled aria-label={label} checked={value === true} />
      </div>
    )
  }
  const text = formatValue(column, value)
  return (
    <div
      role="group"
      aria-label={label}
      title={text || undefined}
      className={cn(
        "flex min-h-9 items-center gap-2 px-2 text-sm",
        type === "number" && "tabular-nums"
      )}
    >
      {column.percent && typeof value === "number" && (
        <span aria-hidden className="h-1.5 max-w-16 flex-1 bg-muted">
          <span
            className="block h-full bg-primary"
            style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
          />
        </span>
      )}
      <span
        className={wrap ? "py-1 break-words whitespace-pre-wrap" : "truncate"}
      >
        {text}
      </span>
    </div>
  )
}
