import { plural } from "@/lib/utils"
import { useState } from "react"
import {
  ClipboardIcon,
  CopyIcon,
  DownloadIcon,
  PencilIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { toastUndo } from "@/components/undo-toast"
import { asOne } from "@/lib/undo"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { errorMessage } from "@/lib/baseforge"
import { copyCells, gridHtml, gridText } from "@/lib/cell-blocks"
import { duplicatePage } from "@/lib/copy-pages"
import { rowCreated, setCells, updateDatabase } from "@/lib/databases"
import { exportRows } from "@/lib/export"
import { keepOpened } from "@/lib/grid"
import {
  addOption,
  changeMany,
  editableColumns,
  getValue,
  sharedValue,
  type Column,
  type Row,
  type Value,
  isOff,
} from "@/lib/table"
import { trashRows } from "./cards"
import { Cell } from "./cells"
import { ColumnIcon } from "./column-icon"

const TOAST = "ubah-banyak-baris"

/** Bilah yang muncul saat ada baris yang dicentang. */
export function RowSelection({
  databaseId,
  title,
  columns,
  shown,
  rows,
  onClear,
}: {
  databaseId: string
  /** Nama tabelnya, untuk nama filenya. */
  title: string
  columns: Column[]
  /** Hanya yang tampil; inilah yang disalin dan diekspor. */
  shown: Column[]
  rows: Row[]
  onClear: () => void
}) {
  const [busy, setBusy] = useState(false)
  const editable = editableColumns(columns)

  const save = async (column: Column, values: [string, Value][]) => {
    setBusy(true)
    try {
      await asOne(() => setCells(databaseId, column, values))
      return true
    } catch (error) {
      toast.error(errorMessage(error), { id: TOAST })
      return false
    } finally {
      setBusy(false)
    }
  }
  const change = async (column: Column, next: Value) => {
    const open = rows.filter((row) => !isOff(row, column))
    const before = open.map((row) => getValue(row, column))
    const after = column.relation?.single
      ? before.map(() => next)
      : changeMany(before, next)
    const saved = await save(
      column,
      open.map(({ page }, index) => [page.id, after[index]])
    )
    if (!saved) return
    const off = rows.length - open.length
    toastUndo(`“${column.name}” changed in ${plural(open.length, "row")}.`, {
      id: TOAST,
      description:
        off > 0 ? `It’s disabled in ${plural(off, "row")}.` : undefined,
    })
  }

  const duplicate = async () => {
    setBusy(true)
    const id = toast.loading(`Duplicating ${plural(rows.length, "row")}…`)
    let done = 0
    try {
      // Bergantian, karena tempat tiap salinan dihitung dari yang sudah ada.
      await asOne(async () => {
        for (const { page } of rows) {
          rowCreated(await duplicatePage(page.id))
          done++
        }
      })
      onClear()
      toastUndo(`${plural(done, "row")} duplicated.`, { id })
    } catch (error) {
      toast.error(errorMessage(error), {
        id,
        description:
          done > 0 ? `${done} of ${rows.length} were duplicated.` : undefined,
      })
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    const grid = copyCells(
      rows,
      shown.filter((c) => c.type !== "button")
    )
    const part = (type: string, text: string) => ({
      [type]: new Blob([text], { type }),
    })
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          ...part("text/plain", gridText(grid)),
          ...part("text/html", gridHtml(grid)),
        }),
      ])
      toast.success(`${plural(rows.length, "row")} copied.`, { id: TOAST })
    } catch {
      toast.error(
        "Couldn’t copy. Your browser may be blocking the clipboard.",
        {
          id: TOAST,
        }
      )
    }
  }
  /** Di layar sempit hanya ikonnya. */
  const action = (
    label: string,
    icon: React.ReactNode,
    onClick: () => void
  ) => (
    <Button
      variant="ghost"
      size="sm"
      disabled={busy}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {icon} <span className="max-sm:hidden">{label}</span>
    </Button>
  )

  return (
    <div className="pointer-events-none sticky bottom-4 z-20 mt-2 flex justify-center">
      <div
        role="toolbar"
        aria-label="Selected rows"
        className="pointer-events-auto flex items-center gap-1 border bg-popover p-1 text-sm shadow-md"
      >
        <span role="status" className="px-2 whitespace-nowrap tabular-nums">
          {rows.length} selected
        </span>
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                aria-label="Edit"
                title="Edit"
                disabled={editable.length === 0}
              />
            }
          >
            <PencilIcon /> <span className="max-sm:hidden">Edit</span>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            className="max-h-[min(24rem,var(--available-height))] w-80 gap-0 overflow-y-auto"
          >
            <p className="pb-1.5 text-muted-foreground">
              Applies to {plural(rows.length, "row")}. Cells with differing
              values look empty.
            </p>
            {editable.map((column) => (
              <div key={column.id} className="flex items-center" inert={busy}>
                <div className="flex w-28 shrink-0 items-center gap-1.5 text-muted-foreground">
                  <ColumnIcon {...column} />
                  <span className="truncate">{column.name || "Untitled"}</span>
                </div>
                <div
                  className="min-w-0 flex-1 border-b hover:bg-muted"
                  onClickCapture={keepOpened}
                >
                  <Cell
                    lines={0}
                    column={column}
                    value={sharedValue(rows, column)}
                    rowName={`${plural(rows.length, "row")}`}
                    off={rows.every((row) => isOff(row, column))}
                    onChange={(next) => void change(column, next)}
                    onCreateOption={(option) =>
                      updateDatabase(databaseId, addOption(column.id, option))
                    }
                  />
                </div>
              </div>
            ))}
          </PopoverContent>
        </Popover>
        {action("Duplicate", <CopyIcon />, () => void duplicate())}
        {action("Copy", <ClipboardIcon />, () => void copy())}
        {action("Export", <DownloadIcon />, () => {
          toast.success(`Exported to ${exportRows(title, shown, rows)}.`, {
            id: TOAST,
          })
        })}
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          aria-label="Delete"
          title="Delete"
          className="text-destructive"
          onClick={() => {
            onClear()
            void trashRows(rows.map((row) => row.page))
          }}
        >
          <Trash2Icon /> <span className="max-sm:hidden">Delete</span>
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Clear selection"
          title="Clear selection"
          onClick={onClear}
        >
          <XIcon />
        </Button>
      </div>
    </div>
  )
}
