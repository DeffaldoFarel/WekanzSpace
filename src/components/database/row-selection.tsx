import { plural } from "@/lib/utils"
import { useState } from "react"
import { PencilIcon, Trash2Icon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { errorMessage } from "@/lib/baseforge"
import { setCells, updateDatabase } from "@/lib/databases"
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
  columns,
  rows,
  onClear,
}: {
  databaseId: string
  columns: Column[]
  rows: Row[]
  onClear: () => void
}) {
  const [busy, setBusy] = useState(false)
  const editable = editableColumns(columns)

  const save = async (column: Column, values: [string, Value][]) => {
    setBusy(true)
    try {
      await setCells(databaseId, column, values)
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
    const before = open.map((row): [string, Value] => [
      row.page.id,
      getValue(row, column),
    ])
    const after = column.relation?.single
      ? before.map(() => next)
      : changeMany(
          before.map(([, value]) => value),
          next
        )
    const saved = await save(
      column,
      before.map(([id], index) => [id, after[index]])
    )
    if (!saved) return
    const off = rows.length - open.length
    toast(`“${column.name}” changed in ${plural(open.length, "row")}.`, {
      id: TOAST,
      description:
        off > 0 ? `It’s disabled in ${plural(off, "row")}.` : undefined,
      action: { label: "Undo", onClick: () => void save(column, before) },
    })
  }

  return (
    <div className="pointer-events-none sticky bottom-4 z-20 mt-2 flex justify-center">
      <div
        role="toolbar"
        aria-label="Selected rows"
        className="pointer-events-auto flex items-center gap-1 border bg-popover p-1 text-sm shadow-md"
      >
        <span role="status" className="px-2 tabular-nums">
          {rows.length} selected
        </span>
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                disabled={editable.length === 0}
              />
            }
          >
            <PencilIcon /> Edit
          </PopoverTrigger>
          <PopoverContent
            side="top"
            className="max-h-[min(24rem,var(--available-height))] w-80 gap-0 overflow-y-auto"
          >
            <p className="pb-1.5 text-muted-foreground">
              Applies to {rows.length} rows. Cells with differing values look
              empty.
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
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive"
          onClick={() => {
            onClear()
            void trashRows(rows.map((row) => row.page))
          }}
        >
          <Trash2Icon /> Delete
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
