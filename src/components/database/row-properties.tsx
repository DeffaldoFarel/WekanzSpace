import { errorMessage } from "@/lib/baseforge"
import {
  setValue,
  updateDatabase,
  useRowValues,
  type Database,
} from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import { addOption, getValue } from "@/lib/table"
import { Cell } from "./cells"
import { ColumnIcon } from "./column-header"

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
  const rows = useRowValues(database.id)
  if (rows.isError && !rows.data) {
    return (
      <p className="mb-6 px-5 text-sm text-muted-foreground sm:px-14">
        Kolom gagal dimuat. {errorMessage(rows.error)}
      </p>
    )
  }
  if (!rows.data) return null
  const values = rows.data[page.id]?.value ?? {}
  const columns = database.columns.filter((c) => c.type !== "title")
  if (columns.length === 0) return null

  return (
    <div
      inert={!editable}
      role="group"
      aria-label="Kolom"
      className="mx-5 mb-6 border-b pb-4 sm:mx-14"
    >
      {columns.map((column) => (
        <div key={column.id} className="flex items-center">
          <div className="flex w-36 shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <ColumnIcon type={column.type} />
            <span className="truncate">{column.name || "Tanpa nama"}</span>
          </div>
          <div className="min-w-0 flex-1 hover:bg-muted/40">
            <Cell
              wrap
              column={column}
              value={getValue({ page, values }, column)}
              rowName={page.title || "Tanpa judul"}
              onChange={(next) =>
                setValue(database.id, page.id, column.id, next)
              }
              onCreateOption={(option) =>
                updateDatabase(database.id, addOption(column.id, option))
              }
            />
          </div>
        </div>
      ))}
    </div>
  )
}
