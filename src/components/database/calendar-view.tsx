import { memo, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  useDraggable,
  useDroppable,
} from "@dnd-kit/core"
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
} from "lucide-react"
import { RowLink } from "@/components/row-link"
import { Button } from "@/components/ui/button"
import {
  dayOf,
  daysBetween,
  monthDays,
  parseRange,
  shiftMonth,
  shiftRange,
  timeOf,
  formatTime,
  today,
} from "@/lib/calendar"
import { setValue } from "@/lib/databases"
import { gentleScroll, useDragSensors } from "@/lib/drag"
import { enterFrom, settleDrop } from "@/lib/settle"
import { getValue, type Column, type Row, type Values } from "@/lib/table"
import { useSmallScreen } from "@/lib/use-small-screen"
import { cn, plural } from "@/lib/utils"
import { QuickAdd, RowTitle, rowName } from "./cards"
import { useRowMenu } from "./row-menu"
import { useTableLock } from "./table-lock"

const PER_DAY = 4
const PER_LIST = 50
const NONE: Row[] = []

const utc = { timeZone: "UTC" } as const
const monthName = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  ...utc,
})
const dayName = new Intl.DateTimeFormat("en-US", { dateStyle: "long", ...utc })
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", ...utc })

/** Bulan yang terakhir dilihat, supaya kembali dari halaman baris tidak melompat. */
const lastMonth = new Map<string, string>()

/** Kalender yang daftar tanpa tanggalnya sedang dilipat. */
const foldedViews = new Set<string>()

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
  const grid = useRef<HTMLDivElement>(null)
  /** Arah bulan yang baru dipilih; kosong setelah ia masuk. */
  const turn = useRef<1 | -1 | null>(null)
  useLayoutEffect(() => {
    if (turn.current && grid.current) enterFrom(grid.current, turn.current)
    turn.current = null
  }, [month])
  const show = (next: string) => {
    if (next !== month) turn.current = next > month ? 1 : -1
    lastMonth.set(viewId, next)
    setMonth(next)
  }
  const [folded, setFolded] = useState(() => foldedViews.has(viewId))
  const fold = (next: boolean) => {
    if (next) foldedViews.add(viewId)
    else foldedViews.delete(viewId)
    setFolded(next)
  }
  /** Di ponsel isinya dibaca di bawah kalender, satu hari sekali. */
  const small = useSmallScreen()
  const [picked, setPicked] = useState(now)
  // Setelah pindah bulan, hari ini atau tanggal satu yang dibuka.
  const chosen = [picked, now].find((day) => day.startsWith(month))
  const openDay = chosen ?? `${month}-01`
  const sensors = useDragSensors()
  // Hari tempat baris itu dipegang; kosong bila dari daftar tanpa tanggal.
  const [dragged, setDragged] = useState<{ row: Row; day: string } | null>(null)

  const days = useMemo(() => monthDays(month), [month])
  // Kunci "" untuk baris tanpa tanggal. Rentang tampil di setiap harinya.
  const byDay = useMemo(() => {
    const result = new Map<string, Row[]>([["", []]])
    for (const day of days) result.set(day, [])
    for (const row of rows) {
      const range = parseRange(getValue(row, column))
      if (!range) {
        result.get("")!.push(row)
        continue
      }
      const first = dayOf(range.start)
      const last = dayOf(range.end ?? range.start)
      for (const day of days) {
        if (first <= day && day <= last) result.get(day)!.push(row)
      }
    }
    // Yang tanpa jam didahulukan, lalu menurut jamnya.
    for (const day of days) {
      const time = (row: Row) => startTime(row, column, day)
      result
        .get(day)!
        .sort((a, b) => (time(a) < time(b) ? -1 : time(a) > time(b) ? 1 : 0))
    }
    return result
  }, [rows, column, days])

  const undated = byDay.get("") ?? NONE
  const undatedName = `No ${column.name || "date"}`

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      autoScroll={gentleScroll}
      onDragStart={({ active }) => {
        const [id, day] = String(active.id).split("@")
        const row = rows.find((r) => r.page.id === id)
        setDragged(row ? { row, day } : null)
      }}
      onDragCancel={(event) => {
        settleDrop(event)
        setDragged(null)
      }}
      onDragEnd={(event) => {
        const { over } = event
        settleDrop(event)
        setDragged(null)
        if (!dragged || !over) return
        const [kind, date] = String(over.id).split(":")
        const day = kind === "day" ? date : ""
        if (day === dragged.day) return
        const value = getValue(dragged.row, column)
        const next =
          day && dragged.day
            ? shiftRange(String(value), daysBetween(dragged.day, day))
            : day || null
        setValue(databaseId, dragged.row.page.id, column.id, next)
      }}
    >
      <div data-settle-area>
        <div className="flex flex-wrap items-center gap-1 py-2">
          <h2
            aria-live="polite"
            className="mr-auto text-sm font-medium whitespace-nowrap"
          >
            {monthName.format(new Date(`${month}-01T00:00:00Z`))}
          </h2>
          <UndatedButton
            name={undatedName}
            count={undated.length}
            open={undated.length > 0 && !folded}
            dragging={Boolean(dragged?.day)}
            onToggle={() => fold(!folded)}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => show(now.slice(0, 7))}
          >
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous month"
            onClick={() => show(shiftMonth(month, -1))}
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next month"
            onClick={() => show(shiftMonth(month, 1))}
          >
            <ChevronRightIcon />
          </Button>
        </div>
        {undated.length > 0 && !folded && (
          <Undated name={undatedName} rows={undated} />
        )}
        <div data-settle-frame className="overflow-x-auto">
          <div
            ref={grid}
            className="grid grid-cols-7 border-t border-l sm:min-w-[35rem]"
          >
            {days.slice(0, 7).map((day) => (
              <div
                key={day}
                className="border-r border-b px-2 py-1 text-xs text-muted-foreground max-sm:px-0 max-sm:text-center"
              >
                {weekday.format(new Date(`${day}T00:00:00Z`))}
              </div>
            ))}
            {days.map((day) => {
              const props = {
                day,
                rows: byDay.get(day) ?? NONE,
                isToday: day === now,
                outside: !day.startsWith(month),
              }
              return small ? (
                <SmallDay
                  key={day}
                  {...props}
                  open={day === openDay}
                  onOpen={() => {
                    setPicked(day)
                    if (props.outside) show(day.slice(0, 7))
                  }}
                />
              ) : (
                <Day
                  key={day}
                  {...props}
                  column={column}
                  onAdd={(title) => onAdd({ [column.id]: day }, title)}
                />
              )
            })}
          </div>
        </div>
        {small && (
          <DayRows
            key={openDay}
            day={openDay}
            column={column}
            rows={byDay.get(openDay) ?? NONE}
            onAdd={(title) => onAdd({ [column.id]: openDay }, title)}
          />
        )}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div className="w-fit max-w-48 truncate border bg-popover px-1.5 py-1 text-xs shadow-md">
            <RowTitle row={dragged.row} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

/** Jam mulai, hanya di hari pertama sebuah rentang. */
function startTime(row: Row, column: Column, day: string): string {
  const start = parseRange(getValue(row, column))?.start ?? ""
  return dayOf(start) === day ? timeOf(start) : ""
}

const DOTS = 3

/** Satu hari di ponsel: hanya tanda bahwa ada isinya. */
function SmallDay({
  day,
  rows,
  isToday,
  outside,
  open,
  onOpen,
}: {
  day: string
  rows: Row[]
  isToday: boolean
  outside: boolean
  open: boolean
  onOpen: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` })
  const name = dayName.format(new Date(`${day}T00:00:00Z`))
  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-label={
        rows.length > 0 ? `${name}, ${plural(rows.length, "row")}` : name
      }
      aria-pressed={open}
      aria-current={isToday ? "date" : undefined}
      onClick={onOpen}
      className={cn(
        "flex h-13 min-w-0 flex-col items-center gap-1 border-r border-b pt-1.5 outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset",
        outside && "bg-muted/40",
        open && "bg-muted",
        isOver && "ring-1 ring-ring ring-inset"
      )}
    >
      <span
        className={cn(
          "flex h-6 min-w-6 items-center justify-center px-1 text-sm tabular-nums",
          outside && "text-muted-foreground",
          isToday && "bg-primary font-medium text-primary-foreground"
        )}
      >
        {Number(day.slice(8))}
      </span>
      <span className="flex h-1.5 gap-0.5">
        {rows.slice(0, DOTS).map((row) => (
          <span
            key={row.page.id}
            className={cn(
              "size-1.5",
              outside ? "bg-muted-foreground/50" : "bg-foreground"
            )}
          />
        ))}
      </span>
    </button>
  )
}

/** Isi hari yang dibuka di ponsel. */
function DayRows({
  day,
  column,
  rows,
  onAdd,
}: {
  day: string
  column: Column
  rows: Row[]
  onAdd: (title: string) => Promise<boolean>
}) {
  const name = dayName.format(new Date(`${day}T00:00:00Z`))
  return (
    <section aria-label={name} className="flex flex-col gap-1 py-3">
      <h3 className="text-sm font-medium">{name}</h3>
      <ul className="flex flex-col gap-1">
        {rows.map((row) => (
          <Entry
            key={row.page.id}
            row={row}
            day={day}
            time={startTime(row, column, day)}
            large
          />
        ))}
      </ul>
      <QuickAdd
        label={`Add row on ${name}`}
        className="h-10 px-2 text-sm"
        inputClassName="h-10"
        onAdd={onAdd}
      >
        <PlusIcon className="size-4" /> New
      </QuickAdd>
    </section>
  )
}

function Day({
  day,
  column,
  rows,
  isToday,
  outside,
  onAdd,
}: {
  day: string
  column: Column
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
          label={`Add row on ${name}`}
          className="size-6 justify-center opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          inputClassName="h-6 px-1.5"
          onAdd={onAdd}
        >
          <PlusIcon className="size-3.5" />
        </QuickAdd>
      </div>
      <ul className="flex flex-col gap-1">
        {visible.map((row) => (
          <Entry
            key={row.page.id}
            row={row}
            day={day}
            time={startTime(row, column, day)}
          />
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
          {expanded ? "Show less" : `${rows.length - PER_DAY} more`}
        </Button>
      )}
    </section>
  )
}

/** Banyaknya baris tanpa tanggal, dan tempat menjatuhkan untuk melepasnya. */
function UndatedButton({
  name,
  count,
  open,
  dragging,
  onToggle,
}: {
  name: string
  count: number
  open: boolean
  /** Baris yang bertanggal sedang ditarik. */
  dragging: boolean
  onToggle: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: "undated:button" })
  return (
    <Button
      ref={setNodeRef}
      variant="ghost"
      size="sm"
      aria-expanded={open}
      title={count === 0 ? "Drag rows here to clear their date" : undefined}
      disabled={count === 0 && !dragging}
      focusableWhenDisabled
      className={cn(
        "font-normal text-muted-foreground max-sm:order-last",
        count === 0 && !dragging && "max-sm:hidden",
        dragging && "border border-dashed border-ring text-foreground",
        isOver && "bg-muted"
      )}
      onClick={onToggle}
    >
      {name} <span className="tabular-nums">{count}</span>
      <ChevronDownIcon className={cn(open && "rotate-180")} />
    </Button>
  )
}

/** Tempat mengambil baris untuk dijadwalkan, dan melepas tanggalnya. */
function Undated({ name, rows }: { name: string; rows: Row[] }) {
  const [limit, setLimit] = useState(PER_LIST)
  const { setNodeRef, isOver } = useDroppable({ id: "undated:list" })
  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      className={cn(
        // Beberapa baris saja; kalendernya tidak terdorong jauh ke bawah.
        "mb-2 max-h-24 overflow-y-auto bg-muted/40 p-2 text-xs",
        isOver && "ring-1 ring-ring ring-inset"
      )}
    >
      <ul className="flex flex-wrap gap-1">
        {rows.slice(0, limit).map((row) => (
          <Entry key={row.page.id} row={row} day="" time="" />
        ))}
      </ul>
      {rows.length > limit && (
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => setLimit((n) => n + PER_LIST)}
        >
          Show {Math.min(PER_LIST, rows.length - limit)} more rows
        </Button>
      )}
    </section>
  )
}

const Entry = memo(function Entry({
  row,
  day,
  time,
  large = false,
}: {
  row: Row
  day: string
  time: string
  /** Cukup tinggi untuk disentuh. */
  large?: boolean
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `${row.page.id}@${day}`,
    disabled: useTableLock().rows,
  })
  const { onContextMenu, menu } = useRowMenu(row)
  const name = rowName(row)
  return (
    <li
      data-settle={row.page.id}
      onContextMenu={onContextMenu}
      className={cn("relative max-w-full min-w-0", isDragging && "opacity-40")}
    >
      {menu}
      <RowLink
        ref={setNodeRef}
        {...listeners}
        id={row.page.id}
        data-tip={name}
        className={cn(
          "block truncate border bg-background px-1.5 py-0.5 text-xs outline-none hover:border-ring/60 focus-visible:ring-1 focus-visible:ring-ring",
          large && "px-3 py-2.5 text-sm"
        )}
      >
        {time && (
          <span className="mr-1 text-muted-foreground tabular-nums">
            {formatTime(time)}
          </span>
        )}
        <RowTitle row={row} />
      </RowLink>
    </li>
  )
})
