import { useMemo, useRef, useState } from "react"
import { ImageDownIcon, SettingsIcon } from "lucide-react"
import { toast } from "sonner"
import { PageIcon } from "@/components/page-icon"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { errorMessage } from "@/lib/baseforge"
import { chartData, chartOf, scatterData } from "@/lib/chart"
import { saveImage } from "@/lib/chart-image"
import { useToday } from "@/lib/clock"
import { nameOf } from "@/lib/page-tree"
import { useOpenRow } from "@/lib/row-panel"
import {
  formatValue,
  getValue,
  type Column,
  type Row,
  type View,
} from "@/lib/table"
import { plural } from "@/lib/utils"
import { cardAction } from "./cell-class"
import { ChartPanel } from "./chart-panel"
import { Bars, BigNumber, Legend, Pie, type ShowRows } from "./chart-parts"
import { Plot, Scatter } from "./chart-plot"
import { useTableLock } from "./table-lock"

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
  const day = useToday()
  const chart = useMemo(() => chartOf(view, columns), [view, columns])
  const data = useMemo(() => chartData(rows, chart, day), [rows, chart, day])
  const scatter = useMemo(
    () => (chart.kind === "scatter" ? scatterData(rows, chart) : undefined),
    [rows, chart]
  )
  const lock = useTableLock()
  const openRow = useOpenRow()
  const picture = useRef<HTMLDivElement>(null)
  const [listed, setListed] = useState<Listed | null>(null)
  const [listing, setListing] = useState(false)
  const { kind, title, target } = chart
  const { points, series } = data
  const notes = scatter ? scatter.notes : data.notes
  const empty =
    kind === "number"
      ? false
      : scatter
        ? scatter.dots.length === 0
        : points.length === 0

  const show: ShowRows = (index, part) => {
    const point = points[index]
    const found = part === undefined ? point.rows : series[part].rows[index]
    if (found.length === 0) return
    const one = part === undefined ? undefined : series[part]
    // Ukuran kedua menghitung baris yang sama, hanya kolomnya yang lain.
    const measure = one && !chart.split && part === 1 ? chart.second! : chart
    setListed({
      title: [point.label, chart.split && one?.label]
        .filter(Boolean)
        .join(" · "),
      rows: found,
      column: measure.measure,
    })
    setListing(true)
  }
  const download = async () => {
    if (!picture.current) return
    try {
      toast.success(`Saved as ${await saveImage(title, picture.current)}.`)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <section aria-label={title} className="relative py-3">
      <div className="absolute top-3 right-0 z-10 flex gap-1">
        {!empty && (
          <Button
            variant="ghost"
            size="icon-sm"
            className={quiet ? cardAction : "text-muted-foreground"}
            aria-label="Save as image"
            title="Save as image"
            onClick={() => void download()}
          >
            <ImageDownIcon />
          </Button>
        )}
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
            <PopoverContent
              align="end"
              className="max-h-(--available-height) w-76 gap-2 overflow-y-auto p-2.5"
            >
              <ChartPanel
                databaseId={databaseId}
                view={view}
                columns={columns}
              />
            </PopoverContent>
          </Popover>
        )}
      </div>
      <div ref={picture}>
        <h3 className="mb-1 min-h-7 py-1 pr-16 text-sm font-medium">{title}</h3>
        {empty ? (
          <p className="py-6 text-sm text-muted-foreground">
            {kind === "scatter" && !chart.axes
              ? "A scatter chart needs a number column, and another number or date column."
              : "Nothing to chart yet."}
          </p>
        ) : kind === "number" ? (
          <BigNumber chart={chart} data={data} onShow={show} />
        ) : kind === "pie" ? (
          <Pie chart={chart} data={data} onShow={show} />
        ) : scatter ? (
          <>
            <Legend items={scatter.legend} />
            <Scatter
              chart={chart}
              data={scatter}
              onOpen={(row) => void openRow(row.page.id)}
            />
          </>
        ) : (
          <>
            <Legend
              items={series.length > 1 || chart.split ? series : []}
              target={target === undefined ? undefined : chart.format(target)}
            />
            {chart.upright ? (
              <Plot chart={chart} data={data} onShow={show} />
            ) : (
              <Bars chart={chart} data={data} onShow={show} />
            )}
          </>
        )}
        {notes.length > 0 && (
          <p className="pt-2 text-xs text-muted-foreground">
            {notes.join(" ")}
          </p>
        )}
      </div>
      <Dialog open={listing} onOpenChange={setListing}>
        {listed && (
          <RowList
            {...listed}
            onOpen={(row) => {
              setListing(false)
              void openRow(row.page.id)
            }}
          />
        )}
      </Dialog>
    </section>
  )
}

type Listed = {
  title: string
  rows: Row[]
  /** Kolom yang dihitung, ditulis di samping nama barisnya. */
  column?: Column
}
const SHOWN = 200

/** Baris-baris di balik satu batang, titik, atau potongan. */
const RowList = ({
  title,
  rows,
  column,
  onOpen,
}: Listed & { onOpen: (row: Row) => void }) => (
  <DialogContent className="sm:max-w-md">
    <div className="pr-8">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{plural(rows.length, "row")}</DialogDescription>
    </div>
    {rows.length > 0 && (
      <ul
        aria-label="Rows"
        className="-mx-2 max-h-[60svh] min-w-0 overflow-y-auto"
      >
        {rows.slice(0, SHOWN).map((row) => (
          <li key={row.page.id}>
            <Button
              variant="ghost"
              className="w-full justify-start gap-2 px-2 font-normal"
              onClick={() => onOpen(row)}
            >
              <PageIcon page={row.page} />
              <span className="mr-auto min-w-0 truncate">
                {nameOf(row.page)}
              </span>
              {column && (
                <span className="max-w-[45%] shrink-0 truncate text-muted-foreground tabular-nums">
                  {formatValue(column, getValue(row, column)) || "–"}
                </span>
              )}
            </Button>
          </li>
        ))}
      </ul>
    )}
    {rows.length > SHOWN && (
      <p className="text-xs text-muted-foreground">
        Only the first {SHOWN}. Use a filter to see the others.
      </p>
    )}
  </DialogContent>
)
