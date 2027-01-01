import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { spansOf, type Chart, type ChartData } from "@/lib/chart"
import { cn } from "@/lib/utils"

export const fillOf = (color: string) => `var(--chart-${color})`

/** Baris sebuah titik dibuka; `series` hanya untuk satu deretnya. */
export type ShowRows = (point: number, series?: number) => void

export const Swatch = ({ color }: { color: string }) => (
  <span
    aria-hidden
    className="size-2.5 shrink-0"
    style={{ background: fillOf(color) }}
  />
)

/** Nama tiap warna, dan targetnya. */
export function Legend({
  items,
  target,
}: {
  items: { key: string; label: string; color: string }[]
  target?: string
}) {
  if (items.length === 0 && !target) return null
  return (
    <ul
      aria-label="Legend"
      className="flex flex-wrap gap-x-4 gap-y-1 pb-2 text-xs text-muted-foreground"
    >
      {items.map(({ key, label, color }) => (
        <li key={key} className="flex min-w-0 items-center gap-1.5">
          <Swatch color={color} />
          <span className="truncate">{label}</span>
        </li>
      ))}
      {target && (
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="h-3 border-l border-dashed border-foreground"
          />
          <span>Target {target}</span>
        </li>
      )}
    </ul>
  )
}

// ── Membaca grafik dengan tetikus, jari, atau papan ketik ────────────────────

/**
 * Titik yang sedang dibaca. Jari tidak bisa melayang, jadi yang disentuh tetap
 * terbaca sampai bagian lain halaman disentuh, dan barisnya dibuka dari
 * tombol di keterangannya.
 */
export function useReading(
  count: number,
  locate: (x: number, y: number) => number | null,
  onOpen: ShowRows
) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!held) return
    const leave = ({ target }: Event) => {
      if (ref.current?.contains(target as Node)) return
      setHeld(false)
      setActive(null)
    }
    document.addEventListener("pointerdown", leave, true)
    return () => document.removeEventListener("pointerdown", leave, true)
  }, [held])

  const clear = () => {
    setHeld(false)
    setActive(null)
  }
  const read = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    setHeld(event.pointerType !== "mouse")
    setActive(locate(event.clientX - box.left, event.clientY - box.top))
  }
  return {
    ref,
    // Grafiknya bisa berubah selagi dibaca.
    active: active !== null && active < count ? active : null,
    held,
    props: {
      role: "img",
      tabIndex: 0,
      onPointerDown: read,
      onPointerMove: read,
      onPointerCancel: clear,
      onPointerLeave: (event: React.PointerEvent) => {
        if (event.pointerType === "mouse") clear()
      },
      onFocus: (event: React.FocusEvent) => {
        if (event.currentTarget.matches(":focus-visible")) setActive(count - 1)
      },
      onBlur: (event: React.FocusEvent) => {
        if (!held && !event.currentTarget.contains(event.relatedTarget)) clear()
      },
      onKeyDown: (event: React.KeyboardEvent) => {
        if (event.target !== event.currentTarget) return
        if (event.key === "Enter" && active !== null) {
          event.preventDefault()
          return onOpen(active)
        }
        const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
        if (!by) return
        event.preventDefault()
        setActive(Math.max(0, Math.min(count - 1, (active ?? count) + by)))
      },
      onClick: (event: React.MouseEvent) => {
        if (held || active === null) return
        const part = (event.target as Element).closest("[data-series]")
        onOpen(
          active,
          part ? Number(part.getAttribute("data-series")) : undefined
        )
      },
    },
  }
}

/** Keterangan titik yang sedang dibaca, di sisi yang punya tempat. */
export function Reading({
  id,
  x,
  width,
  held,
  action,
  onAction,
  children,
}: {
  id: string
  x: number
  width: number
  held: boolean
  action: string
  onAction: () => void
  children: React.ReactNode
}) {
  return (
    <div
      id={id}
      role="status"
      data-no-image
      className={cn(
        "absolute top-0 z-10 flex max-w-60 flex-col border bg-popover px-2 py-1 text-xs shadow-md",
        !held && "pointer-events-none"
      )}
      style={x > width / 2 ? { right: width - x + 14 } : { left: x + 14 }}
      // Menekan tombolnya bukan membaca titik lain.
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
    >
      {children}
      {held && (
        <Button
          variant="outline"
          size="sm"
          className="my-1 w-fit"
          onClick={(event) => {
            event.stopPropagation()
            onAction()
          }}
        >
          {action}
        </Button>
      )}
    </div>
  )
}

// ── Batang mendatar ──────────────────────────────────────────────────────────

const THICKNESS = { small: "h-3", medium: "h-5", large: "h-9" }
const THIN = { small: "h-2", medium: "h-3.5", large: "h-6" }

/** Semua angkanya tertulis di ujung batangnya, jadi tidak perlu sumbu. */
export function Bars({
  chart,
  data,
  onShow,
}: {
  chart: Chart
  data: ChartData
  onShow: ShowRows
}) {
  const { points, series, stacked, colors } = data
  const { target } = chart
  const spans = spansOf(data)
  const ends = spans.flat().flatMap((span) => span ?? [])
  const low = Math.min(0, target ?? 0, ...ends)
  const span = Math.max(0, target ?? 0, ...ends) - low || 1
  const at = (value: number) => ((value - low) / span) * 100
  const size = chart.size ?? "medium"
  // Yang bertumpuk berbagi satu jalur; selebihnya masing-masing.
  const tracks = stacked
    ? [series.map((_, index) => index)]
    : series.map((_, index) => [index])
  return (
    <ul aria-label="Bars" className="flex flex-col gap-1 py-1">
      {points.map(({ key, label, value }, index) => (
        <li key={key}>
          <button
            type="button"
            className="group/point flex w-full cursor-pointer items-center gap-2 py-0.5 text-left text-xs outline-none hover:bg-muted/40 focus-visible:ring-1 focus-visible:ring-ring pointer-coarse:min-h-9"
            onClick={(event) => {
              const part = (event.target as Element).closest("[data-series]")
              onShow(
                index,
                part ? Number(part.getAttribute("data-series")) : undefined
              )
            }}
          >
            <span
              data-tip={label}
              className="w-[30%] max-w-40 shrink-0 truncate text-right text-muted-foreground"
            >
              {label}
            </span>
            {/* Ruang di kanan untuk angka di ujung batang terpanjang. */}
            <span className="relative flex min-w-0 flex-1 flex-col gap-0.5 pr-20">
              {tracks.map((track) => {
                const shown = track.flatMap((s) => {
                  const part = spans[s][index]
                  return part && part[0] !== part[1] ? [{ s, part }] : []
                })
                const end = Math.max(0, ...shown.flatMap(({ part }) => part))
                const least = Math.min(0, ...shown.flatMap(({ part }) => part))
                const text = stacked ? value : series[track[0]].values[index]
                return (
                  <span
                    key={track[0]}
                    className={cn(
                      "relative w-full",
                      tracks.length > 1 ? THIN[size] : THICKNESS[size]
                    )}
                  >
                    {shown.map(({ s, part: [from, to] }) => (
                      <span
                        key={series[s].key}
                        data-series={series.length > 1 ? s : undefined}
                        data-tip={
                          series.length > 1
                            ? `${series[s].label}: ${series[s].format(series[s].values[index])}`
                            : undefined
                        }
                        className={cn(
                          "glide absolute inset-y-0 group-hover/point:opacity-80",
                          to === end && to > 0 && "rounded-r-[4px]",
                          to === least && to < 0 && "rounded-l-[4px]",
                          // Celah tipis di antara dua warna.
                          stacked &&
                            to !== end &&
                            to > 0 &&
                            "border-r border-background"
                        )}
                        style={{
                          left: `${at(Math.min(from, to))}%`,
                          width: `${(Math.abs(to - from) / span) * 100}%`,
                          background: fillOf(
                            colors?.[index] ?? series[s].color
                          ),
                        }}
                      />
                    ))}
                    <span
                      className="glide absolute inset-y-0 z-10 flex items-center pl-1.5 whitespace-nowrap tabular-nums"
                      style={{ left: `${at(end)}%` }}
                    >
                      {/* Garis target tidak mencoret angkanya. */}
                      <span
                        className={cn(target !== undefined && "bg-background")}
                      >
                        {series[track[0]].format(text)}
                      </span>
                    </span>
                  </span>
                )
              })}
              {target !== undefined && (
                <span className="pointer-events-none absolute -inset-y-1 right-20 left-0">
                  <span
                    className="absolute inset-y-0 border-l border-dashed border-foreground"
                    style={{ left: `${at(target)}%` }}
                  />
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

// ── Lingkaran ────────────────────────────────────────────────────────────────

const RADIUS = 40
const ROUND = 2 * Math.PI * RADIUS
const DIAMETER = { small: 120, medium: 160, large: 260 }
/** Ukuran huruf supaya `text` muat di lubang lingkarannya, dalam piksel. */
const fitCenter = (text: string, diameter: number) =>
  Math.min(diameter / 10, (diameter * 0.94) / text.length)
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
})

export function Pie({
  chart,
  data: { points, colors = [], total },
  onShow,
}: {
  chart: Chart
  data: ChartData
  onShow: ShowRows
}) {
  const [active, setActive] = useState<string | null>(null)
  // Bagian tiap potongan dari lingkarannya. Baris dengan beberapa pilihan ada
  // di beberapa potongan, jadi jumlahnya bisa melebihi `total`.
  const whole = points.reduce((sum, { value }) => sum + (value ?? 0), 0)
  const diameter = DIAMETER[chart.size ?? "medium"]
  // Celah antar potongan selebar dua piksel.
  const gap = points.length > 1 ? 200 / diameter : 0
  const sizes = points.map(({ value }) => ((value ?? 0) / whole) * ROUND)
  const slices = points.map((point, index) => ({
    point,
    color: colors[index],
    size: sizes[index],
    start: sizes.slice(0, index).reduce((sum, size) => sum + size, 0),
  }))
  const center = chart.format(total)
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 py-2">
      <div
        className="relative shrink-0"
        style={{ width: diameter, height: diameter }}
      >
        <svg viewBox="0 0 100 100" aria-hidden className="size-full">
          <g transform="rotate(-90 50 50)">
            {slices.map(({ point, color, size, start }, index) => (
              <circle
                key={point.key}
                className="glide cursor-pointer"
                cx="50"
                cy="50"
                r={RADIUS}
                fill="none"
                style={{ stroke: fillOf(color) }}
                strokeWidth="16"
                strokeDasharray={`${Math.max(size - gap, 0.4)} ${ROUND}`}
                strokeDashoffset={-start}
                opacity={active === null || active === point.key ? 1 : 0.35}
                onPointerEnter={() => setActive(point.key)}
                onPointerLeave={() => setActive(null)}
                onClick={() => onShow(index)}
              />
            ))}
          </g>
        </svg>
        <p className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-xs text-muted-foreground">
          <span
            className="leading-6 font-semibold text-foreground"
            style={{ fontSize: fitCenter(center, diameter) }}
          >
            {center}
          </span>
          Total
        </p>
      </div>
      <ul aria-label="Slices" className="flex min-w-44 flex-1 flex-col text-xs">
        {slices.map(({ point, color }, index) => (
          <li key={point.key}>
            <button
              type="button"
              className={cn(
                "flex w-full cursor-pointer items-center gap-2 px-1.5 py-1 text-left outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-coarse:min-h-9",
                active === point.key && "bg-muted"
              )}
              onPointerEnter={() => setActive(point.key)}
              onPointerLeave={() => setActive(null)}
              onClick={() => onShow(index)}
            >
              <Swatch color={color} />
              <span data-tip={point.label} className="mr-auto truncate">
                {point.label}
              </span>
              <span className="tabular-nums">{chart.format(point.value)}</span>
              <span className="w-12 text-right text-muted-foreground tabular-nums">
                {percent.format((point.value ?? 0) / whole)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── Satu angka ───────────────────────────────────────────────────────────────

const NUMBER_SIZE = {
  small: "text-2xl",
  medium: "text-4xl",
  large: "text-6xl",
}
const change = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 })

export function BigNumber({
  chart,
  data: { points, comparison },
  onShow,
}: {
  chart: Chart
  data: ChartData
  onShow: ShowRows
}) {
  const [{ value }] = points
  const { target, format } = chart
  const part = target ? (value ?? 0) / target : undefined
  return (
    <div className="flex flex-col gap-1 py-1">
      <button
        type="button"
        aria-label={`${format(value)}, show rows`}
        className={cn(
          "w-fit cursor-pointer text-left font-semibold outline-none focus-visible:ring-1 focus-visible:ring-ring",
          NUMBER_SIZE[chart.size ?? "medium"]
        )}
        onClick={() => onShow(0)}
      >
        {format(value)}
      </button>
      {comparison && (
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">
            {comparison.change === null
              ? "No comparison"
              : comparison.change === 0
                ? "No change"
                : `${comparison.change > 0 ? "▲" : "▼"} ${change.format(Math.abs(comparison.change))}%`}
          </span>{" "}
          from {format(comparison.previous)} in {comparison.previousLabel}
        </p>
      )}
      {part !== undefined && (
        <div className="flex max-w-72 flex-col gap-1">
          <span className="relative mt-1 h-2 w-full bg-muted">
            <span
              className="glide absolute inset-y-0 left-0"
              style={{
                width: `${Math.max(0, Math.min(1, part)) * 100}%`,
                background: fillOf(
                  chart.color && chart.color !== "group" ? chart.color : "blue"
                ),
              }}
            />
          </span>
          <p className="text-xs text-muted-foreground">
            {percent.format(part)} of {format(target!)}
          </p>
        </div>
      )}
    </div>
  )
}
