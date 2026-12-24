import { memo, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { Maximize2Icon, Trash2Icon } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { setCell, updateDatabase } from "@/lib/databases"
import { renamePage } from "@/lib/pages"
import type { Page } from "@/lib/page-tree"
import {
  addOption,
  changeColumn,
  getValue,
  type Column,
  type ColumnType,
  type Row,
  type Value,
  type Values,
  type View,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { ButtonCell } from "./button-cell"
import { Cell, InputCell } from "./cells"
import { AddColumnButton, ColumnHeader } from "./column-header"
import { trashRow } from "./cards"
import { TableFooter } from "./table-footer"
import { RowDropLine, RowGrip, RowOrderArea, useRowDrop } from "./row-drag"

const PAGE_SIZE = 100
const MIN_WIDTH = 80
const defaultWidths: Record<ColumnType, number> = {
  title: 280,
  text: 200,
  number: 120,
  date: 140,
  select: 150,
  multi: 200,
  checkbox: 110,
  url: 200,
  relation: 200,
  rollup: 150,
  formula: 150,
  button: 150,
}

const widthOf = (column: Column) => column.width ?? defaultWidths[column.type]

export function TableView({
  databaseId,
  pages,
  view,
  columns,
  rows,
}: {
  databaseId: string
  pages: Page[]
  view: View
  columns: Column[]
  rows: Row[]
}) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [openColumn, setOpenColumn] = useState<string | null>(null)
  return (
    <RowOrderArea pages={pages} rows={rows} sorted={view.sorts.length > 0}>
      {/* Pegangan baris ada di ruang kosong di kiri tabel. */}
      <div className="-ml-5 overflow-x-auto pl-5">
        <table
          style={{ width: columns.reduce((sum, c) => sum + widthOf(c), 48) }}
          className="min-w-full table-fixed border-collapse text-left"
        >
          <colgroup>
            {columns.map((column) => (
              <col key={column.id} style={{ width: widthOf(column) }} />
            ))}
            <col />
          </colgroup>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th
                  key={column.id}
                  scope="col"
                  className="relative border-r border-b p-0"
                >
                  <ColumnHeader
                    databaseId={databaseId}
                    viewId={view.id}
                    column={column}
                    columns={columns}
                    sort={view.sorts.find((s) => s.column === column.id)}
                    open={openColumn === column.id}
                    onOpenChange={(open) =>
                      setOpenColumn(open ? column.id : null)
                    }
                  />
                  <ResizeHandle
                    index={index}
                    onResize={(width) =>
                      updateDatabase(
                        databaseId,
                        changeColumn(column.id, () => ({ width }))
                      )
                    }
                  />
                </th>
              ))}
              <th className="min-w-12 border-b p-0">
                <AddColumnButton
                  databaseId={databaseId}
                  columns={columns}
                  onAdded={setOpenColumn}
                />
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((row) => (
              <TableRow
                key={row.page.id}
                databaseId={databaseId}
                columns={columns}
                page={row.page}
                values={row.values}
              />
            ))}
          </tbody>
          <TableFooter
            databaseId={databaseId}
            view={view}
            columns={columns}
            rows={rows}
          />
        </table>
      </div>

      {rows.length > limit && (
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => setLimit((n) => n + PAGE_SIZE)}
        >
          Tampilkan {Math.min(PAGE_SIZE, rows.length - limit)} baris lagi
        </Button>
      )}
    </RowOrderArea>
  )
}

function ResizeHandle({
  index,
  onResize,
}: {
  index: number
  onResize: (width: number) => void
}) {
  const drag = useRef<{ start: number; width: number; table: number } | null>(
    null
  )
  const widthAt = (x: number) =>
    Math.max(
      MIN_WIDTH,
      Math.round(drag.current!.width + x - drag.current!.start)
    )
  return (
    <div
      aria-hidden
      className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none hover:bg-ring/50"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {
          start: event.clientX,
          width: event.currentTarget.parentElement!.offsetWidth,
          table: parseFloat(event.currentTarget.closest("table")!.style.width),
        }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        // Langsung ke elemen: menggambar ulang tabel tiap piksel terlalu berat.
        const table = event.currentTarget.closest("table")!
        const col = table.querySelectorAll("col")[index]
        const width = widthAt(event.clientX)
        col.style.width = `${width}px`
        table.style.width = `${drag.current.table + width - drag.current.width}px`
      }}
      onPointerUp={(event) => {
        if (!drag.current) return
        const width = widthAt(event.clientX)
        const changed = width !== drag.current.width
        drag.current = null
        if (changed) onResize(width)
      }}
    />
  )
}

const sameValue = (a: Value | undefined, b: Value | undefined) =>
  a === b ||
  (Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((item, i) => item === b[i]))

/** Hasil hitungan selalu objek baru, jadi yang dibandingkan isinya. */
function sameRow(a: RowProps, b: RowProps) {
  return (
    a.databaseId === b.databaseId &&
    a.columns === b.columns &&
    a.page === b.page &&
    (a.values === b.values ||
      a.columns.every(({ id }) => sameValue(a.values[id], b.values[id])))
  )
}

type RowProps = {
  databaseId: string
  columns: Column[]
  page: Page
  values: Values
}

const TableRow = memo(function TableRow({
  databaseId,
  columns,
  page,
  values,
}: RowProps) {
  const name = page.title || "Tanpa judul"
  const { setDropRef, side, isDragging } = useRowDrop(page.id)
  return (
    <tr
      ref={setDropRef}
      className={cn(
        "group/row relative hover:bg-muted/40",
        isDragging && "opacity-40"
      )}
    >
      {columns.map((column) => {
        const value = getValue({ page, values }, column)
        return (
          <td key={column.id} className="border-r border-b p-0">
            {column.type === "title" ? (
              <div className="relative flex items-center">
                <RowGrip
                  row={{ page, values }}
                  className="absolute inset-y-0 -left-5"
                />
                {page.icon && (
                  <span aria-hidden className="pl-2 text-sm">
                    {page.icon}
                  </span>
                )}
                <InputCell
                  column={column}
                  value={value}
                  rowName={name}
                  onChange={(next) => renamePage(page.id, String(next ?? ""))}
                />
                <div className="absolute inset-y-0 right-1 flex items-center gap-1 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100">
                  <Link
                    to="/p/$pageId"
                    params={{ pageId: page.id }}
                    aria-label={`Buka ${name}`}
                    title="Buka sebagai halaman"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "icon-xs" }),
                      "bg-background dark:bg-background"
                    )}
                  >
                    <Maximize2Icon />
                  </Link>
                  <Button
                    variant="outline"
                    size="icon-xs"
                    aria-label={`Hapus ${name}`}
                    title="Pindahkan ke sampah"
                    className="bg-background dark:bg-background"
                    onClick={() => void trashRow(page)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              </div>
            ) : column.type === "button" ? (
              <ButtonCell
                databaseId={databaseId}
                row={page.id}
                column={column}
                rowName={name}
              />
            ) : (
              <Cell
                column={column}
                value={value}
                rowName={name}
                onChange={(next) => setCell(databaseId, page.id, column, next)}
                onCreateOption={(option) =>
                  updateDatabase(databaseId, addOption(column.id, option))
                }
              />
            )}
          </td>
        )
      })}
      <td className="border-b">
        <RowDropLine side={side} />
      </td>
    </tr>
  )
}, sameRow)
