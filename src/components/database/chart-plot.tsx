import { useEffect, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  axisText,
  dateTicks,
  niceTicks,
  spansOf,
  type Chart,
  type ChartData,
  type ScatterData,
} from "@/lib/chart"
import { nameOf } from "@/lib/page-tree"
import { valueType, type Row } from "@/lib/table"
import { useWidth } from "@/lib/use-width"
import { cn, plural } from "@/lib/utils"
import {
  Reading,
  Swatch,
  fillOf,
  useReading,
  type ShowRows,
} from "./chart-parts"

const HEIGHTS = { small: 140, medium: 220, large: 380 }
const BOTTOM = 24
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
})

/** Selagi lebarnya berubah, isinya mengikuti tanpa tertinggal. */
function useSteady(width: number) {
  const [steady, setSteady] = useState(width)
  useEffect(() => {
    const timer = setTimeout(() => setSteady(width), 100)
    return () => clearTimeout(timer)
  }, [width])
  return steady === width
}

/** Garis bantu dan angka di sumbu tegak. */
const Grid = ({
  ticks,
  text,
  left,
  right,
  y,
}: {
  ticks: number[]
  text: (tick: number) => string
  left: number
  right: number
  y: (value: number) => number
}) =>
  ticks.map((tick) => (
    <g key={tick}>
      <line
        x1={left}
        x2={right}
        y1={y(tick)}
        y2={y(tick)}
        className={tick === 0 ? "stroke-muted-foreground/50" : "stroke-border"}
      />
      <text
        x={left - 6}
        y={y(tick)}
        dy="0.35em"
        textAnchor="end"
        className="fill-muted-foreground tabular-nums"
      >
        {text(tick)}
      </text>
    </g>
  ))

/** Angka sumbu yang besar disingkat. */
const tickWriter = (ticks: number[], format: (value: number) => string) =>
  ticks.some((tick) => Math.abs(tick) >= 10_000)
    ? (tick: number) => compact.format(tick)
    : format

// ── Garis, luas, dan batang tegak ────────────────────────────────────────────

export function Plot({
  chart,
  data,
  onShow,
}: {
  chart: Chart
  data: ChartData
  onShow: ShowRows
}) {
  const { points, series, stacked, colors } = data
  const { kind, target } = chart
  const [widthRef, width] = useWidth()
  const glide = useSteady(width) && "glide"
  const tableId = useId()
  const [showTable, setShowTable] = useState(false)
  const bars = kind === "bar"
  // Angka di gambar hanya untuk satu batang atau garis per titik.
  const labels = chart.labels === true && (series.length === 1 || stacked)
  const top = labels ? 22 : 12
  const height = HEIGHTS[chart.size ?? "medium"]

  const spans = spansOf(data)
  const ticks = niceTicks([
    ...spans.flat().flatMap((span) => span ?? []),
    target ?? null,
  ])
  const low = ticks[0]
  const high = ticks.at(-1)!
  const tickText = tickWriter(ticks, chart.format)
  const left = Math.max(...ticks.map((t) => tickText(t).length)) * 7 + 10
  const inner = Math.max(width - left - 8, 1)
  const band = inner / points.length
  const x = (index: number) => left + band * (index + 0.5)
  const y = (value: number) =>
    top + ((high - value) / (high - low)) * (height - top - BOTTOM)

  // Batang yang berdampingan berbagi tempat satu titik.
  const beside = stacked ? 1 : series.length
  const room = Math.max(
    1,
    Math.min(24 * beside, beside > 1 ? band * 0.8 : band - 2)
  )
  const thickness = room / beside
  const barX = (index: number, s: number) =>
    x(index) + (stacked ? 0 : (s - (beside - 1) / 2) * thickness)

  // Tulisan dijarangkan sampai tidak saling menimpa.
  const everyOf = (texts: string[], limit: number) => {
    const widest = Math.max(...texts.map((text) => text.length))
    return Math.max(1, Math.ceil(Math.min(widest * 6.5 + 12, limit) / band))
  }
  const every = everyOf(
    points.map((p) => p.short),
    96
  )
  const labelTexts = points.map(({ value }) =>
    value === null ? "" : tickText(value)
  )
  const everyLabel = everyOf(labelTexts, 200)

  const { ref, active, held, props } = useReading(
    points.length,
    (at) =>
      Math.max(0, Math.min(points.length - 1, Math.floor((at - left) / band))),
    onShow
  )
  const chosen = active === null ? undefined : points[active]

  return (
    <>
      <div
        ref={(element) => {
          ref.current = element
          return widthRef(element)
        }}
        aria-label={`${chart.title} chart, ${plural(points.length, "point")}. Use the left and right arrow keys to read it, and Enter to see the rows.`}
        aria-describedby={chosen ? `${tableId}-active` : undefined}
        className="relative cursor-pointer touch-pan-y outline-none focus-visible:ring-1 focus-visible:ring-ring"
        style={{ height }}
        {...props}
      >
        {width > 0 && (
          <svg
            width={width}
            height={height}
            aria-hidden
            className="absolute inset-0 text-xs"
          >
            <Grid
              ticks={ticks}
              text={tickText}
              left={left}
              right={width - 8}
              y={y}
            />
            {points.map(({ key, short }, index) =>
              // Dihitung dari kanan, supaya yang terbaru selalu tertulis.
              (points.length - 1 - index) % every === 0 ? (
                <text
                  key={key}
                  x={Math.min(
                    x(index),
                    width - Math.min(short.length, 15) * 3 - 4
                  )}
                  y={height - 7}
                  textAnchor="middle"
                  className="fill-muted-foreground"
                >
                  {short.length > 15 ? `${short.slice(0, 14)}…` : short}
                </text>
              ) : null
            )}
            {active !== null && !bars && (
              <line
                x1={x(active)}
                x2={x(active)}
                y1={top}
                y2={height - BOTTOM}
                data-no-image
                className="stroke-muted-foreground/50"
              />
            )}
            {bars
              ? series.map((item, s) =>
                  spans[s].map((span, index) => {
                    if (!span || span[0] === span[1]) return null
                    const last = !series.some((_, other) => {
                      const next = other > s && stacked && spans[other][index]
                      return (
                        next &&
                        next[0] !== next[1] &&
                        next[1] > next[0] === span[1] > span[0]
                      )
                    })
                    return (
                      <path
                        key={`${item.key}:${points[index].key}`}
                        data-series={series.length > 1 ? s : undefined}
                        d={columnPath(
                          barX(index, s),
                          y(span[0]),
                          y(span[1]),
                          thickness,
                          last
                        )}
                        style={{ fill: fillOf(colors?.[index] ?? item.color) }}
                        className={cn(glide)}
                        opacity={active === null || active === index ? 1 : 0.45}
                      />
                    )
                  })
                )
              : series.map((item, s) => (
                  <Line
                    key={item.key}
                    spans={spans[s]}
                    color={item.color}
                    area={kind === "area"}
                    solid={stacked}
                    x={x}
                    y={y}
                    dots={(index) =>
                      index === active || (band >= 24 && !stacked)
                    }
                    last={!stacked}
                    className={glide}
                  />
                ))}
            {target !== undefined && (
              <line
                x1={left}
                x2={width - 8}
                y1={y(target)}
                y2={y(target)}
                strokeDasharray="4 3"
                className="stroke-foreground"
              />
            )}
            {labels &&
              points.map(({ key, value }, index) => {
                if (
                  value === null ||
                  (points.length - 1 - index) % everyLabel !== 0
                ) {
                  return null
                }
                const tip = Math.max(
                  0,
                  ...spans.map((list) => list[index]?.[1] ?? 0)
                )
                return (
                  <text
                    key={key}
                    x={x(index)}
                    y={y(bars || value > 0 ? tip : value) - 7}
                    textAnchor="middle"
                    className="fill-foreground stroke-background [stroke-width:4px] tabular-nums [paint-order:stroke]"
                  >
                    {labelTexts[index]}
                  </text>
                )
              })}
          </svg>
        )}
        {chosen && active !== null && (
          <Reading
            id={`${tableId}-active`}
            x={x(active)}
            width={width}
            held={held}
            action={`Show ${plural(chosen.rows.length, "row")}`}
            onAction={() => onShow(active)}
          >
            {(series.length === 1 || stacked) && (
              <span className="font-semibold">
                {chart.format(chosen.value)}
              </span>
            )}
            <span className="text-muted-foreground">{chosen.label}</span>
            {series.length > 1 &&
              series.map(({ key, label, color, values, rows, format }) =>
                // Yang tidak punya baris hanya memenuhi daftarnya.
                chart.split &&
                rows[active].length === 0 &&
                !chart.running ? null : (
                  <span key={key} className="flex items-center gap-1.5">
                    <Swatch color={color} />
                    <span className="mr-2 truncate">{label}</span>
                    <span className="ml-auto tabular-nums">
                      {format(values[active])}
                    </span>
                  </span>
                )
              )}
          </Reading>
        )}
      </div>
      <Button
        variant="ghost"
        size="xs"
        data-no-image
        aria-expanded={showTable}
        aria-controls={tableId}
        className="mt-1 font-normal text-muted-foreground"
        onClick={() => setShowTable(!showTable)}
      >
        {showTable ? "Hide the numbers" : "Show the numbers"}
      </Button>
      {showTable && (
        <div id={tableId} data-no-image className="max-h-60 overflow-auto">
          <table className="w-full text-xs [&_td]:py-1 [&_td]:pl-3 [&_td]:text-right [&_td]:tabular-nums [&_th]:py-1 [&_th]:font-normal">
            {series.length > 1 && (
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th />
                  {series.map(({ key, label }) => (
                    <th key={key} scope="col" className="pl-3 text-right">
                      {label}
                    </th>
                  ))}
                  {stacked && (
                    <th scope="col" className="pl-3 text-right">
                      Total
                    </th>
                  )}
                </tr>
              </thead>
            )}
            <tbody>
              {points.map(({ key, label, value }, index) => (
                <tr key={key} className="border-b">
                  <th scope="row" className="text-left">
                    {label}
                  </th>
                  {series.map((item) => (
                    <td key={item.key}>{item.format(item.values[index])}</td>
                  ))}
                  {stacked && <td>{chart.format(value)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** Satu garis, dengan luas di bawahnya bila `area`. */
function Line({
  spans,
  color,
  area,
  solid,
  x,
  y,
  dots,
  last,
  className,
}: {
  spans: ([number, number] | null)[]
  color: string
  area: boolean
  /** Luasnya bertumpuk, jadi tidak perlu tembus pandang. */
  solid: boolean
  x: (index: number) => number
  y: (value: number) => number
  dots: (index: number) => boolean
  /** Titik terakhir selalu digambar. */
  last: boolean
  className: string | false
}) {
  // Garis terputus di tempat yang tidak punya nilai.
  const runs: number[][] = []
  spans.forEach((span, index) => {
    if (!span) return
    if (index > 0 && spans[index - 1]) runs.at(-1)!.push(index)
    else runs.push([index])
  })
  const trace = (indexes: number[], end: 0 | 1) =>
    indexes.map((index) => `${x(index)},${y(spans[index]![end])}`).join("L")
  const alone = new Set(runs.flatMap((run) => (run.length === 1 ? run : [])))
  const fill = fillOf(color)
  return (
    <>
      {area && (
        <path
          d={runs
            .map((run) => `M${trace(run, 1)}L${trace([...run].reverse(), 0)}Z`)
            .join("")}
          style={{ fill }}
          fillOpacity={solid ? 0.55 : 0.18}
          className={cn(className)}
        />
      )}
      <path
        d={runs.map((run) => `M${trace(run, 1)}`).join("")}
        fill="none"
        style={{ stroke: fill }}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        className={cn(className)}
      />
      {spans.map((span, index) =>
        span &&
        (dots(index) ||
          (last && index === spans.length - 1) ||
          alone.has(index)) ? (
          <circle
            key={index}
            cx={x(index)}
            cy={y(span[1])}
            r="4"
            strokeWidth="2"
            style={{ fill }}
            className={cn("stroke-background", className)}
          />
        ) : null
      )}
    </>
  )
}

/** Batang yang rata di pangkalnya; ujungnya membulat bila yang terluar. */
function columnPath(
  center: number,
  base: number,
  tip: number,
  width: number,
  outer: boolean
) {
  const height = Math.abs(base - tip)
  const [left, right] = [center - width / 2, center + width / 2]
  if (!outer) {
    // Celah tipis di antara dua warna.
    const gap = height > 2 ? (tip < base ? 1 : -1) : 0
    return `M${left},${base}V${tip + gap}H${right}V${base}Z`
  }
  const radius = Math.min(4, width / 2, height)
  const turn = tip < base ? radius : -radius
  return `M${left},${base}V${tip + turn}Q${left},${tip} ${left + radius},${tip}H${right - radius}Q${right},${tip} ${right},${tip + turn}V${base}Z`
}

// ── Sebar ────────────────────────────────────────────────────────────────────

/** Jarak terjauh dari titik yang masih dianggap menunjuknya. */
const REACH = 32

export function Scatter({
  chart,
  data,
  onOpen,
}: {
  chart: Chart
  data: ScatterData
  onOpen: (row: Row) => void
}) {
  const { title } = chart
  const axes = chart.axes!
  const [widthRef, width] = useWidth()
  const id = useId()
  const height = HEIGHTS[chart.size ?? "medium"]
  // Dibaca dari kiri ke kanan dengan papan ketik.
  const dots = [...data.dots].sort((a, b) => a.x - b.x)
  const ticks = niceTicks(dots.map((dot) => dot.y))
  const places = dots.map((dot) => dot.x)
  const many = width < 420 ? 3 : 6
  const dated = valueType(axes.x) === "date"
  const calendar = dated ? dateTicks(places, many) : undefined
  const marks = calendar?.ticks ?? niceTicks(places, many, false)
  const [from, to] = calendar?.span ?? [marks[0], marks.at(-1)!]
  const yText = tickWriter(ticks, (tick) => axisText(axes.y, tick))
  const xText = calendar
    ? calendar.text
    : tickWriter(marks, (tick) => axisText(axes.x, tick))
  const left = Math.max(...ticks.map((t) => yText(t).length)) * 7 + 10
  const right = width - 24
  const x = (value: number) =>
    left + 6 + ((value - from) / (to - from)) * Math.max(right - left - 6, 1)
  const y = (value: number) =>
    12 +
    ((ticks.at(-1)! - value) / (ticks.at(-1)! - ticks[0])) *
      (height - 12 - BOTTOM)
  const { ref, active, held, props } = useReading(
    dots.length,
    (atX, atY) => {
      let nearest: number | null = null
      let least = REACH
      dots.forEach((dot, index) => {
        const distance = Math.hypot(x(dot.x) - atX, y(dot.y) - atY)
        if (distance < least) [nearest, least] = [index, distance]
      })
      return nearest
    },
    (index) => onOpen(dots[index].row)
  )
  const chosen = active === null ? undefined : dots[active]
  return (
    <div
      ref={(element) => {
        ref.current = element
        return widthRef(element)
      }}
      aria-label={`${title} chart, ${plural(dots.length, "point")}. Use the left and right arrow keys to read it, and Enter to open the row.`}
      aria-describedby={chosen ? id : undefined}
      className={cn(
        "relative touch-pan-y outline-none focus-visible:ring-1 focus-visible:ring-ring",
        chosen && "cursor-pointer"
      )}
      style={{ height }}
      {...props}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          aria-hidden
          className="absolute inset-0 text-xs"
        >
          <Grid
            ticks={ticks}
            text={yText}
            left={left}
            right={width - 8}
            y={y}
          />
          {marks.map((mark) => (
            <text
              key={mark}
              x={x(mark)}
              y={height - 7}
              textAnchor="middle"
              className="fill-muted-foreground tabular-nums"
            >
              {xText(mark)}
            </text>
          ))}
          {dots.map((dot, index) => (
            <circle
              key={dot.row.page.id}
              cx={x(dot.x)}
              cy={y(dot.y)}
              r={index === active ? 6 : 4}
              style={{ fill: fillOf(dot.color) }}
              fillOpacity={index === active ? 1 : 0.7}
            />
          ))}
        </svg>
      )}
      {chosen && (
        <Reading
          id={id}
          x={x(chosen.x)}
          width={width}
          held={held}
          action="Open"
          onAction={() => onOpen(chosen.row)}
        >
          <span className="truncate font-semibold">
            {nameOf(chosen.row.page)}
          </span>
          {[axes.y, axes.x].map((column, index) => (
            <span key={column.id} className="text-muted-foreground">
              {column.name}:{" "}
              {axisText(column, index === 0 ? chosen.y : chosen.x)}
            </span>
          ))}
        </Reading>
      )}
    </div>
  )
}
