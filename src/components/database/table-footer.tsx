import { CheckIcon } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { updateDatabase } from "@/lib/databases"
import { calculationsFor, footerText } from "@/lib/summary"
import {
  changeView,
  getValue,
  type Calculation,
  type Column,
  type Row,
  type View,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import type { Pin } from "./pin"
import { useTableLock } from "./table-lock"

/** Pilih hitungan di bawah sebuah kolom; null menghapusnya. */
export const chooseCalculation = (
  databaseId: string,
  viewId: string,
  column: string,
  calculation: Calculation | null
) =>
  updateDatabase(
    databaseId,
    changeView(viewId, ({ calculations = {} }) => {
      const next = { ...calculations }
      if (calculation) next[column] = calculation
      else delete next[column]
      return { calculations: next }
    })
  )

/** Hasil hitungan yang dipilih untuk kolom ini, atau null. */
export function columnTotal(view: View, column: Column, rows: Row[]) {
  const calculation = view.calculations?.[column.id]
  if (!calculation || column.error) return null
  return footerText(
    calculation,
    column,
    rows.map((row) => getValue(row, column))
  )
}

/**
 * Jumlah baris bisa menempati kaki kolom pertama, supaya tidak perlu satu baris
 * lagi di bawah tabelnya.
 */
export const countInFooter = (view: View, [first]: Column[]) =>
  first !== undefined &&
  first.type !== "button" &&
  !view.calculations?.[first.id]

/** Hitungan di bawah tiap kolom, atas semua baris yang lolos filter. */
export function TableFooter({
  databaseId,
  view,
  columns,
  rows,
  count,
  gutter,
  pin,
}: {
  databaseId: string
  view: View
  columns: Column[]
  rows: Row[]
  /** Jumlah barisnya, ditulis selama kolom pertama belum punya hitungan. */
  count?: string
  /** Sel pertama untuk kolom centang, bila ada. */
  gutter: React.ReactNode
  /** Letak sel kolom ke sekian bila kolomnya dibekukan. */
  pin: (index: number) => Pin
}) {
  const lock = useTableLock()
  const choose = (column: string, calculation: Calculation | null) =>
    chooseCalculation(databaseId, view.id, column, calculation)
  return (
    <tfoot>
      <tr className="group/footer">
        {gutter}
        {columns.map((column, index) => {
          const pinned = pin(index)
          const calculation = view.calculations?.[column.id]
          const result = columnTotal(view, column, rows)
          const counted =
            index === 0 && countInFooter(view, columns) ? count : undefined
          if (column.type === "button")
            return <td key={column.id} {...pinned} />
          return (
            <td
              key={column.id}
              style={pinned.style}
              className={cn("p-0", pinned.className)}
            >
              <DropdownMenu>
                <DropdownMenuTrigger
                  disabled={lock.setup}
                  aria-label={
                    result
                      ? `${column.name} calculation: ${result.label} ${result.text}`
                      : `Calculate ${column.name}`
                  }
                  className={cn(
                    "flex h-8 w-full items-center justify-end gap-1.5 px-2 text-xs text-muted-foreground outline-none focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset enabled:hover:bg-muted data-popup-open:opacity-100",
                    counted && "justify-start",
                    !result && !counted && lock.setup && "invisible",
                    !result &&
                      !counted &&
                      "opacity-0 group-hover/footer:opacity-100 pointer-coarse:opacity-100"
                  )}
                >
                  {result ? (
                    <>
                      <span className="truncate">{result.label}</span>
                      <span className="shrink-0 text-foreground tabular-nums">
                        {result.text}
                      </span>
                    </>
                  ) : counted ? (
                    <span className="truncate" data-tip={counted}>
                      {counted}
                    </span>
                  ) : (
                    "Calculate"
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => choose(column.id, null)}>
                    None
                    {!result && <CheckIcon className="ml-auto" />}
                  </DropdownMenuItem>
                  {calculationsFor(column).map(([id, label]) => (
                    <DropdownMenuItem
                      key={id}
                      onClick={() => choose(column.id, id)}
                    >
                      <span className="truncate">{label}</span>
                      {result && id === calculation && (
                        <CheckIcon className="ml-auto" />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </td>
          )
        })}
        <td />
      </tr>
    </tfoot>
  )
}
