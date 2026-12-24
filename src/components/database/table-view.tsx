import { memo, useCallback, useEffect, useRef, useState } from "react"
import { PanelRightOpenIcon, Trash2Icon } from "lucide-react"
import { RowLink } from "@/components/row-link"
import { Button, buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { setCell, updateDatabase } from "@/lib/databases"
import { moveInGrid } from "@/lib/grid"
import { renamePage } from "@/lib/pages"
import type { Page } from "@/lib/page-tree"
import { useOpenedRow } from "@/lib/row-panel"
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
import { useWidth } from "@/lib/use-width"
import { cn } from "@/lib/utils"
import { ButtonCell } from "./button-cell"
import { Cell, InputCell } from "./cells"
import { AddColumnButton, ColumnHeader } from "./column-header"
import { AddRowButton, trashRow } from "./cards"
import { GRIP, GUTTER, pinned, pinnedGutter, type Pin } from "./pin"
import { RowSelection } from "./row-selection"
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
const totalWidth = (columns: Column[]) =>
  columns.reduce((sum, column) => sum + widthOf(column), 0)

/** Banyaknya kolom yang dibekukan, dihitung dari kiri. */
function countFrozen(view: View, columns: Column[], allColumns: Column[]) {
  // Kolom batasnya bisa sedang disembunyikan; yang di kirinya tetap beku.
  const end = allColumns.findIndex((c) => c.id === view.frozen)
  return columns.filter((c) => allColumns.indexOf(c) <= end).length
}

/** Letak sel kolom ke `index`, bila termasuk `frozen` kolom yang dibekukan. */
const pinOf = (columns: Column[], frozen: number, index: number): Pin =>
  index < frozen
    ? pinned(GUTTER + totalWidth(columns.slice(0, index)), index === frozen - 1)
    : {}

const NONE: ReadonlySet<string> = new Set()

export function TableView({
  databaseId,
  pages,
  view,
  columns,
  allColumns,
  rows,
  selectable,
  naming,
  onNamed,
  adding,
  onAdd,
}: {
  databaseId: string
  pages: Page[]
  view: View
  /** Hanya yang tampil. */
  columns: Column[]
  allColumns: Column[]
  rows: Row[]
  /** Kartu di halaman ringkasan terlalu sempit untuk memilih baris. */
  selectable: boolean
  /** Baris baru yang namanya langsung siap diketik. */
  naming: string | null
  onNamed: () => void
  /** Baris sebelumnya masih dibuat. */
  adding: boolean
  onAdd: () => void
}) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [openColumn, setOpenColumn] = useState<string | null>(null)
  const [marked, setMarked] = useState(NONE)
  const [area, areaWidth] = useWidth()
  const table = useRef<HTMLTableElement>(null)
  const openedRow = useOpenedRow()

  // Baris baru ada di urutan terakhir, yang mungkin belum ikut ditampilkan.
  const newest = naming ? rows.findIndex((r) => r.page.id === naming) + 1 : 0
  if (newest > limit) setLimit(newest)
  useEffect(() => {
    if (!naming) return
    const name = table.current?.querySelector<HTMLElement>(
      `[data-row="${naming}"] [data-name] [data-cell]`
    )
    if (!name) return
    name.click()
    onNamed()
  }, [naming, onNamed, rows, limit])

  // Yang sudah tidak tampil tidak ikut diubah atau dihapus.
  const selected =
    marked.size > 0 ? rows.filter((r) => marked.has(r.page.id)) : []
  const select = useCallback(
    (id: string, on: boolean) =>
      setMarked((current) => {
        const next = new Set(current)
        if (on) next.add(id)
        else next.delete(id)
        return next
      }),
    []
  )
  const clear = () => setMarked(NONE)

  const wanted = selectable ? countFrozen(view, columns, allColumns) : 0
  const frozenWidth = totalWidth(columns.slice(0, wanted))
  // Di layar sempit kolom beku akan menutupi kolom lainnya.
  const frozen = frozenWidth < areaWidth * 0.7 ? wanted : 0
  const pin = (index: number) => pinOf(columns, frozen, index)
  const gutter = frozen > 0 ? pinnedGutter : {}

  return (
    <RowOrderArea pages={pages} rows={rows} sorted={view.sorts.length > 0}>
      <div
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return
          if (!event.currentTarget.contains(event.target as Node)) return
          if (selected.length === 0) return
          event.preventDefault()
          clear()
        }}
      >
        {/* Pegangan dan kotak centang baris ada di ruang kosong di kiri tabel. */}
        <div
          ref={area}
          className={cn(
            "-ml-5 overflow-x-auto pl-5",
            selectable && "sm:-ml-12"
          )}
          style={
            frozen > 0
              ? { scrollPaddingLeft: GRIP + GUTTER + frozenWidth }
              : undefined
          }
        >
          <table
            ref={table}
            style={{
              width: totalWidth(columns) + 48 + (selectable ? GUTTER : 0),
            }}
            className="min-w-full table-fixed border-separate border-spacing-0 text-left"
          >
            <colgroup>
              {selectable && <col style={{ width: GUTTER }} />}
              {columns.map((column) => (
                <col key={column.id} style={{ width: widthOf(column) }} />
              ))}
              <col />
            </colgroup>
            <thead>
              <tr className="group/head">
                {selectable && (
                  <th
                    style={gutter.style}
                    className={cn("p-0", gutter.className)}
                  >
                    <SelectBox
                      label="Select all rows"
                      checked={
                        rows.length > 0 && selected.length === rows.length
                      }
                      shown={selected.length > 0}
                      className="group-hover/head:opacity-100"
                      onChange={(on) =>
                        setMarked(
                          on ? new Set(rows.map((r) => r.page.id)) : NONE
                        )
                      }
                    />
                  </th>
                )}
                {columns.map((column, index) => (
                  <th
                    key={column.id}
                    scope="col"
                    style={pin(index).style}
                    className={cn(
                      "relative border-r border-b p-0",
                      pin(index).className
                    )}
                  >
                    <ColumnHeader
                      databaseId={databaseId}
                      view={view}
                      column={column}
                      columns={columns}
                      allColumns={allColumns}
                      onInserted={setOpenColumn}
                      open={openColumn === column.id}
                      onOpenChange={(open) =>
                        setOpenColumn(open ? column.id : null)
                      }
                    />
                    <ResizeHandle
                      index={index + (selectable ? 1 : 0)}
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
                    columns={allColumns}
                    onAdded={setOpenColumn}
                  />
                </th>
              </tr>
            </thead>
            <tbody onKeyDown={moveInGrid}>
              {rows.slice(0, limit).map((row) => (
                <TableRow
                  key={row.page.id}
                  databaseId={databaseId}
                  columns={columns}
                  page={row.page}
                  values={row.values}
                  lines={view.lines ?? 1}
                  frozen={frozen}
                  selectable={selectable}
                  selected={marked.has(row.page.id)}
                  selecting={selected.length > 0}
                  opened={openedRow === row.page.id}
                  onSelect={select}
                />
              ))}
              {selectable && rows.length <= limit && (
                <tr>
                  <td style={gutter.style} className={gutter.className} />
                  <td colSpan={columns.length + 1} className="border-b p-0">
                    <AddRowButton
                      data-cell
                      // Bukan `disabled`, yang melepas fokusnya: menu sel yang
                      // sedang menutup akan merebutnya dari nama baris baru.
                      aria-disabled={adding}
                      // Tetap terlihat walau tabelnya digulir ke samping.
                      className="sticky w-fit min-w-40"
                      style={{ left: GUTTER }}
                      onClick={onAdd}
                    />
                  </td>
                </tr>
              )}
            </tbody>
            <TableFooter
              databaseId={databaseId}
              view={view}
              columns={columns}
              rows={rows}
              pin={pin}
              gutter={
                selectable && (
                  <td style={gutter.style} className={gutter.className} />
                )
              }
            />
          </table>
        </div>
        {selected.length > 0 && (
          <RowSelection
            databaseId={databaseId}
            columns={allColumns}
            rows={selected}
            onClear={clear}
          />
        )}
      </div>

      {rows.length > limit && (
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => setLimit((n) => n + PAGE_SIZE)}
        >
          Show {Math.min(PAGE_SIZE, rows.length - limit)} more rows
        </Button>
      )}
    </RowOrderArea>
  )
}

/** Kotak centang di ruang kiri tabel. Muncul saat barisnya disorot. */
const SelectBox = ({
  label,
  checked,
  shown,
  className,
  onChange,
}: {
  label: string
  checked: boolean
  shown: boolean
  className: string
  onChange: (checked: boolean) => void
}) => (
  <Checkbox
    data-cell
    aria-label={label}
    checked={checked}
    onCheckedChange={onChange}
    className={cn(
      "mx-auto after:-inset-x-1.5 focus-visible:opacity-100 pointer-coarse:opacity-100",
      !shown && "opacity-0",
      className
    )}
  />
)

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
    a.lines === b.lines &&
    a.frozen === b.frozen &&
    a.selectable === b.selectable &&
    a.selected === b.selected &&
    a.selecting === b.selecting &&
    a.opened === b.opened &&
    (a.values === b.values ||
      a.columns.every(({ id }) => sameValue(a.values[id], b.values[id])))
  )
}

type RowProps = {
  databaseId: string
  columns: Column[]
  page: Page
  values: Values
  lines: number
  frozen: number
  selectable: boolean
  selected: boolean
  /** Ada baris yang dipilih, jadi semua kotak centang diperlihatkan. */
  selecting: boolean
  /** Sedang terbuka di panel samping. */
  opened: boolean
  onSelect: (id: string, selected: boolean) => void
}

const TableRow = memo(function TableRow({
  databaseId,
  columns,
  page,
  values,
  lines,
  frozen,
  selectable,
  selected,
  selecting,
  opened,
  onSelect,
}: RowProps) {
  const name = page.title || "Untitled"
  const { setDropRef, side, isDragging } = useRowDrop(page.id)
  return (
    <tr
      ref={setDropRef}
      data-row={page.id}
      aria-selected={selectable ? selected : undefined}
      className={cn(
        "group/row relative",
        selected || opened
          ? "[--row:color-mix(in_oklab,var(--ring)_18%,transparent)]"
          : "hover:[--row:color-mix(in_oklab,var(--muted)_45%,transparent)]",
        isDragging && "opacity-40"
      )}
    >
      {selectable && (
        <td
          style={frozen > 0 ? pinnedGutter.style : undefined}
          className={cn("p-0", frozen > 0 && pinnedGutter.className)}
        >
          <SelectBox
            label={`Select ${name}`}
            checked={selected}
            shown={selecting}
            className="group-hover/row:opacity-100"
            onChange={(on) => onSelect(page.id, on)}
          />
        </td>
      )}
      {columns.map((column, index) => {
        const value = getValue({ page, values }, column)
        const pin = pinOf(columns, frozen, index)
        return (
          <td
            key={column.id}
            data-name={column.type === "title" ? "" : undefined}
            style={pin.style}
            className={cn(
              "border-r border-b p-0",
              // Isi selnya hanya bisa setinggi barisnya bila tingginya ditulis.
              lines !== 1 && "h-px",
              pin.className ?? "bg-(--row,transparent)"
            )}
          >
            {column.type === "title" ? (
              <div
                className={cn(
                  "relative flex",
                  lines === 1 ? "items-center" : "h-full items-start"
                )}
              >
                <RowGrip
                  row={{ page, values }}
                  className={cn(
                    "absolute inset-y-0",
                    selectable ? "-left-12" : "-left-5"
                  )}
                />
                {page.icon && (
                  <span
                    aria-hidden
                    className={cn("pl-2 text-sm", lines !== 1 && "pt-2")}
                  >
                    {page.icon}
                  </span>
                )}
                <InputCell
                  lines={lines}
                  column={column}
                  value={value}
                  rowName={name}
                  onChange={(next) => renamePage(page.id, String(next ?? ""))}
                />
                <div className="absolute top-0 right-1 flex h-9 items-center gap-1 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100">
                  <RowLink
                    id={page.id}
                    aria-label={`Open ${name}`}
                    title="Open in side peek"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "icon-xs" }),
                      "bg-background dark:bg-background"
                    )}
                  >
                    <PanelRightOpenIcon />
                  </RowLink>
                  <Button
                    variant="outline"
                    size="icon-xs"
                    aria-label={`Delete ${name}`}
                    title="Move to Trash"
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
                lines={lines}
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
      <td className="border-b bg-(--row,transparent)">
        <RowDropLine side={side} />
      </td>
    </tr>
  )
}, sameRow)
