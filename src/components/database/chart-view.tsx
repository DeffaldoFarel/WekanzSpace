import { useEffect, useId, useMemo, useState } from "react"
import {
  ChartColumnIcon,
  ChartLineIcon,
  ChartPieIcon,
  HashIcon,
  SettingsIcon,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Option, Select } from "@/components/select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  chartCalculations,
  chartColumns,
  chartData,
  chartOf,
  niceTicks,
  type Chart,
  type Point,
} from "@/lib/chart"
import { updateDatabase } from "@/lib/databases"
import { INTERVALS } from "@/lib/groups"
import {
  changeView,
  valueType,
  type ChartSettings,
  type Column,
  type Row,
  type View,
} from "@/lib/table"
import { useWidth } from "@/lib/use-width"
import { cn, plural } from "@/lib/utils"
import { cardAction } from "./cell-class"
import { useTableLock } from "./table-lock"

const kinds: Record<
  ChartSettings["kind"],
  { label: string; icon: LucideIcon }
> = {
  bar: { label: "Bar", icon: ChartColumnIcon },
  line: { label: "Line", icon: ChartLineIcon },
  pie: { label: "Pie", icon: ChartPieIcon },
  number: { label: "Number", icon: HashIcon },
}

export function ChartView({
  databaseId,
  view,
  columns,
  rows,
  quiet = false,
}: {
  databaseId: string
  view: View
  columns: Column[]
  rows: Row[]
  /** Di dalam kartu, yang tidak punya Options: diatur dari tombolnya sendiri. */
  quiet?: boolean
}) {
  const chart = useMemo(() => chartOf(view, columns), [view, columns])
  const lock = useTableLock()
  const { points, notes } = useMemo(() => chartData(rows, chart), [rows, chart])
  const { kind, title } = chart
  // Waktu berjalan ke kanan; nama yang panjang lebih terbaca di samping batang.
  const upright =
    kind === "line" || (kind === "bar" && valueType(chart.group) === "date")
  return (
    <section aria-label={title} className="py-3">
      <div className="flex min-h-7 items-start gap-1">
        <h3 className="mr-auto min-w-0 py-1 text-sm font-medium">{title}</h3>
        {quiet && !lock.setup && (
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cardAction}
                  aria-label="Edit chart"
                  title="Edit chart"
                />
              }
            >
              <SettingsIcon />
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 gap-2.5 p-2.5">
              <ChartPanel
                databaseId={databaseId}
                view={view}
                columns={columns}
              />
            </PopoverContent>
          </Popover>
        )}
      </div>
      {kind === "number" ? (
        <p className="py-1 text-4xl font-semibold">
          {chart.format(points[0].value)}
        </p>
      ) : points.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          Nothing to chart yet.
        </p>
      ) : kind === "pie" ? (
        <Pie chart={chart} points={points} />
      ) : upright ? (
        <Plot chart={chart} points={points} />
      ) : (
        <Bars chart={chart} points={points} />
      )}
      {notes.length > 0 && (
        <p className="pt-2 text-xs text-muted-foreground">{notes.join(" ")}</p>
      )}
    </section>
  )
}

// ── Pengaturan ───────────────────────────────────────────────────────────────

export function ChartPanel({
  databaseId,
  view,
  columns,
}: {
  databaseId: string
  view: View
  columns: Column[]
}) {
  const chart = chartOf(view, columns)
  const { kind, interval, measure, calculation, group } = chart
  const available = chartColumns(columns)
  const update = (patch: Partial<ChartSettings>, column = view.column) =>
    updateDatabase(
      databaseId,
      changeView(view.id, () => ({
        column,
        chart: { kind, interval, calculation, measure: measure?.id, ...patch },
      }))
    )
  const measurable = available.filter(
    (c) => chartCalculations(kind, c).length > 0
  )
  return (
    <>
      <div role="group" aria-label="Chart type" className="grid grid-cols-4">
        {(Object.keys(kinds) as ChartSettings["kind"][]).map((id) => {
          const { label, icon: Icon } = kinds[id]
          return (
            <Button
              key={id}
              variant={id === kind ? "secondary" : "ghost"}
              aria-pressed={id === kind}
              className="h-auto flex-col gap-1 py-1.5 font-normal"
              onClick={() => update({ kind: id })}
            >
              <Icon /> {label}
            </Button>
          )
        })}
      </div>
      <Choice
        label="What to measure"
        value={measure?.id ?? ""}
        onChange={(id) => {
          const column = available.find((c) => c.id === id)
          update({
            measure: column?.id,
            calculation: column
              ? chartCalculations(kind, column)[0][0]
              : "count",
          })
        }}
        options={[
          ["", "Row count"],
          ...measurable.map((c): [string, string] => [c.id, c.name]),
        ]}
      />
      {measure && (
        <Choice
          label="Calculation"
          value={calculation}
          onChange={(id) => update({ calculation: id })}
          options={chartCalculations(kind, measure)}
        />
      )}
      {kind !== "number" && (
        <Choice
          label="Group by"
          value={group.id}
          onChange={(id) => update({}, id)}
          options={available.map((c) => [c.id, c.name])}
        />
      )}
      {kind !== "number" && valueType(group) === "date" && (
        <Choice
          label="By"
          value={interval}
          onChange={(id) =>
            update({ interval: id as ChartSettings["interval"] })
          }
          options={Object.entries(INTERVALS)}
        />
      )}
    </>
  )
}

export const Choice = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: [string, string][]
  onChange: (value: string) => void
}) => (
  <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
    {label}
    <Select
      size="sm"
      aria-label={label}
      className="w-36 text-foreground"
      value={value}
      onChange={onChange}
    >
      {options.map(([id, name]) => (
        <Option key={id} value={id}>
          {name || "Untitled"}
        </Option>
      ))}
    </Select>
  </label>
)

// ── Batang mendatar ──────────────────────────────────────────────────────────

/** Semua angkanya tertulis di ujung batangnya, jadi tidak perlu sumbu. */
function Bars({ chart, points }: { chart: Chart; points: Point[] }) {
  const values = points.map((p) => p.value ?? 0)
  const low = Math.min(0, ...values)
  const span = Math.max(0, ...values) - low || 1
  return (
    <ul className="flex flex-col gap-1 py-1">
      {points.map(({ key, label, value }) => {
        const size = (Math.abs(value ?? 0) / span) * 100
        const from = ((Math.min(0, value ?? 0) - low) / span) * 100
        return (
          <li
            key={key}
            className="group/point flex items-center gap-2 py-0.5 text-xs hover:bg-muted/40"
          >
            <span
              data-tip={label}
              className="w-[30%] max-w-40 shrink-0 truncate text-right text-muted-foreground"
            >
              {label}
            </span>
            {/* Ruang di kanan untuk angka di ujung batang terpanjang. */}
            <span className="flex h-5 min-w-0 flex-1 items-center pr-20">
              <span className="relative h-full flex-1">
                <span
                  className={cn(
                    "glide absolute inset-y-0 bg-(--chart-blue) group-hover/point:opacity-80",
                    (value ?? 0) < 0 ? "rounded-l-[4px]" : "rounded-r-[4px]"
                  )}
                  style={{ left: `${from}%`, width: `${size}%` }}
                />
                <span
                  className="glide absolute inset-y-0 flex items-center pl-1.5 whitespace-nowrap tabular-nums"
                  style={{ left: `${from + size}%` }}
                >
                  {chart.format(value)}
                </span>
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// ── Lingkaran ────────────────────────────────────────────────────────────────

const SLOTS = ["blue", "orange", "aqua", "yellow", "pink", "green"]

/** Warna pilihannya sendiri, kecuali ada yang kembar. */
function sliceColors(points: Point[]): string[] {
  const own = points.map(({ key, color }) =>
    key === "" || key === "other" ? "gray" : color
  )
  const distinct =
    own.every((color) => color) && new Set(own).size === own.length
  // Abu-abu hanya untuk satu potongan: sisanya, atau yang kosong.
  const rest = points.at(-1)?.key
  return points.map(({ key }, index) => {
    const gray = key === rest && (key === "" || key === "other")
    const name = distinct ? own[index] : gray ? "gray" : SLOTS[index]
    return `var(--chart-${name})`
  })
}

const RADIUS = 40
const ROUND = 2 * Math.PI * RADIUS
/** Ukuran huruf supaya `text` muat di lubang lingkarannya, dalam piksel. */
const fitCenter = (text: string) => Math.min(16, 150 / text.length)
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
})

function Pie({ chart, points }: { chart: Chart; points: Point[] }) {
  const [active, setActive] = useState<string | null>(null)
  const colors = sliceColors(points)
  const total = points.reduce((sum, { value }) => sum + (value ?? 0), 0)
  // Celah antar potongan selebar dua piksel di gambar 160 piksel.
  const gap = points.length > 1 ? 1.25 : 0
  const sizes = points.map(({ value }) => ((value ?? 0) / total) * ROUND)
  const slices = points.map((point, index) => ({
    point,
    color: colors[index],
    size: sizes[index],
    start: sizes.slice(0, index).reduce((sum, size) => sum + size, 0),
  }))
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 py-2">
      <div className="relative size-40 shrink-0">
        <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
          {slices.map(({ point, color, size, start }) => (
            <circle
              key={point.key}
              className="glide"
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              stroke={color}
              strokeWidth="16"
              strokeDasharray={`${Math.max(size - gap, 0.4)} ${ROUND}`}
              strokeDashoffset={-start}
              opacity={active === null || active === point.key ? 1 : 0.35}
              onPointerEnter={() => setActive(point.key)}
              onPointerLeave={() => setActive(null)}
            />
          ))}
        </svg>
        <p className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-xs text-muted-foreground">
          <span
            className="leading-6 font-semibold text-foreground"
            style={{ fontSize: fitCenter(chart.format(total)) }}
          >
            {chart.format(total)}
          </span>
          Total
        </p>
      </div>
      <ul className="flex min-w-44 flex-1 flex-col text-xs">
        {slices.map(({ point, color }) => (
          <li
            key={point.key}
            className={cn(
              "flex items-center gap-2 px-1.5 py-1",
              active === point.key && "bg-muted"
            )}
            onPointerEnter={() => setActive(point.key)}
            onPointerLeave={() => setActive(null)}
          >
            <span
              aria-hidden
              className="size-2.5 shrink-0"
              style={{ background: color }}
            />
            <span data-tip={point.label} className="mr-auto truncate">
              {point.label}
            </span>
            <span className="tabular-nums">{chart.format(point.value)}</span>
            <span className="w-12 text-right text-muted-foreground tabular-nums">
              {percent.format((point.value ?? 0) / total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── Garis dan batang tegak ───────────────────────────────────────────────────

const HEIGHT = 220
const TOP = 12
const BOTTOM = 24
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
})

function Plot({ chart, points }: { chart: Chart; points: Point[] }) {
  const [ref, width] = useWidth()
  // Selagi lebarnya berubah, isinya mengikuti tanpa tertinggal.
  const [steady, setSteady] = useState(width)
  useEffect(() => {
    const timer = setTimeout(() => setSteady(width), 100)
    return () => clearTimeout(timer)
  }, [width])
  const glide = steady === width && "glide"
  const [active, setActive] = useState<number | null>(null)
  const tableId = useId()
  const [showTable, setShowTable] = useState(false)
  const line = chart.kind === "line"

  const ticks = niceTicks(points.map((p) => p.value))
  const low = ticks[0]
  const high = ticks.at(-1)!
  const large = Math.max(Math.abs(low), high) >= 10_000
  const tickText = (tick: number) =>
    large ? compact.format(tick) : chart.format(tick)
  const left = Math.max(...ticks.map((t) => tickText(t).length)) * 6.5 + 10
  const inner = Math.max(width - left - 8, 1)
  const band = inner / points.length
  const x = (index: number) => left + band * (index + 0.5)
  const y = (value: number) =>
    TOP + ((high - value) / (high - low)) * (HEIGHT - TOP - BOTTOM)
  const thickness = Math.max(1, Math.min(24, band - 2))

  // Tulisan di sumbu dijarangkan sampai tidak saling menimpa.
  const widest = Math.max(...points.map((p) => p.short.length))
  const labelWidth = Math.min(widest * 6 + 12, 96)
  const every = Math.max(1, Math.ceil(labelWidth / band))

  const move = (index: number) =>
    setActive(Math.max(0, Math.min(points.length - 1, index)))
  const chosen = active === null ? undefined : points[active]

  // Garis terputus di tempat yang tidak punya nilai.
  const path = points
    .map(({ value }, index) =>
      value === null
        ? ""
        : `${index > 0 && points[index - 1].value !== null ? "L" : "M"}${x(index)},${y(value)}`
    )
    .join("")

  return (
    <>
      <div
        ref={ref}
        role="img"
        aria-label={`${chart.title} chart, ${plural(points.length, "point")}. Use the left and right arrow keys to read it.`}
        aria-describedby={chosen ? `${tableId}-active` : undefined}
        tabIndex={0}
        className="relative outline-none focus-visible:ring-1 focus-visible:ring-ring"
        style={{ height: HEIGHT }}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          move(Math.floor((event.clientX - box.left - left) / band))
        }}
        onPointerLeave={() => setActive(null)}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) {
            move(points.length - 1)
          }
        }}
        onBlur={() => setActive(null)}
        onKeyDown={(event) => {
          const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
          if (!by) return
          event.preventDefault()
          move((active ?? points.length) + by)
        }}
      >
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            aria-hidden
            className="absolute inset-0 text-[0.6875rem]"
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={left}
                  x2={width - 8}
                  y1={y(tick)}
                  y2={y(tick)}
                  className={
                    tick === 0 ? "stroke-muted-foreground/50" : "stroke-border"
                  }
                />
                <text
                  x={left - 6}
                  y={y(tick)}
                  dy="0.35em"
                  textAnchor="end"
                  className="fill-muted-foreground tabular-nums"
                >
                  {tickText(tick)}
                </text>
              </g>
            ))}
            {points.map(({ key, short }, index) =>
              // Dihitung dari kanan, supaya yang terbaru selalu tertulis.
              (points.length - 1 - index) % every === 0 ? (
                <text
                  key={key}
                  x={Math.min(
                    x(index),
                    width - Math.min(short.length, 15) * 3 - 4
                  )}
                  y={HEIGHT - 7}
                  textAnchor="middle"
                  className="fill-muted-foreground"
                >
                  {short.length > 15 ? `${short.slice(0, 14)}…` : short}
                </text>
              ) : null
            )}
            {line ? (
              <>
                {active !== null && (
                  <line
                    x1={x(active)}
                    x2={x(active)}
                    y1={TOP}
                    y2={HEIGHT - BOTTOM}
                    className="stroke-muted-foreground/50"
                  />
                )}
                <path
                  d={path}
                  fill="none"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className={cn("stroke-(--chart-blue)", glide)}
                />
                {points.map(({ key, value }, index) =>
                  value !== null &&
                  (index === active ||
                    index === points.length - 1 ||
                    band >= 24) ? (
                    <circle
                      key={key}
                      cx={x(index)}
                      cy={y(value)}
                      r="4"
                      strokeWidth="2"
                      className={cn(
                        "fill-(--chart-blue) stroke-background",
                        glide
                      )}
                    />
                  ) : null
                )}
              </>
            ) : (
              points.map(({ key, value }, index) =>
                value ? (
                  <path
                    key={key}
                    d={columnPath(x(index), y(0), y(value), thickness)}
                    className={cn("fill-(--chart-blue)", glide)}
                    opacity={active === null || active === index ? 1 : 0.45}
                  />
                ) : null
              )
            )}
          </svg>
        )}
        {chosen && active !== null && (
          <p
            id={`${tableId}-active`}
            role="status"
            className="pointer-events-none absolute top-0 z-10 max-w-48 border bg-popover px-2 py-1 text-xs shadow-md"
            style={
              x(active) > width / 2
                ? { right: width - x(active) + 14 }
                : { left: x(active) + 14 }
            }
          >
            <span className="block font-semibold">
              {chart.format(chosen.value)}
            </span>
            <span className="text-muted-foreground">{chosen.label}</span>
          </p>
        )}
      </div>
      <Button
        variant="ghost"
        size="xs"
        aria-expanded={showTable}
        aria-controls={tableId}
        className="mt-1 font-normal text-muted-foreground"
        onClick={() => setShowTable(!showTable)}
      >
        {showTable ? "Hide the numbers" : "Show the numbers"}
      </Button>
      {showTable && (
        <div id={tableId} className="max-h-60 overflow-y-auto">
          <table className="w-full text-xs">
            <tbody>
              {points.map(({ key, label, value }) => (
                <tr key={key} className="border-b">
                  <th scope="row" className="py-1 text-left font-normal">
                    {label}
                  </th>
                  <td className="py-1 text-right tabular-nums">
                    {chart.format(value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** Batang dengan ujung membulat, rata di garis nolnya. */
function columnPath(center: number, base: number, tip: number, width: number) {
  const height = Math.abs(base - tip)
  const radius = Math.min(4, width / 2, height)
  const [left, right] = [center - width / 2, center + width / 2]
  const turn = tip < base ? radius : -radius
  return `M${left},${base}V${tip + turn}Q${left},${tip} ${left + radius},${tip}H${right - radius}Q${right},${tip} ${right},${tip + turn}V${base}Z`
}
