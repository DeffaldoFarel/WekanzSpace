import { useState } from "react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EyeIcon,
  PlusIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { PopoverTrigger } from "@/components/ui/popover"
import { errorMessage } from "@/lib/baseforge"
import {
  setCell,
  updateDatabase,
  useNumbering,
  useTable,
  type Database,
} from "@/lib/databases"
import { keepOpened } from "@/lib/grid"
import { nameOf, type Page } from "@/lib/page-tree"
import { renamePage } from "@/lib/pages"
import {
  addOption,
  changeColumn,
  getValue,
  headingColumn,
  onPage,
  placeInRows,
  rowColumns,
  type Column,
  type OnPage,
} from "@/lib/table"
import { cn, plural } from "@/lib/utils"
import { ButtonCell } from "./button-cell"
import { Cell } from "./cells"
import { ColumnOrderArea, StackedColumn, useColumnDrag } from "./column-drag"
import { AddColumnButton } from "./column-header"
import { ColumnIcon } from "./column-icon"
import { ColumnMenu } from "./column-menu"
import { EmptyHint } from "./empty-hint"
import { MenuItem } from "./menu-parts"
import { LockContext, useTableLock } from "./table-lock"

const ON_PAGE: [OnPage, string][] = [
  ["always", "Always show"],
  ["filled", "Hide when empty"],
  ["hidden", "Always hide"],
]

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
  const [all, setAll] = useState(false)
  /** Kolom yang pengaturannya sedang terbuka. */
  const [opened, setOpened] = useState<string | null>(null)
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
  const lock = database.automations?.lock
  const { columns: ordered, tucked } = rowColumns(table.columns, database, row)
  // Isi sisi balik ada di baris lain, jadi tidak bisa menjadi pola, dan tombol
  // baru berguna di baris yang dibuat dari template.
  const usual = ordered.filter(
    (column) =>
      !(page.template && (column.relation?.column || column.type === "button"))
  )
  // Yang diketik di judul halamannya tidak perlu diulang di sini.
  const display = headingColumn(page, database)
  const title = table.columns.find((c) => c.type === "title")
  const columns =
    display && title
      ? [
          title,
          ...usual.filter(
            (c) => c.id !== display.id || display.type !== "text"
          ),
        ]
      : usual
  if (columns.length === 0 && lock) return null
  const main = columns.filter((column) => !tucked.includes(column.id))
  const extra = columns.length - main.length
  const shown = all ? columns : main
  const place = (id: string, before: string | null) =>
    updateDatabase(database.id, placeInRows(id, before))

  return (
    <LockContext value={lock}>
      <div
        inert={!editable}
        role="group"
        aria-label="Columns"
        data-columns
        onClickCapture={keepOpened}
        className="mx-5 mb-6 border-b pb-4 sm:mx-14"
      >
        <ColumnOrderArea stacked columns={shown} onPlace={place}>
          <>
            {shown.map((column) => (
              <StackedColumn
                key={column.id}
                id={column.id}
                className="flex items-center"
              >
                <ColumnName
                  database={database}
                  column={column}
                  columns={shown}
                  allColumns={table.columns}
                  open={opened === column.id}
                  onOpenChange={(open) => setOpened(open ? column.id : null)}
                  onPlace={place}
                />
                <div className="group/value relative min-w-0 flex-1 hover:bg-muted/40">
                  {column.type === "button" ? (
                    <ButtonCell
                      databaseId={database.id}
                      row={page}
                      column={column}
                      value={row.values[column.id]}
                      rowName={nameOf(page)}
                    />
                  ) : (
                    <Cell
                      lines={0}
                      column={column}
                      value={getValue(row, column)}
                      rowName={nameOf(page)}
                      rowId={page.id}
                      onChange={(next) =>
                        column.type === "title"
                          ? renamePage(page.id, String(next ?? ""))
                          : setCell(database.id, page.id, column, next)
                      }
                      onCreateOption={(option) =>
                        updateDatabase(
                          database.id,
                          addOption(column.id, option)
                        )
                      }
                    />
                  )}
                  <EmptyHint column={column} value={getValue(row, column)}>
                    Empty
                  </EmptyHint>
                </div>
              </StackedColumn>
            ))}
          </>
        </ColumnOrderArea>
        {extra > 0 && (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={all}
            className="-ml-1.5 px-1.5 font-normal text-muted-foreground"
            onClick={() => setAll(!all)}
          >
            {all ? <ChevronDownIcon /> : <ChevronRightIcon />}
            {all ? "Hide" : "Show"} {plural(extra, "hidden column")}
          </Button>
        )}
        {!lock && (
          <AddColumnButton
            databaseId={database.id}
            columns={table.columns}
            onAdded={setOpened}
            trigger={
              <Button
                variant="ghost"
                size="sm"
                className="-ml-1.5 flex px-1.5 font-normal text-muted-foreground"
              >
                <PlusIcon /> Add a column
              </Button>
            }
          />
        )}
      </div>
    </LockContext>
  )
}

/** Nama kolomnya, yang membuka pengaturannya dan bisa ditarik. */
function ColumnName({
  database,
  column,
  columns,
  allColumns,
  open,
  onOpenChange,
  onPlace,
}: {
  database: Database
  column: Column
  /** Hanya yang tampil. */
  columns: Column[]
  allColumns: Column[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onPlace: (id: string, before: string | null) => void
}) {
  const lock = useTableLock()
  const { setDragRef, listeners, isDragging } = useColumnDrag(column)
  const index = columns.indexOf(column)
  const place = (before: string | null) => {
    onOpenChange(false)
    onPlace(column.id, before)
  }
  return (
    <ColumnMenu
      databaseId={database.id}
      column={column}
      allColumns={allColumns}
      open={open}
      onOpenChange={onOpenChange}
      trigger={
        <PopoverTrigger
          disabled={lock.setup}
          ref={setDragRef}
          {...listeners}
          aria-label={`Edit column ${column.name || "Untitled"}`}
          className={cn(
            "-ml-1.5 flex min-h-8 w-37.5 shrink-0 items-center gap-1.5 px-1.5 text-left text-xs text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset enabled:hover:bg-muted",
            open && "bg-muted",
            isDragging && "bg-muted opacity-50"
          )}
        >
          <ColumnIcon {...column} />
          <span className="truncate">{column.name || "Untitled"}</span>
          {column.error && (
            <TriangleAlertIcon
              aria-label={column.error}
              className="size-3 shrink-0 text-destructive"
            />
          )}
        </PopoverTrigger>
      }
      moves={
        <>
          <MenuItem
            // Nama barisnya selalu pertama.
            disabled={index <= 0 || columns[index - 1].type === "title"}
            onClick={() => place(columns[index - 1].id)}
          >
            <ArrowUpIcon /> Move up
          </MenuItem>
          <MenuItem
            disabled={index === columns.length - 1}
            onClick={() => place(columns[index + 2]?.id ?? null)}
          >
            <ArrowDownIcon /> Move down
          </MenuItem>
        </>
      }
      look={() =>
        column.type !== "title" && (
          <label className="flex items-center justify-between gap-2 py-0.5 pr-1 pl-2 text-muted-foreground">
            <span className="flex shrink-0 items-center gap-1.5">
              <EyeIcon className="size-3.5" /> On page
            </span>
            <NativeSelect
              size="sm"
              aria-label="On page"
              className="w-34 text-foreground"
              value={onPage(column, database.views)}
              onChange={(event) => {
                const next = event.target.value as OnPage
                // Kolomnya bisa langsung terlipat, beserta menunya.
                onOpenChange(false)
                updateDatabase(
                  database.id,
                  changeColumn(column.id, () => ({ onPage: next }))
                )
              }}
            >
              {ON_PAGE.map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        )
      }
    />
  )
}
