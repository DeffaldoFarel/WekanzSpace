import { summarizeCells } from "@/lib/summary"
import type { Column, Row } from "@/lib/table"

/** Hitungan sel yang sedang dipilih, melayang di kanan bawah layar. */
export function CellSummary({
  rows,
  columns,
}: {
  rows: Row[]
  columns: Column[]
}) {
  return (
    // Tanpa tinggi, supaya halamannya tidak bergeser selama memilih.
    <div className="pointer-events-none sticky bottom-12 z-20 flex h-0 justify-end">
      <dl
        role="status"
        aria-label="Selected cells"
        className="flex h-8 max-w-full items-center gap-3 overflow-hidden border bg-popover px-2.5 text-xs whitespace-nowrap shadow-md"
      >
        {summarizeCells(columns, rows).map(({ label, text }) => (
          <div key={label} className="flex gap-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
