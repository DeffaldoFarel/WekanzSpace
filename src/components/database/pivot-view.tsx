import { useMemo } from "react"
import { SettingsIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { chartCalculations, chartColumns } from "@/lib/chart"
import { updateDatabase } from "@/lib/databases"
import { INTERVALS, type Bucket } from "@/lib/groups"
import { pivotData, pivotOf, pivotSettings, type Axis } from "@/lib/pivot"
import {
  changeView,
  valueType,
  type Column,
  type PivotSettings,
  type Row,
  type View,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { cardAction, optionColors } from "./cell-class"
import { Choice } from "./chart-panel"
import { useTableLock } from "./table-lock"

export function PivotView({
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
  const pivot = useMemo(() => pivotOf(view, columns), [view, columns])
  const data = useMemo(
    () => pivotData(rows, pivot, view.sorts),
    [rows, pivot, view.sorts]
  )
  const { across, down, format, title } = pivot
  const lock = useTableLock()
  const total = "bg-muted/50 font-medium"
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
                  aria-label="Edit pivot table"
                  title="Edit pivot table"
                />
              }
            >
              <SettingsIcon />
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 gap-2.5 p-2.5">
              <PivotPanel
                databaseId={databaseId}
                view={view}
                columns={columns}
              />
            </PopoverContent>
          </Popover>
        )}
      </div>
      {data.rows.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          Nothing to summarize yet.
        </p>
      ) : (
        <div className="max-h-[70vh] w-fit max-w-full overflow-auto border">
          <table
            aria-label={title}
            // Garis di antara sel ikut diam bersama judul yang menempel.
            className="border-separate border-spacing-0 text-sm [&_td]:border-t [&_td]:border-l [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:text-right [&_td]:whitespace-nowrap [&_td]:tabular-nums [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:font-medium"
          >
            <thead className="sticky top-0 z-20 bg-background">
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-background text-left text-muted-foreground"
                >
                  {down.column.name || "Untitled"}
                </th>
                {data.columns.map((bucket) => (
                  <th
                    key={bucket.key}
                    scope="col"
                    className="border-l text-right"
                  >
                    <Label bucket={bucket} axis={across!} />
                  </th>
                ))}
                <th scope="col" className="border-l bg-muted text-right">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((bucket) => (
                <tr key={bucket.key} className="hover:bg-muted/40">
                  <th
                    scope="row"
                    className="sticky left-0 border-t bg-background text-left"
                  >
                    <Label bucket={bucket} axis={down} />
                  </th>
                  {bucket.cells.map((value, index) => (
                    <td key={data.columns[index].key}>
                      {value !== undefined && format(value)}
                    </td>
                  ))}
                  <td className={total}>{format(bucket.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 border-t bg-muted text-left"
                >
                  Total
                </th>
                {data.totals.map((value, index) => (
                  <td key={data.columns[index].key} className={total}>
                    {format(value)}
                  </td>
                ))}
                <td className={total}>{format(data.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {data.notes.length > 0 && (
        <p className="pt-2 text-xs text-muted-foreground">
          {data.notes.join(" ")}
        </p>
      )}
    </section>
  )
}

/** Nama kelompok; pilihan memakai warnanya sendiri. */
const Label = ({ bucket, axis }: { bucket: Bucket; axis: Axis }) => (
  <span
    data-tip={bucket.label}
    className={cn(
      "inline-block max-w-48 truncate align-middle",
      bucket.key === "" && "text-muted-foreground",
      bucket.color &&
        axis.column.type !== "relation" && [
          "px-1.5 py-0.5",
          optionColors[bucket.color],
        ]
    )}
  >
    {bucket.label}
  </span>
)

export function PivotPanel({
  databaseId,
  view,
  columns,
}: {
  databaseId: string
  view: View
  columns: Column[]
}) {
  const pivot = pivotOf(view, columns)
  const { down, across, measure, calculation } = pivot
  const available = chartColumns(columns)
  const update = (patch: Partial<PivotSettings>, column = view.column) =>
    updateDatabase(
      databaseId,
      changeView(view.id, (current) => ({
        column,
        pivot: { ...pivotSettings(current), ...patch },
      }))
    )
  const names = (list: Column[]) =>
    list.map((c): [string, string] => [c.id, c.name])
  const isDate = (axis?: Axis) => axis && valueType(axis.column) === "date"
  return (
    <>
      <Choice
        label="Rows"
        value={down.column.id}
        // Yang berjajar ke kanan dipertahankan, juga bila masih bawaannya.
        onChange={(id) =>
          update(
            {
              across: across?.column.id === id ? "" : (across?.column.id ?? ""),
            },
            id
          )
        }
        options={names(available)}
      />
      {isDate(down) && (
        <Choice
          label="Row dates by"
          value={down.interval}
          onChange={(id) => update({ interval: id as Axis["interval"] })}
          options={Object.entries(INTERVALS)}
        />
      )}
      <Choice
        label="Columns"
        value={across?.column.id ?? ""}
        onChange={(id) => update({ across: id }, down.column.id)}
        options={[
          ["", "None"],
          ...names(available.filter((c) => c.id !== down.column.id)),
        ]}
      />
      {isDate(across) && (
        <Choice
          label="Column dates by"
          value={across!.interval}
          onChange={(id) => update({ acrossInterval: id as Axis["interval"] })}
          options={Object.entries(INTERVALS)}
        />
      )}
      <Choice
        label="What to measure"
        value={measure?.id ?? ""}
        onChange={(id) => {
          const column = available.find((c) => c.id === id)
          update({
            measure: column?.id,
            calculation: column
              ? chartCalculations("bar", column)[0][0]
              : "count",
          })
        }}
        options={[
          ["", "Row count"],
          ...names(
            available.filter((c) => chartCalculations("bar", c).length > 0)
          ),
        ]}
      />
      {measure && (
        <Choice
          label="Calculation"
          value={calculation}
          onChange={(id) => update({ calculation: id })}
          options={chartCalculations("bar", measure)}
        />
      )}
    </>
  )
}
