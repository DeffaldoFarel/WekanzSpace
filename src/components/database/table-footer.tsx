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

/** Hitungan di bawah tiap kolom, atas semua baris yang lolos filter. */
export function TableFooter({
  databaseId,
  view,
  columns,
  rows,
  gutter,
  pin,
}: {
  databaseId: string
  view: View
  columns: Column[]
  rows: Row[]
  /** Sel pertama untuk kolom centang, bila ada. */
  gutter: React.ReactNode
  /** Letak sel kolom ke sekian bila kolomnya dibekukan. */
  pin: (index: number) => Pin
}) {
  const choose = (column: string, calculation: Calculation | null) =>
    updateDatabase(
      databaseId,
      changeView(view.id, ({ calculations = {} }) => {
        const next = { ...calculations }
        if (calculation) next[column] = calculation
        else delete next[column]
        return { calculations: next }
      })
    )
  return (
    <tfoot>
      <tr className="group/footer">
        {gutter}
        {columns.map((column, index) => {
          const pinned = pin(index)
          const calculation = view.calculations?.[column.id]
          const result =
            calculation && !column.error
              ? footerText(
                  calculation,
                  column,
                  rows.map((row) => getValue(row, column))
                )
              : null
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
                  aria-label={
                    result
                      ? `Hitungan ${column.name}: ${result.label} ${result.text}`
                      : `Hitung isi ${column.name}`
                  }
                  className={cn(
                    "flex h-8 w-full items-center justify-end gap-1.5 px-2 text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:opacity-100",
                    !result &&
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
                  ) : (
                    "Hitung"
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => choose(column.id, null)}>
                    Tanpa hitungan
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
