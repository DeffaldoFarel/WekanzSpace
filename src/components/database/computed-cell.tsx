import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { useToday } from "@/lib/clock"
import { filledPart, type NumberFormat } from "@/lib/number-format"
import { formatValue, valueType, type Value } from "@/lib/table"
import { cn } from "@/lib/utils"
import { barColors, boxLines, readOnlyClass, textLines } from "./cell-class"
import type { CellProps } from "./cells"

/** Batang atau cincin di depan angka kolom kemajuan. */
export function ProgressBar({
  format,
  value,
  from,
}: {
  format?: NumberFormat
  value: Value
  /** Nilai sebelum diedit, tempat batangnya berangkat. */
  from?: Value
}) {
  if (format?.style !== "progress" || typeof value !== "number") return null
  const filled = filledPart(value, format)
  const color = format.color && barColors[format.color]
  const isEdited = typeof from === "number"
  const start = isEdited
    ? ({ "--from": filledPart(from, format) } as React.CSSProperties)
    : undefined
  const glide = cn("glide", isEdited && "glide-from")
  if (format.look === "ring") {
    return (
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        fill="none"
        strokeWidth={3}
        className={cn("size-4 shrink-0 -rotate-90 self-center", color)}
      >
        <circle cx={8} cy={8} r={6} className="stroke-muted" />
        <circle
          cx={8}
          cy={8}
          r={6}
          pathLength={100}
          strokeDasharray={`${filled} 100`}
          className={cn(glide, "stroke-(--bar,var(--primary))")}
          style={start}
        />
      </svg>
    )
  }
  return (
    <span
      aria-hidden
      className={cn(
        "h-1.5 flex-1 self-center bg-muted",
        !format.hideNumber && "max-w-16",
        color
      )}
    >
      <span
        className={cn(glide, "block h-full bg-(--bar,var(--primary))")}
        style={{ width: `${filled}%`, ...start }}
      />
    </span>
  )
}

/** Hasil rumus atau ringkasan: hanya untuk dibaca. */
export const ComputedCell = (props: ComputedProps) =>
  props.column.dates?.date === "relative" ? (
    <DailyCell {...props} />
  ) : (
    <Result {...props} />
  )

/** "Today" ikut berganti saat harinya berganti. */
function DailyCell(props: ComputedProps) {
  useToday()
  return <Result {...props} />
}

type ComputedProps = Pick<CellProps, "column" | "value" | "rowName" | "lines">
function Result({ column, value, rowName, lines = 1 }: ComputedProps) {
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
    const Box = column.appearance === "toggle" ? Switch : Checkbox
    return (
      <div data-cell tabIndex={-1} className={readOnlyClass}>
        <Box disabled aria-label={label} checked={value === true} />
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
      <span
        className={cn(textLines(lines), column.format?.hideNumber && "sr-only")}
      >
        {text}
      </span>
    </div>
  )
}
