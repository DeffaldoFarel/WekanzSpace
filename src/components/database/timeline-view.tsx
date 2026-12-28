import { memo, useLayoutEffect, useRef, useState } from "react"
import { DndContext, useDraggable, type DragMoveEvent } from "@dnd-kit/core"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
} from "lucide-react"
import { toast } from "sonner"
import { toastUndo } from "@/components/undo-toast"
import { asOne } from "@/lib/undo"
import { RowLink } from "@/components/row-link"
import { Button } from "@/components/ui/button"
import {
  dayOf,
  daysBetween,
  formatRange,
  parseRange,
  resizeRange,
  shiftDay,
  shiftMonth,
  shiftRange,
} from "@/lib/calendar"
import { errorMessage } from "@/lib/baseforge"
import { SCALES, timelineSpan, type Scale } from "@/lib/chart"
import { useToday } from "@/lib/clock"
import { setCell, setCells, setValue, updateDatabase } from "@/lib/databases"
import {
  blockersOf,
  delayNeeded,
  pushLater,
  wouldLoop,
} from "@/lib/dependencies"
import { useDragSensors } from "@/lib/drag"
import {
  changeView,
  getValue,
  selectedOptions,
  type Column,
  type Row,
  type Values,
  type View,
} from "@/lib/table"
import { useWidth } from "@/lib/use-width"
import { cn, plural } from "@/lib/utils"
import { QuickAdd, RowTitle, rowName } from "./cards"
import { optionColors } from "./cell-class"
import { useRowMenu } from "./row-menu"
import { useTableLock } from "./table-lock"

const PAGE_SIZE = 50
/** Kolom nama tetap terlihat saat waktunya digulir ke samping. */
const nameClass =
  "sticky left-0 z-20 flex w-28 shrink-0 items-center border-r bg-background px-2 sm:w-44"

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    ...options,
  })
  return (day: string) => formatter.format(new Date(`${day}T00:00:00Z`))
}
const longMonth = format({ month: "long", year: "numeric" })
const shortMonth = format({ month: "short" })

/** Bulan yang terakhir dilihat, supaya kembali dari halaman baris tidak melompat. */
const lastMonth = new Map<string, string>()

/** Yang ditarik: seluruh batang, satu ujungnya, atau garis ke baris lain. */
type Edge = "move" | "start" | "end" | "link"
const change = (value: string, edge: Edge, days: number) =>
  edge === "move"
    ? shiftRange(value, days)
    : edge === "link"
      ? value
      : resizeRange(value, edge, days)

/** Baris yang ditunjuk saat garisnya ditarik. */
function rowUnder({ activatorEvent, delta }: DragMoveEvent) {
  const { clientX, clientY } = activatorEvent as PointerEvent
  // Bisa ada garis lain di atas barisnya.
  return document
    .elementsFromPoint(clientX + delta.x, clientY + delta.y)
    .map((el) => el.closest<HTMLElement>("[data-timeline-row]"))
    .find((row) => row !== null)?.dataset.timelineRow
}

export function TimelineView({
  databaseId,
  view,
  column,
  color,
  dependency,
  rows,
  onAdd,
}: {
  databaseId: string
  view: View
  column: Column
  color?: Column
  /** Relasi ke baris yang harus selesai lebih dulu. */
  dependency?: Column
  rows: Row[]
  onAdd: (values: Values, title: string) => Promise<boolean>
}) {
  const now = useToday()
  const scale = view.scale ?? "quarter"
  const { step, before } = SCALES[scale]
  const around = (day: string, lead = before) =>
    shiftMonth(day.slice(0, 7), -lead)
  const [month, setMonth] = useState(
    () => lastMonth.get(view.id) ?? around(now)
  )
  const show = (next: string) => {
    lastMonth.set(view.id, next)
    setMonth(next)
  }
  const [limit, setLimit] = useState(PAGE_SIZE)
  const sensors = useDragSensors()
  const locked = useTableLock().rows
  const track = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{
    id: string
    edge: Edge
    days: number
    /** Ujung garis yang sedang ditarik, dari titik asalnya. */
    x: number
    y: number
    target?: string
  } | null>(null)

  const { start, end, months, marks } = timelineSpan(month, scale)
  const total = daysBetween(start, end)
  const place = (day: string) => `${(daysBetween(start, day) / total) * 100}%`
  const inside = start <= now && now < end
  const last = months.at(-1)!

  // Di layar sempit waktunya digulir ke samping; harinya langsung terlihat.
  const scroller = useRef<HTMLDivElement>(null)
  const aim = useRef<string | null>(null)
  useLayoutEffect(() => {
    const day = aim.current ?? now
    aim.current = null
    const area = scroller.current!
    const width = track.current!.offsetWidth
    const names = area.scrollWidth - width
    const at = start <= day && day < end ? daysBetween(start, day) / total : 0
    area.scrollLeft = at * width - (area.clientWidth - names) / 3
  }, [start, end, total, now])

  const daysOf = (distance: number) =>
    Math.round((distance / (track.current?.offsetWidth || 1)) * total)

  /** `target` harus menunggu `source`. */
  const connect = (source: string, target?: string) => {
    const row = rows.find((r) => r.page.id === target)
    if (!dependency || !row || !target || target === source) return
    const known = blockersOf(row, dependency)
    if (known.includes(source)) return
    if (wouldLoop(rows, dependency, target, source)) {
      toast.error("These rows would end up waiting for each other.")
      return
    }
    setCell(databaseId, target, dependency, [...known, source])
  }
  const disconnect = (source: Row, target: Row) => {
    const known = blockersOf(target, dependency!)
    setCell(
      databaseId,
      target.page.id,
      dependency!,
      known.filter((id) => id !== source.page.id)
    )
    toastUndo(`“${rowName(target)}” no longer waits for “${rowName(source)}”.`)
  }
  const reschedule = async (id: string, value: string) => {
    const pushed =
      dependency && view.dependency?.shift
        ? pushLater(rows, column, dependency, id, value)
        : []
    try {
      await asOne(async () => {
        setValue(databaseId, id, column.id, value)
        await setCells(databaseId, column, pushed)
      })
      if (pushed.length > 0) {
        toastUndo(`${plural(pushed.length, "waiting row")} moved along.`)
      }
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const visible = rows.slice(0, limit)
  const names = new Map(rows.map((row) => [row.page.id, rowName(row)]))
  const waits = (row: Row) =>
    dependency
      ? blockersOf(row, dependency)
          .flatMap((id) => names.get(id) ?? [])
          .join(", ")
      : ""

  return (
    <DndContext
      sensors={sensors}
      autoScroll={false}
      onDragStart={({ active }) => {
        const [id, edge] = String(active.id).split("@")
        setDrag({ id, edge: edge as Edge, days: 0, x: 0, y: 0 })
      }}
      onDragMove={(event) => {
        const { x, y } = event.delta
        if (String(event.active.id).endsWith("@link")) {
          const target = rowUnder(event)
          setDrag((now) => now && { ...now, x, y, target })
          return
        }
        const days = daysOf(x)
        setDrag((now) => (now && now.days !== days ? { ...now, days } : now))
      }}
      onDragCancel={() => setDrag(null)}
      onDragEnd={(event) => {
        const { active, delta } = event
        setDrag(null)
        // Gerakan terakhir bisa belum sempat masuk ke `drag`.
        const days = daysOf(delta.x)
        const [id, edge] = String(active.id).split("@")
        if (edge === "link") return connect(id, rowUnder(event))
        const row = rows.find((r) => r.page.id === id)
        const value = row && getValue(row, column)
        if (!value || days === 0) return
        void reschedule(id, change(String(value), edge as Edge, days))
      }}
    >
      <div className="flex flex-wrap items-center gap-1 py-2">
        <h2 aria-live="polite" className="mr-auto text-sm font-medium">
          {months.length === 1
            ? longMonth(start)
            : `${longMonth(start)} – ${longMonth(`${last}-01`)}`}
        </h2>
        <div role="group" aria-label="Time scale" className="flex">
          {(Object.keys(SCALES) as Scale[]).map((id) => (
            <Button
              key={id}
              size="sm"
              variant={id === scale ? "secondary" : "ghost"}
              aria-pressed={id === scale}
              onClick={() => {
                updateDatabase(
                  databaseId,
                  changeView(view.id, () => ({ scale: id }))
                )
                show(
                  inside
                    ? around(now, SCALES[id].before)
                    : shiftMonth(month, before - SCALES[id].before)
                )
              }}
            >
              {SCALES[id].label}
            </Button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={() => show(around(now))}>
          Today
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous period"
          onClick={() => show(shiftMonth(month, -step))}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next period"
          onClick={() => show(shiftMonth(month, step))}
        >
          <ChevronRightIcon />
        </Button>
      </div>
      <div ref={scroller} className="overflow-x-auto border-t">
        <div className="relative min-w-[40rem]">
          {/* Garis bulan dan hari ini, di belakang semua baris. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 flex"
          >
            <div className="w-28 shrink-0 sm:w-44" />
            <div className="relative flex-1">
              {months.slice(1).map((m) => (
                <span
                  key={m}
                  className="absolute inset-y-0 border-l"
                  style={{ left: place(`${m}-01`) }}
                />
              ))}
              {inside && (
                <span
                  className="absolute top-5 bottom-0 border-l border-primary"
                  style={{ left: place(now) }}
                />
              )}
            </div>
          </div>
          <div aria-hidden className="flex border-b text-xs">
            <div className={cn(nameClass, "text-muted-foreground")}>Name</div>
            <div
              ref={track}
              className={cn("relative flex-1", marks.length ? "h-11" : "h-6")}
            >
              {months.map((m) => (
                <span
                  key={m}
                  className="absolute top-1 truncate px-1.5 text-muted-foreground"
                  style={{
                    left: place(`${m}-01`),
                    width: `${100 / months.length}%`,
                  }}
                >
                  {months.length > 3
                    ? shortMonth(`${m}-01`)
                    : longMonth(`${m}-01`)}
                </span>
              ))}
              {marks.map(({ day, label }) => (
                <span
                  key={day}
                  className={cn(
                    "absolute bottom-1 flex h-4 justify-center text-xs leading-4 tabular-nums",
                    day === now
                      ? "bg-primary font-medium text-primary-foreground"
                      : "text-muted-foreground"
                  )}
                  style={{ left: place(day), width: `${100 / total}%` }}
                >
                  <span className="shrink-0">{label}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="relative">
            <ul>
              {visible.map((row) => {
                const moving = drag?.id === row.page.id ? drag : null
                return (
                  <TimelineRow
                    key={row.page.id}
                    databaseId={databaseId}
                    row={row}
                    column={column}
                    color={color}
                    start={start}
                    end={end}
                    now={now}
                    edge={moving?.edge}
                    days={moving?.days ?? 0}
                    linkable={dependency !== undefined && !locked}
                    target={
                      drag?.target === row.page.id && drag.id !== row.page.id
                    }
                    waits={waits(row)}
                    onShow={(day) => {
                      aim.current = day
                      show(around(day))
                    }}
                  />
                )
              })}
            </ul>
            {dependency && (
              <Lines
                rows={visible}
                column={column}
                dependency={dependency}
                start={start}
                end={end}
                drag={drag}
                onRemove={locked ? undefined : disconnect}
              />
            )}
          </div>
          <div className="flex">
            <QuickAdd
              label="Add row to timeline"
              className="sticky left-0 z-20 h-8 w-28 bg-background px-2 sm:w-44"
              inputClassName="sticky left-0 z-20 h-8 w-44"
              onAdd={(title) =>
                onAdd({ [column.id]: inside ? now : start }, title)
              }
            >
              <PlusIcon className="size-3.5" /> Add
            </QuickAdd>
          </div>
        </div>
      </div>
      {rows.length === 0 && (
        <p className="py-3 text-sm text-muted-foreground">No rows to show.</p>
      )}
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
    </DndContext>
  )
}

type RowProps = {
  databaseId: string
  row: Row
  column: Column
  color?: Column
  start: string
  end: string
  now: string
  /** Terisi selama batangnya ditarik. */
  edge?: Edge
  days: number
  /** Punya titik untuk menarik garis ke baris yang menunggunya. */
  linkable: boolean
  /** Garis yang sedang ditarik ada di atas baris ini. */
  target: boolean
  /** Nama baris yang ditunggunya. */
  waits: string
  onShow: (day: string) => void
}

const TimelineRow = memo(
  function TimelineRow(props: RowProps) {
    const { databaseId, row, column, start, end, now, onShow } = props
    const locked = useTableLock().rows
    const { onContextMenu, menu } = useRowMenu(row)
    const name = rowName(row)
    const stored = getValue(row, column)
    const value =
      stored && props.edge
        ? change(String(stored), props.edge, props.days)
        : stored
    const range = parseRange(value)
    const first = range && dayOf(range.start)
    // Hari terakhirnya ikut terisi penuh.
    const after = range && shiftDay(dayOf(range.end ?? range.start), 1)
    return (
      <li
        data-timeline-row={row.page.id}
        onContextMenu={onContextMenu}
        className={cn(
          "flex h-9 border-b text-sm hover:bg-muted/40",
          props.target && "bg-muted"
        )}
      >
        {menu}
        <div className={nameClass}>
          <RowLink
            id={row.page.id}
            data-tip={name}
            className="truncate outline-none hover:underline focus-visible:underline"
          >
            <RowTitle row={row} />
          </RowLink>
        </div>
        <div className="relative min-w-0 flex-1">
          {!first || !after ? (
            !locked && (
              <button
                type="button"
                aria-label={`Set a date for ${name}`}
                className="group/empty absolute inset-0 px-2 text-left text-xs text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect()
                  // Lewat papan ketik tidak ada letak yang ditunjuk.
                  const day =
                    event.detail === 0
                      ? start <= now && now < end
                        ? now
                        : start
                      : shiftDay(
                          start,
                          Math.floor(
                            ((event.clientX - box.left) / box.width) *
                              daysBetween(start, end)
                          )
                        )
                  setValue(databaseId, row.page.id, column.id, day)
                }}
              >
                <span className="opacity-0 group-hover/empty:opacity-100 group-focus-visible/empty:opacity-100 pointer-coarse:opacity-100">
                  Click to set a date
                </span>
              </button>
            )
          ) : after <= start || first >= end ? (
            <Button
              variant="ghost"
              size="xs"
              aria-label={`Show ${name} on the timeline`}
              className={cn(
                "absolute top-1/2 -translate-y-1/2 font-normal text-muted-foreground",
                first >= end ? "right-1" : "left-1"
              )}
              onClick={() => onShow(first)}
            >
              {first < end && <ArrowLeftIcon />}
              {formatRange(first)}
              {first >= end && <ArrowRightIcon />}
            </Button>
          ) : (
            <Bar {...props} value={String(value)} first={first} after={after} />
          )}
        </div>
      </li>
    )
  },
  // Baris yang dihitung ulang selalu objek baru.
  (a, b) =>
    a.row.page === b.row.page &&
    a.column === b.column &&
    a.color === b.color &&
    a.start === b.start &&
    a.end === b.end &&
    a.now === b.now &&
    a.edge === b.edge &&
    a.days === b.days &&
    a.linkable === b.linkable &&
    a.target === b.target &&
    a.waits === b.waits &&
    getValue(a.row, a.column) === getValue(b.row, b.column) &&
    (!a.color || getValue(a.row, a.color) === getValue(b.row, a.color))
)

function Bar({
  row,
  color,
  start,
  end,
  edge,
  value,
  first,
  after,
  linkable,
  waits,
}: RowProps & { value: string; first: string; after: string }) {
  const locked = useTableLock().rows
  const { setNodeRef, listeners } = useDraggable({
    id: `${row.page.id}@move`,
    disabled: locked,
  })
  const total = daysBetween(start, end)
  const from = first < start ? start : first
  const to = after > end ? end : after
  const option = color && selectedOptions(color, getValue(row, color))[0]
  const text = `${rowName(row)}, ${formatRange(value)}${waits && `, waits for ${waits}`}`
  const dragged = edge !== undefined && edge !== "link"
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-bar={rowName(row)}
      className={cn(
        "group/bar absolute inset-y-1.5 min-w-2 touch-manipulation",
        !locked && "cursor-grab",
        optionColors[option?.color ?? "gray"],
        dragged && "z-10 cursor-grabbing ring-1 ring-ring"
      )}
      style={{
        left: `${(daysBetween(start, from) / total) * 100}%`,
        width: `${(daysBetween(from, to) / total) * 100}%`,
      }}
    >
      <RowLink
        id={row.page.id}
        aria-label={text}
        data-tip={option ? `${text}, ${option.name}` : text}
        className={cn(
          "block h-full truncate text-sm leading-6 outline-none focus-visible:ring-1 focus-visible:ring-ring",
          // Batangnya mengikuti penunjuk, jadi melepasnya bisa membuka tautan.
          edge && "pointer-events-none"
        )}
      >
        {/* Jaraknya di dalam, supaya batang sehari tidak melebar. */}
        <span className="px-2">
          {dragged ? formatRange(value) : <RowTitle row={row} />}
        </span>
      </RowLink>
      {!locked && first >= start && <Handle row={row} edge="start" />}
      {!locked && after <= end && <Handle row={row} edge="end" />}
      {linkable && after <= end && <LinkHandle row={row} />}
    </div>
  )
}

/** Titik di belakang batang, ditarik ke baris yang harus menunggunya. */
function LinkHandle({ row }: { row: Row }) {
  const { setNodeRef, listeners } = useDraggable({ id: `${row.page.id}@link` })
  return (
    <span
      ref={setNodeRef}
      {...listeners}
      data-link={rowName(row)}
      data-tip="Drag to a row that has to wait for this one"
      className="absolute inset-y-0 -right-6 flex w-5 cursor-crosshair touch-manipulation items-center justify-center opacity-0 group-hover/bar:opacity-100 pointer-coarse:opacity-100"
    >
      <span className="size-2 rounded-full border border-muted-foreground bg-background" />
    </span>
  )
}

const ROW = 36
/** Jarak garis dari ujung batang sebelum berbelok. */
const TURN = 8

/** Garis siku dari akhir satu batang ke awal batang lainnya. */
function route(x1: number, y1: number, x2: number, y2: number): string {
  if (x2 >= x1 + 2 * TURN) return `M${x1} ${y1}h${TURN}V${y2}H${x2}`
  // Lewat batas baris, supaya tidak menutupi batangnya.
  const border = y2 + (y2 > y1 ? -ROW / 2 : ROW / 2)
  return `M${x1} ${y1}h${TURN}V${border}H${x2 - TURN}V${y2}H${x2}`
}

function Lines({
  rows,
  column,
  dependency,
  start,
  end,
  drag,
  onRemove,
}: {
  rows: Row[]
  column: Column
  dependency: Column
  start: string
  end: string
  drag: { id: string; edge: Edge; days: number; x: number; y: number } | null
  /** Kosong bila garisnya hanya untuk dilihat. */
  onRemove?: (source: Row, target: Row) => void
}) {
  const [area, width] = useWidth()
  const total = daysBetween(start, end)
  const x = (day: string) => (daysBetween(start, day) / total) * width
  const bars = new Map(
    rows.map((row, index) => {
      const stored = getValue(row, column)
      const value =
        stored && drag?.id === row.page.id
          ? change(String(stored), drag.edge, drag.days)
          : stored
      const range = parseRange(value)
      return [
        row.page.id,
        range && {
          row,
          value,
          from: x(dayOf(range.start)),
          to: x(shiftDay(dayOf(range.end ?? range.start), 1)),
          y: index * ROW + ROW / 2,
        },
      ]
    })
  )
  const pulled = drag?.edge === "link" && bars.get(drag.id)
  return (
    <div
      ref={area}
      className="pointer-events-none absolute inset-y-0 right-0 left-28 z-10 sm:left-44"
    >
      <svg aria-hidden className="size-full overflow-hidden">
        {[...bars.values()].flatMap((target) =>
          !target
            ? []
            : blockersOf(target.row, dependency).flatMap((id) => {
                const source = bars.get(id)
                if (!source) return []
                const late = delayNeeded(source.value, target.value) > 0
                const path = route(source.to, source.y, target.from, target.y)
                return (
                  <g
                    key={`${id}/${target.row.page.id}`}
                    data-dependency={`${rowName(source.row)} → ${rowName(target.row)}`}
                    data-late={late || undefined}
                    className={cn(
                      "group/line",
                      late ? "text-destructive" : "text-muted-foreground"
                    )}
                  >
                    <path
                      d={path}
                      className="fill-none stroke-current group-hover/line:stroke-2"
                    />
                    <path
                      d={`M${target.from} ${target.y}l-5 -3.5v7z`}
                      className="fill-current"
                    />
                    {onRemove && (
                      <path
                        d={path}
                        strokeWidth={9}
                        className="[pointer-events:stroke] cursor-pointer fill-none stroke-transparent"
                        onClick={() => onRemove(source.row, target.row)}
                        data-tip={`“${rowName(target.row)}” waits for “${rowName(source.row)}”. Click to remove.`}
                      />
                    )}
                  </g>
                )
              })
        )}
        {pulled && (
          <path
            d={`M${pulled.to} ${pulled.y}l${drag.x + 14} ${drag.y}`}
            className="fill-none stroke-primary"
          />
        )}
      </svg>
    </div>
  )
}

/** Ujung batang yang bisa ditarik untuk memanjangkannya. */
function Handle({ row, edge }: { row: Row; edge: "start" | "end" }) {
  const { setNodeRef, listeners } = useDraggable({
    id: `${row.page.id}@${edge}`,
  })
  return (
    <span
      ref={setNodeRef}
      {...listeners}
      data-edge={edge}
      className={cn(
        "absolute inset-y-0 w-2 cursor-ew-resize touch-manipulation group-hover/bar:bg-current/25",
        // Batang sehari tetap menyisakan tempat untuk memegang tengahnya.
        edge === "start" ? "-left-1" : "-right-1"
      )}
    />
  )
}
