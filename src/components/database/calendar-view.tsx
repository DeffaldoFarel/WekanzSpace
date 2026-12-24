import { memo, useMemo, useState } from "react"
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  useDraggable,
  useDroppable,
} from "@dnd-kit/core"
import { Link } from "@tanstack/react-router"
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { isDay, monthDays, shiftMonth, today } from "@/lib/calendar"
import { setValue } from "@/lib/databases"
import { gentleScroll, useDragSensors } from "@/lib/drag"
import { getValue, type Column, type Row, type Values } from "@/lib/table"
import { cn } from "@/lib/utils"
import { QuickAdd, RowTitle, rowName } from "./cards"

const PER_DAY = 4
const PER_LIST = 50
const NONE: Row[] = []

const utc = { timeZone: "UTC" } as const
const monthName = new Intl.DateTimeFormat("id-ID", {
  month: "long",
  year: "numeric",
  ...utc,
})
const dayName = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", ...utc })
const weekday = new Intl.DateTimeFormat("id-ID", { weekday: "short", ...utc })

/** Bulan yang terakhir dilihat, supaya kembali dari halaman baris tidak melompat. */
const lastMonth = new Map<string, string>()

export function CalendarView({
  databaseId,
  viewId,
  column,
  rows,
  onAdd,
}: {
  databaseId: string
  viewId: string
  column: Column
  rows: Row[]
  onAdd: (values: Values, title: string) => Promise<boolean>
}) {
  const now = today()
  const [month, setMonth] = useState(
    () => lastMonth.get(viewId) ?? now.slice(0, 7)
  )
  const show = (next: string) => {
    lastMonth.set(viewId, next)
    setMonth(next)
  }
  const sensors = useDragSensors()
  const [dragged, setDragged] = useState<Row | null>(null)

  const days = useMemo(() => monthDays(month), [month])
  // Kunci "" untuk baris tanpa tanggal, termasuk yang isinya bukan tanggal.
  const byDay = useMemo(() => {
    const result = new Map<string, Row[]>()
    for (const row of rows) {
      const value = getValue(row, column)
      const key = isDay(value) ? value : ""
      const list = result.get(key)
      if (list) list.push(row)
      else result.set(key, [row])
    }
    return result
  }, [rows, column])

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      autoScroll={gentleScroll}
      onDragStart={({ active }) =>
        setDragged(rows.find((r) => r.page.id === active.id) ?? null)
      }
      onDragCancel={() => setDragged(null)}
      onDragEnd={({ over }) => {
        setDragged(null)
        if (!dragged || !over) return
        const day = String(over.id).slice("day:".length) || null
        if (day !== getValue(dragged, column)) {
          setValue(databaseId, dragged.page.id, column.id, day)
        }
      }}
    >
      <div className="flex items-center gap-1 py-2">
        <h2 aria-live="polite" className="mr-auto text-sm font-medium">
          {monthName.format(new Date(`${month}-01T00:00:00Z`))}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => show(now.slice(0, 7))}>
          Hari ini
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Bulan sebelumnya"
          onClick={() => show(shiftMonth(month, -1))}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Bulan berikutnya"
          onClick={() => show(shiftMonth(month, 1))}
        >
          <ChevronRightIcon />
        </Button>
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[44rem] grid-cols-7 border-t border-l">
          {days.slice(0, 7).map((day) => (
            <div
              key={day}
              className="border-r border-b px-2 py-1 text-xs text-muted-foreground"
            >
              {weekday.format(new Date(`${day}T00:00:00Z`))}
            </div>
          ))}
          {days.map((day) => (
            <Day
              key={day}
              day={day}
              rows={byDay.get(day) ?? NONE}
              isToday={day === now}
              outside={!day.startsWith(month)}
              onAdd={(title) => onAdd({ [column.id]: day }, title)}
            />
          ))}
        </div>
      </div>
      <Undated column={column} rows={byDay.get("") ?? NONE} />
      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div className="w-fit max-w-48 truncate border bg-popover px-1.5 py-1 text-xs shadow-md">
            <RowTitle row={dragged} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

function Day({
  day,
  rows,
  isToday,
  outside,
  onAdd,
}: {
  day: string
  rows: Row[]
  isToday: boolean
  outside: boolean
  onAdd: (title: string) => Promise<boolean>
}) {
  const [expanded, setExpanded] = useState(false)
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` })
  const name = dayName.format(new Date(`${day}T00:00:00Z`))
  const visible = expanded ? rows : rows.slice(0, PER_DAY)
  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      aria-current={isToday ? "date" : undefined}
      className={cn(
        "group/day relative flex min-h-28 min-w-0 flex-col gap-1 border-r border-b p-1",
        outside && "bg-muted/40",
        isOver && "ring-1 ring-ring ring-inset"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-1 left-1 flex h-6 min-w-6 items-center justify-center px-1 text-xs tabular-nums",
          outside && "text-muted-foreground",
          isToday && "bg-primary font-medium text-primary-foreground"
        )}
      >
        {Number(day.slice(8))}
      </span>
      <div className="flex h-6 justify-end pl-7">
        <QuickAdd
          label={`Tambah baris pada ${name}`}
          className="size-6 justify-center opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          inputClassName="h-6 px-1.5"
          onAdd={onAdd}
        >
          <PlusIcon className="size-3.5" />
        </QuickAdd>
      </div>
      <ul className="flex flex-col gap-1">
        {visible.map((row) => (
          <Entry key={row.page.id} row={row} />
        ))}
      </ul>
      {rows.length > PER_DAY && (
        <Button
          variant="ghost"
          size="xs"
          aria-expanded={expanded}
          className="justify-start font-normal text-muted-foreground"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Ringkas" : `${rows.length - PER_DAY} lagi`}
        </Button>
      )}
    </section>
  )
}

/** Tempat mengambil baris untuk dijadwalkan, dan melepas tanggalnya. */
function Undated({ column, rows }: { column: Column; rows: Row[] }) {
  const [limit, setLimit] = useState(PER_LIST)
  const { setNodeRef, isOver } = useDroppable({ id: "day:" })
  const name = `Tanpa ${column.name || "tanggal"}`
  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      className={cn(
        "mt-3 bg-muted/40 p-2 text-xs",
        isOver && "ring-1 ring-ring ring-inset"
      )}
    >
      <h2 className="text-muted-foreground">
        {name} <span className="tabular-nums">{rows.length}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="pt-1.5 text-muted-foreground">
          Tarik baris ke sini untuk mengosongkan tanggalnya.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-1 pt-1.5">
          {rows.slice(0, limit).map((row) => (
            <Entry key={row.page.id} row={row} />
          ))}
        </ul>
      )}
      {rows.length > limit && (
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => setLimit((n) => n + PER_LIST)}
        >
          Tampilkan {Math.min(PER_LIST, rows.length - limit)} baris lagi
        </Button>
      )}
    </section>
  )
}

const Entry = memo(function Entry({ row }: { row: Row }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: row.page.id,
  })
  const name = rowName(row)
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={cn("max-w-full min-w-0", isDragging && "opacity-40")}
    >
      <Link
        to="/p/$pageId"
        params={{ pageId: row.page.id }}
        draggable={false}
        title={name}
        className="block truncate border bg-background px-1.5 py-0.5 text-xs outline-none hover:border-ring/60 focus-visible:ring-1 focus-visible:ring-ring"
      >
        <RowTitle row={row} />
      </Link>
    </li>
  )
})
