import { errorMessage } from "@/lib/baseforge"
import {
  setCell,
  updateDatabase,
  useNumbering,
  useTable,
  type Database,
} from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import { addOption, getValue } from "@/lib/table"
import { ButtonCell } from "./button-cell"
import { Cell } from "./cells"
import { ColumnIcon } from "./column-icon"

/** Kolom tabel di atas isi halaman, saat sebuah baris dibuka sebagai halaman. */
export function RowProperties({
  database,
  page,
  editable,
}: {
  database: Database
  page: Page
  editable: boolean
}) {
  const table = useTable(database.id)
  useNumbering(database.id, table.readRow)
  if (table.error) {
    return (
      <p className="mb-6 px-5 text-sm text-muted-foreground sm:px-14">
        Couldn’t load the columns. {errorMessage(table.error)}
      </p>
    )
  }
  if (!table.readRow) return null
  const row = table.readRow(page)
  const columns = table.columns.filter(
    (column) =>
      column.type !== "title" &&
      // Isi sisi balik ada di baris lain, jadi tidak bisa menjadi pola, dan
      // tombol baru berguna di baris yang dibuat dari template.
      !(page.template && (column.relation?.column || column.type === "button"))
  )
  if (columns.length === 0) return null

  return (
    <div
      inert={!editable}
      role="group"
      aria-label="Columns"
      className="mx-5 mb-6 border-b pb-4 sm:mx-14"
    >
      {columns.map((column) => (
        <div key={column.id} className="flex items-center">
          <div className="flex w-36 shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <ColumnIcon {...column} />
            <span className="truncate">{column.name || "Untitled"}</span>
          </div>
          <div className="min-w-0 flex-1 hover:bg-muted/40">
            {column.type === "button" ? (
              <ButtonCell
                databaseId={database.id}
                row={page}
                column={column}
                value={row.values[column.id]}
                rowName={page.title || "Untitled"}
              />
            ) : (
              <Cell
                lines={0}
                column={column}
                value={getValue(row, column)}
                rowName={page.title || "Untitled"}
                rowId={page.id}
                onChange={(next) => setCell(database.id, page.id, column, next)}
                onCreateOption={(option) =>
                  updateDatabase(database.id, addOption(column.id, option))
                }
              />
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
