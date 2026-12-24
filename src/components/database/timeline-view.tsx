import { memo, useRef, useState } from "react"
import { DndContext, useDraggable } from "@dnd-kit/core"
import { Link } from "@tanstack/react-router"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
} from "lucide-react"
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
import { SCALES, timelineSpan, type Scale } from "@/lib/chart"
import { useToday } from "@/lib/clock"
import { setValue, updateDatabase } from "@/lib/databases"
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
import { cn } from "@/lib/utils"
import { QuickAdd, RowTitle, rowName } from "./cards"
import { optionColors } from "./cell-class"

const PAGE_SIZE = 50
/** Kolom nama tetap terlihat saat waktunya digulir ke samping. */
const nameClass =
  "sticky left-0 z-20 flex w-28 shrink-0 items-center border-r bg-background px-2 sm:w-44"

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC",
    ...options,
  })
  return (day: string) => formatter.format(new Date(`${day}T00:00:00Z`))
}
const longMonth = format({ month: "long", year: "numeric" })
const shortMonth = format({ month: "short" })

/** Bulan yang terakhir dilihat, supaya kembali dari halaman baris tidak melompat. */
const lastMonth = new Map<string, string>()

type Edge = "move" | "start" | "end"
const change = (value: string, edge: Edge, days: number) =>
  edge === "move" ? shiftRange(value, days) : resizeRange(value, edge, days)

export function TimelineView({
  databaseId,
  view,
  column,
  color,
  rows,
  onAdd,
}: {
  databaseId: string
  view: View
  column: Column
  color?: Column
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
  const track = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{
    id: string
    edge: Edge
    days: number
  } | null>(null)

  const { start, end, months, marks } = timelineSpan(month, scale)
  const total = daysBetween(start, end)
  const place = (day: string) => `${(daysBetween(start, day) / total) * 100}%`
  const inside = start <= now && now < end
  const last = months.at(-1)!

  const daysOf = (distance: number) =>
    Math.round((distance / (track.current?.offsetWidth || 1)) * total)

  return (
    <DndContext
      sensors={sensors}
      autoScroll={false}
      onDragStart={({ active }) => {
        const [id, edge] = String(active.id).split("@")
        setDrag({ id, edge: edge as Edge, days: 0 })
      }}
      onDragMove={({ delta }) => {
        const days = daysOf(delta.x)
        setDrag((now) => (now && now.days !== days ? { ...now, days } : now))
      }}
      onDragCancel={() => setDrag(null)}
      onDragEnd={({ active, delta }) => {
        setDrag(null)
        // Gerakan terakhir bisa belum sempat masuk ke `drag`.
        const days = daysOf(delta.x)
        const [id, edge] = String(active.id).split("@")
        const row = rows.find((r) => r.page.id === id)
        const value = row && getValue(row, column)
        if (!value || days === 0) return
        setValue(
          databaseId,
          id,
          column.id,
          change(String(value), edge as Edge, days)
        )
      }}
    >
      <div className="flex flex-wrap items-center gap-1 py-2">
        <h2 aria-live="polite" className="mr-auto text-sm font-medium">
          {months.length === 1
            ? longMonth(start)
            : `${longMonth(start)} – ${longMonth(`${last}-01`)}`}
        </h2>
        <div role="group" aria-label="Panjang waktu" className="flex">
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
          Hari ini
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Waktu sebelumnya"
          onClick={() => show(shiftMonth(month, -step))}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Waktu berikutnya"
          onClick={() => show(shiftMonth(month, step))}
        >
          <ChevronRightIcon />
        </Button>
      </div>
      <div className="overflow-x-auto border-t">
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
            <div className={cn(nameClass, "text-muted-foreground")}>Nama</div>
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
                    "absolute bottom-1 flex h-4 justify-center text-[0.625rem] leading-4 tabular-nums",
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
          <ul>
            {rows.slice(0, limit).map((row) => {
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
                  onShow={(day) => show(around(day))}
                />
              )
            })}
          </ul>
          <div className="flex">
            <QuickAdd
              label="Tambah baris di linimasa"
              className="sticky left-0 z-20 h-8 w-28 px-2 sm:w-44"
              inputClassName="sticky left-0 z-20 h-8 w-44"
              onAdd={(title) =>
                onAdd({ [column.id]: inside ? now : start }, title)
              }
            >
              <PlusIcon className="size-3.5" /> Tambah
            </QuickAdd>
          </div>
        </div>
      </div>
      {rows.length === 0 && (
        <p className="py-3 text-sm text-muted-foreground">
          Tidak ada baris untuk ditampilkan.
        </p>
      )}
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
  onShow: (day: string) => void
}

const TimelineRow = memo(
  function TimelineRow(props: RowProps) {
    const { databaseId, row, column, start, end, now, onShow } = props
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
      <li className="flex h-9 border-b text-sm hover:bg-muted/40">
        <div className={nameClass}>
          <Link
            to="/p/$pageId"
            params={{ pageId: row.page.id }}
            draggable={false}
            title={name}
            className="truncate outline-none hover:underline focus-visible:underline"
          >
            <RowTitle row={row} />
          </Link>
        </div>
        <div className="relative min-w-0 flex-1">
          {!first || !after ? (
            <button
              type="button"
              aria-label={`Pasang tanggal untuk ${name}`}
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
                Klik untuk memasang tanggal
              </span>
            </button>
          ) : after <= start || first >= end ? (
            <Button
              variant="ghost"
              size="xs"
              aria-label={`Tampilkan ${name} di linimasa`}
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
}: RowProps & { value: string; first: string; after: string }) {
  const { setNodeRef, listeners } = useDraggable({ id: `${row.page.id}@move` })
  const total = daysBetween(start, end)
  const from = first < start ? start : first
  const to = after > end ? end : after
  const option = color && selectedOptions(color, getValue(row, color))[0]
  const text = `${rowName(row)}, ${formatRange(value)}`
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-bar={rowName(row)}
      className={cn(
        "group/bar absolute inset-y-1.5 min-w-2 cursor-grab touch-manipulation",
        optionColors[option?.color ?? "gray"],
        edge && "z-10 cursor-grabbing ring-1 ring-ring"
      )}
      style={{
        left: `${(daysBetween(start, from) / total) * 100}%`,
        width: `${(daysBetween(from, to) / total) * 100}%`,
      }}
    >
      <Link
        to="/p/$pageId"
        params={{ pageId: row.page.id }}
        draggable={false}
        aria-label={text}
        title={option ? `${text}, ${option.name}` : text}
        className={cn(
          "block h-full truncate text-xs leading-6 outline-none focus-visible:ring-1 focus-visible:ring-ring",
          // Batangnya mengikuti penunjuk, jadi melepasnya bisa membuka tautan.
          edge && "pointer-events-none"
        )}
      >
        {/* Jaraknya di dalam, supaya batang sehari tidak melebar. */}
        <span className="px-2">
          {edge ? formatRange(value) : <RowTitle row={row} />}
        </span>
      </Link>
      {first >= start && <Handle row={row} edge="start" />}
      {after <= end && <Handle row={row} edge="end" />}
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
