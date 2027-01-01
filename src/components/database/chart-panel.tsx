import { useMemo, useState } from "react"
import {
  ChartAreaIcon,
  ChartColumnIcon,
  ChartLineIcon,
  ChartPieIcon,
  ChartScatterIcon,
  HashIcon,
  type LucideIcon,
} from "lucide-react"
import { Option, Select } from "@/components/select"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  CHART_DEFAULTS,
  axisColumns,
  chartCalculations,
  chartColumns,
  chartOf,
  hasSeries,
  isAdditive,
  isTimeline,
  orderOf,
} from "@/lib/chart"
import { updateDatabase, useTable } from "@/lib/databases"
import { bucketsOf, INTERVALS, PERIODS, type Bucket } from "@/lib/groups"
import {
  OPTION_COLORS,
  changeView,
  getValue,
  valueType,
  type Calculation,
  type ChartSettings,
  type Column,
  type Interval,
  type View,
} from "@/lib/table"
import { colorName } from "./cell-class"
import { MenuSeparator, Toggle } from "./menu-parts"

const kinds: Record<
  ChartSettings["kind"],
  { label: string; icon: LucideIcon }
> = {
  bar: { label: "Bar", icon: ChartColumnIcon },
  line: { label: "Line", icon: ChartLineIcon },
  area: { label: "Area", icon: ChartAreaIcon },
  pie: { label: "Pie", icon: ChartPieIcon },
  scatter: { label: "Scatter", icon: ChartScatterIcon },
  number: { label: "Number", icon: HashIcon },
}
const INTERVAL_OPTIONS = Object.entries(INTERVALS)
const names = (list: Column[]) =>
  list.map((c): [string, string] => [c.id, c.name])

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
  const { kind, interval, group, split, second, compare, axes } = chart
  const available = chartColumns(columns)
  // Yang disimpan adalah pilihannya sendiri, bukan yang sedang berlaku. Dengan
  // begitu rata-rata kembali setelah melewati lingkaran yang tidak memakainya.
  const update = (patch: Partial<ChartSettings>, column?: string) =>
    updateDatabase(
      databaseId,
      changeView(view.id, (current) => ({
        column: column ?? current.column,
        chart: { ...CHART_DEFAULTS, ...current.chart, ...patch },
      }))
    )
  const measurable = available.filter(
    (c) => chartCalculations(kind, c).length > 0
  )
  const first = (
    id: string
  ): { measure?: string; calculation: Calculation } => {
    const column = available.find((c) => c.id === id)
    return {
      measure: column?.id,
      calculation: column ? chartCalculations(kind, column)[0][0] : "count",
    }
  }
  const dates = available.filter((c) => valueType(c) === "date")
  const timeline = isTimeline(chart)
  const series = hasSeries(kind)
  const grouped = kind !== "number" && kind !== "scatter"
  const canRun =
    series &&
    timeline &&
    isAdditive(chart.calculation) &&
    (!second || isAdditive(second.calculation))
  const canOrder = grouped && (!timeline || (kind === "bar" && !chart.running))
  const canStack = split && kind !== "line" && isAdditive(chart.calculation)
  const groupColors =
    kind === "bar" && !split && !second && valueType(group) !== "date"
  const oneColor = !split && kind !== "pie"

  return (
    <>
      <div role="group" aria-label="Chart type" className="grid grid-cols-3">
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
      {kind === "scatter" ? (
        <>
          <Choice
            label="Vertical axis"
            value={axes?.y.id ?? ""}
            onChange={(id) => update(first(id))}
            options={names(axisColumns(columns, false))}
          />
          <Choice
            label="Horizontal axis"
            value={axes?.x.id ?? ""}
            onChange={(id) => update({ x: id })}
            options={names(
              axisColumns(columns, true).filter((c) => c !== axes?.y)
            )}
          />
        </>
      ) : (
        <>
          <Choice
            label="What to measure"
            value={chart.measure?.id ?? ""}
            onChange={(id) => update(first(id))}
            options={[["", "Row count"], ...names(measurable)]}
          />
          {chart.measure && (
            <Choice
              label="Calculation"
              value={chart.calculation}
              onChange={(calculation) => update({ calculation })}
              options={chartCalculations(kind, chart.measure)}
            />
          )}
        </>
      )}
      {grouped && (
        <Choice
          label="Group by"
          value={group.id}
          // Kelompok kolom lain tidak ada hubungannya dengan yang disembunyikan.
          onChange={(id) => update({ hidden: undefined }, id)}
          options={names(available)}
        />
      )}
      {grouped && valueType(group) === "date" && (
        <Choice
          label="By"
          value={interval}
          onChange={(id) =>
            update({ interval: id as Interval, hidden: undefined })
          }
          options={INTERVAL_OPTIONS}
        />
      )}
      {(series || kind === "scatter") && (
        <Choice
          label={kind === "scatter" ? "Color by" : "Split by"}
          value={split?.column.id ?? ""}
          onChange={(id) => update({ split: id || undefined })}
          options={[
            ["", "Nothing"],
            ...names(
              available.filter((c) => kind === "scatter" || c.id !== group.id)
            ),
          ]}
        />
      )}
      {split && valueType(split.column) === "date" && (
        <Choice
          label="Split dates by"
          value={split.interval}
          onChange={(id) => update({ splitInterval: id as Interval })}
          options={INTERVAL_OPTIONS}
        />
      )}
      {series && !split && (
        <Choice
          label="Also measure"
          value={second ? (second.measure?.id ?? COUNT) : ""}
          onChange={(id) =>
            update({ second: id ? first(id === COUNT ? "" : id) : undefined })
          }
          options={[
            ["", "Nothing"],
            [COUNT, "Row count"],
            ...names(measurable),
          ]}
        />
      )}
      {second?.measure && (
        <Choice
          label="Its calculation"
          value={second.calculation}
          onChange={(calculation) =>
            update({ second: { measure: second.measure!.id, calculation } })
          }
          options={chartCalculations(kind, second.measure)}
        />
      )}
      {kind === "number" && dates.length > 0 && (
        <Choice
          label="Compare with"
          value={compare?.interval ?? ""}
          onChange={(id) =>
            update({
              compare: id
                ? {
                    column: compare?.column.id ?? dates[0].id,
                    whole: compare?.whole,
                    interval: id as (typeof PERIODS)[number][0],
                  }
                : undefined,
            })
          }
          options={[
            ["", "Nothing"],
            ...PERIODS.map(([id, name]): [string, string] => [
              id,
              `Previous ${name}`,
            ]),
          ]}
        />
      )}
      {compare && dates.length > 1 && (
        <Choice
          label="Date column"
          value={compare.column.id}
          onChange={(column) =>
            update({ compare: { ...view.chart!.compare!, column } })
          }
          options={names(dates)}
        />
      )}
      {compare && compare.interval !== "day" && (
        <Choice
          label="Count"
          value={compare.whole ? "whole" : "same"}
          onChange={(id) =>
            update({
              compare: {
                ...view.chart!.compare!,
                whole: id === "whole" || undefined,
              },
            })
          }
          options={[
            ["same", "Up to today"],
            ["whole", `The whole ${INTERVALS[compare.interval]}`],
          ]}
        />
      )}
      {canRun && (
        <Toggle
          label="Running total"
          checked={chart.running}
          onChange={(on) => update({ running: on || undefined })}
        />
      )}
      {canOrder && (
        <Choice
          label="Order"
          value={chart.order ?? ""}
          onChange={(id) =>
            update({ order: (id || undefined) as ChartSettings["order"] })
          }
          options={[
            ["", "Usual"],
            ["largest", "Largest first"],
            ["smallest", "Smallest first"],
            ["name", "Name, A to Z"],
          ]}
        />
      )}
      {grouped && !(valueType(group) === "date" && interval !== "weekday") && (
        <HiddenGroups
          key={group.id}
          databaseId={databaseId}
          column={group}
          interval={interval}
          hidden={chart.hidden}
          onChange={(hidden) =>
            update({ hidden: hidden.length > 0 ? hidden : undefined })
          }
        />
      )}
      <MenuSeparator />
      {kind !== "pie" && kind !== "scatter" && (
        <TargetInput
          key={chart.target}
          value={chart.target}
          onChange={(target) => update({ target })}
        />
      )}
      {oneColor && (
        <Choice
          label="Color"
          value={
            chart.color === "group" && !groupColors
              ? "blue"
              : (chart.color ?? "blue")
          }
          onChange={(id) => update({ color: id as ChartSettings["color"] })}
          options={[
            ...(groupColors
              ? [["group", "One per group"] as [string, string]]
              : []),
            ...OPTION_COLORS.map((color): [string, string] => [
              color,
              colorName(color),
            ]),
          ]}
        />
      )}
      {kind === "bar" && (
        <Choice
          label="Direction"
          value={chart.upright ? "up" : "across"}
          onChange={(id) =>
            update({ direction: id as ChartSettings["direction"] })
          }
          options={[
            ["across", "Horizontal"],
            ["up", "Vertical"],
          ]}
        />
      )}
      {canStack && (
        <Choice
          label="Arrangement"
          value={chart.beside ? "beside" : "stacked"}
          onChange={(id) => update({ beside: id === "beside" || undefined })}
          options={[
            ["stacked", "Stacked"],
            ["beside", kind === "bar" ? "Side by side" : "Overlapping"],
          ]}
        />
      )}
      <Choice
        label="Size"
        value={chart.size ?? ""}
        onChange={(id) =>
          update({ size: (id || undefined) as ChartSettings["size"] })
        }
        options={[
          ["small", "Small"],
          ["", "Medium"],
          ["large", "Large"],
        ]}
      />
      {chart.upright &&
        ((!split && !second) || (canStack && !chart.beside)) && (
          <Toggle
            label="Show values"
            checked={chart.labels === true}
            onChange={(on) => update({ labels: on || undefined })}
          />
        )}
    </>
  )
}
/** Jumlah baris sebagai ukuran kedua; kolomnya tidak ada. */
const COUNT = "count"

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

/** Angkanya disimpan saat selesai ditulis; dikosongkan berarti tanpa target. */
function TargetInput({
  value,
  onChange,
}: {
  value?: number
  onChange: (value?: number) => void
}) {
  const [text, setText] = useState(value?.toString() ?? "")
  const save = () => {
    const next = text.trim() === "" ? undefined : Number(text)
    if (next !== value && !Number.isNaN(next)) onChange(next)
  }
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      Target
      <Input
        type="number"
        step="any"
        aria-label="Target"
        placeholder="None"
        className="h-7 w-36 px-2 text-foreground"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === "Enter" && save()}
      />
    </label>
  )
}

const LISTED = 100

/** Kelompok yang ikut digambar, dari semua baris tabelnya. */
function HiddenGroups({
  databaseId,
  column,
  interval,
  hidden,
  onChange,
}: {
  databaseId: string
  column: Column
  interval: Interval
  hidden: string[]
  onChange: (hidden: string[]) => void
}) {
  const { pages, readRow } = useTable(databaseId)
  const [open, setOpen] = useState(false)
  const groups = useMemo(() => {
    if (!open || !readRow) return []
    const rows = pages.map(readRow)
    const found = new Map<string, Bucket>()
    for (const row of rows) {
      const value = getValue(row, column)
      if (value === null && valueType(column) === "date") continue
      for (const bucket of bucketsOf(column, value, interval)) {
        found.set(bucket.key, bucket)
      }
    }
    const place = orderOf(column, valueType(column), rows, "bar")
    return [...found.values()].sort((a, b) =>
      a.key === "" || b.key === ""
        ? Number(a.key === "") - Number(b.key === "")
        : place
          ? place(a.key) - place(b.key)
          : a.label.localeCompare(b.label, "en", { numeric: true })
    )
  }, [open, pages, readRow, column, interval])
  return (
    <>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        Groups
        <Button
          variant="outline"
          size="sm"
          aria-label="Groups"
          aria-expanded={open}
          className="w-36 justify-start px-2 font-normal text-foreground"
          onClick={() => setOpen(!open)}
        >
          {hidden.length > 0 ? `${hidden.length} hidden` : "All shown"}
        </Button>
      </div>
      {open && (
        <ul aria-label="Groups to show" className="max-h-48 overflow-y-auto">
          {groups.slice(0, LISTED).map(({ key, label }) => (
            <li key={key}>
              <label className="flex min-h-7 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-10">
                <Checkbox
                  aria-label={label}
                  checked={!hidden.includes(key)}
                  onCheckedChange={(on) =>
                    onChange(
                      on ? hidden.filter((h) => h !== key) : [...hidden, key]
                    )
                  }
                />
                <span className="truncate">{label}</span>
              </label>
            </li>
          ))}
          {groups.length > LISTED && (
            <li className="text-xs text-muted-foreground">
              Use a filter to leave out others.
            </li>
          )}
        </ul>
      )}
    </>
  )
}
