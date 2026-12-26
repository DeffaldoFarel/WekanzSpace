import { Checkbox } from "@/components/ui/checkbox"
import type { NumberFormat } from "@/lib/number-format"
import { formatValue, valueType, type Value } from "@/lib/table"
import { cn } from "@/lib/utils"
import { boxLines, readOnlyClass, textLines } from "./cell-class"
import type { CellProps } from "./cells"

/** Batang di depan angka kolom kemajuan. */
export const ProgressBar = ({
  format,
  value,
}: {
  format?: NumberFormat
  value: Value
}) =>
  format?.style === "progress" &&
  typeof value === "number" && (
    <span aria-hidden className="h-1.5 max-w-16 flex-1 self-center bg-muted">
      <span
        className="block h-full bg-primary"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </span>
  )

/** Hasil rumus atau ringkasan: hanya untuk dibaca. */
export function ComputedCell({
  column,
  value,
  rowName,
  lines = 1,
}: Pick<CellProps, "column" | "value" | "rowName" | "lines">) {
  const type = valueType(column)
  const label = `${column.name}, ${rowName}`
  if (column.error) {
    return (
      <p
        data-cell
        tabIndex={-1}
        data-tip={column.error}
        aria-description={column.error}
        className={cn(readOnlyClass, "text-muted-foreground")}
      >
        {lines === 0 ? column.error : "–"}
      </p>
    )
  }
  if (type === "checkbox") {
    return (
      <div data-cell tabIndex={-1} className={readOnlyClass}>
        <Checkbox disabled aria-label={label} checked={value === true} />
      </div>
    )
  }
  const text = formatValue(column, value)
  return (
    <div
      data-cell
      tabIndex={-1}
      role="group"
      aria-label={label}
      data-tip={text || undefined}
      className={cn(
        readOnlyClass,
        "gap-2",
        boxLines(lines),
        type === "number" && "tabular-nums"
      )}
    >
      {type === "number" && (
        <ProgressBar format={column.format} value={value} />
      )}
      <span className={textLines(lines)}>{text}</span>
    </div>
  )
}
