import { useState } from "react"
import { PlusIcon, SearchIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Option, Select } from "@/components/select"
import { addDependencies, addNesting, updateDatabase } from "@/lib/databases"
import { dependencyColumn } from "@/lib/dependencies"
import {
  INTERVALS,
  groupColumns,
  groupings,
  nestColumns,
  orderGroups,
  orderOf,
  type Grouping,
} from "@/lib/groups"
import {
  OPTION_COLORS,
  addFilter,
  changeView,
  dataColumns,
  editFilters,
  formulaFilter,
  hideColumn,
  isChoice,
  isFilterGroup,
  LOAD_LIMITS,
  loadLimit,
  needsValue,
  newFilter,
  newId,
  operatorsFor,
  showPart,
  showsPart,
  valueType,
  type ColorRule,
  type Column,
  type GroupSide,
  type Filter,
  type FilterGroup,
  type FilterItem,
  type Sort,
  type View,
  type ViewPart,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { colorName, optionColors } from "./cell-class"
import { Toggle } from "./menu-parts"
import {
  FormulaDialog,
  FormulaField,
  type FormulaPlace,
} from "./formula-dialog"

type Props = { databaseId: string; view: View; columns: Column[] }

/** Pilihan di daftar kolom untuk syarat yang ditulis sendiri. */
const FORMULA = "formula"

const conditionPlace = (table: string): FormulaPlace => ({
  table,
  hint: "Rows match when the formula is true, such as [Price] * [Quantity] > 100 or [Due] < today() + 7.",
})

const ColumnSelect = ({
  columns,
  value,
  onFormula,
  onChange,
}: {
  columns: Column[]
  value: string
  /** Menambahkan pilihan untuk menulis rumus. */
  onFormula?: () => void
  onChange: (column: Column) => void
}) => (
  <Select
    size="sm"
    aria-label="Columns"
    title={columns.find((c) => c.id === value)?.name}
    className="w-32 shrink-0 sm:w-44"
    value={value}
    onChange={(value) => {
      if (value === FORMULA) onFormula?.()
      else onChange(columns.find((c) => c.id === value)!)
    }}
  >
    {columns.map((column) => (
      <Option key={column.id} value={column.id}>
        {column.name || "Untitled"}
      </Option>
    ))}
    {onFormula && <Option value={FORMULA}>Formula…</Option>}
  </Select>
)

const RemoveButton = (props: { label: string; onClick: () => void }) => (
  <Button
    variant="ghost"
    size="icon-xs"
    aria-label={props.label}
    onClick={props.onClick}
    className="ml-auto"
  >
    <XIcon />
  </Button>
)

export function FilterPanel({ databaseId, view, columns }: Props) {
  return (
    <>
      {view.filters.length === 0 && (
        <p className="text-muted-foreground">
          Show only rows that match the conditions.
        </p>
      )}
      <FilterList
        place={conditionPlace(databaseId)}
        columns={columns}
        filters={view.filters}
        match={view.match ?? "all"}
        onMatch={(match) =>
          updateDatabase(
            databaseId,
            changeView(view.id, () => ({ match }))
          )
        }
        onChange={(change) =>
          updateDatabase(
            databaseId,
            changeView(view.id, ({ filters }) => ({
              filters: change(filters),
            }))
          )
        }
      />
    </>
  )
}

/** Kelompok di dalam kelompok lebih dari ini hanya membingungkan. */
const MAX_DEPTH = 3

/** Syarat satu kelompok, beserta kelompok-kelompok di dalamnya. */
export function FilterList({
  label = "Show rows that match",
  place,
  columns,
  filters,
  match,
  group = null,
  depth = 1,
  onMatch,
  onChange,
}: {
  /** Untuk tingkat teratas: yang terjadi pada baris yang cocok. */
  label?: string
  /** Tempat rumus syaratnya berdiri. */
  place: FormulaPlace
  columns: Column[]
  filters: FilterItem[]
  match: FilterGroup["match"]
  /** ID kelompoknya; null untuk tingkat teratas. */
  group?: string | null
  depth?: number
  onMatch: (match: FilterGroup["match"]) => void
  /** Selalu mengubah seluruh syarat tampilannya, bukan hanya kelompok ini. */
  onChange: (change: (filters: FilterItem[]) => FilterItem[]) => void
}) {
  const replace = (next: FilterItem) =>
    onChange((all) => editFilters(all, next.id, () => next))
  const remove = (id: string) =>
    onChange((all) => editFilters(all, id, () => null))
  const add = (item: FilterItem) =>
    onChange((all) => addFilter(all, group, item))
  return (
    <>
      {(filters.length > 1 || group !== null) && (
        <label className="flex items-center gap-2 text-muted-foreground">
          {group === null ? label : "Match"}
          <Select
            size="sm"
            aria-label={group === null ? "Filter matching" : "Group matching"}
            className="text-foreground"
            value={match}
            onChange={onMatch}
          >
            <Option value="all">all conditions</Option>
            <Option value="any">any condition</Option>
          </Select>
          {group !== null && (
            <RemoveButton
              label="Remove filter group"
              onClick={() => remove(group)}
            />
          )}
        </label>
      )}
      {filters.map((item) => {
        if (isFilterGroup(item)) {
          return (
            <div
              key={item.id}
              role="group"
              aria-label="Filter group"
              className="flex flex-col gap-2.5 border bg-muted/30 p-2"
            >
              <FilterList
                place={place}
                columns={columns}
                filters={item.filters}
                match={item.match}
                group={item.id}
                depth={depth + 1}
                onMatch={(match) =>
                  onChange((all) =>
                    editFilters(all, item.id, (current) => ({
                      ...current,
                      match,
                    }))
                  )
                }
                onChange={onChange}
              />
            </div>
          )
        }
        const column = columns.find((c) => c.id === item.column)
        if (!column && item.formula === undefined) return null
        const name = column?.name ?? "Formula"
        return (
          <div
            key={item.id}
            role="group"
            aria-label={`${name} filter`}
            className="flex items-center gap-1.5"
          >
            <Condition
              place={place}
              columns={columns}
              column={column}
              filter={item}
              onChange={replace}
            />
            <RemoveButton
              label={`Remove ${name} filter`}
              onClick={() => remove(item.id)}
            />
          </div>
        )
      })}
      <div className="flex gap-1.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => add(newFilter(columns[0]))}
        >
          <PlusIcon /> Add filter
        </Button>
        {depth < MAX_DEPTH && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              add({
                id: newId(),
                // Kelompok baru berguna karena aturannya berbeda dari luarnya.
                match: match === "all" ? "any" : "all",
                filters: [newFilter(columns[0])],
              })
            }
          >
            <PlusIcon /> Add group
          </Button>
        )}
      </div>
    </>
  )
}

/** Satu syarat: kolom, perbandingan, dan nilainya, atau sebuah rumus. */
function Condition({
  place,
  columns,
  column,
  filter,
  onChange,
}: {
  place: FormulaPlace
  columns: Column[]
  /** Kosong untuk rumus. */
  column?: Column
  filter: Filter
  onChange: (filter: Filter) => void
}) {
  const [writing, setWriting] = useState(false)
  const save = (formula: string) =>
    onChange({ ...formulaFilter(formula), id: filter.id })
  return (
    <>
      <ColumnSelect
        columns={columns}
        value={column?.id ?? FORMULA}
        onFormula={() => setWriting(true)}
        onChange={(next) => onChange({ ...newFilter(next), id: filter.id })}
      />
      <FormulaDialog
        open={writing}
        place={place}
        expected="condition"
        onClose={() => setWriting(false)}
        onSave={save}
      />
      {column ? (
        <ColumnCondition column={column} filter={filter} onChange={onChange} />
      ) : (
        <FormulaField
          label="Formula condition"
          place={place}
          expected="condition"
          source={filter.formula ?? ""}
          onChange={save}
        />
      )}
    </>
  )
}

function ColumnCondition({
  column,
  filter,
  onChange,
}: {
  column: Column
  filter: Filter
  onChange: (filter: Filter) => void
}) {
  return (
    <>
      <Select
        size="sm"
        aria-label="Condition"
        className="shrink-0"
        value={filter.operator}
        onChange={(next) => onChange({ ...filter, operator: next })}
      >
        {operatorsFor(column).map(([operator, label]) => (
          <Option key={operator} value={operator}>
            {label}
          </Option>
        ))}
      </Select>
      {needsValue(filter.operator) && (
        <FilterValue
          column={column}
          filter={filter}
          onChange={(value) => onChange({ ...filter, value })}
        />
      )}
    </>
  )
}

/** Aturan yang mewarnai baris atau satu selnya. */
export function ColorPanel({ databaseId, view, columns }: Props) {
  const { colors = [] } = view
  const data = dataColumns(columns)
  const update = (change: (rules: ColorRule[]) => ColorRule[]) =>
    updateDatabase(
      databaseId,
      changeView(view.id, ({ colors = [] }) => ({ colors: change(colors) }))
    )
  const patch = (id: string, change: Partial<ColorRule>) =>
    update((rules) => rules.map((r) => (r.id === id ? { ...r, ...change } : r)))
  return (
    <>
      <p className="text-muted-foreground">
        {colors.length === 0
          ? "Color rows or cells that match a condition."
          : "When several match, the first one wins."}
      </p>
      {colors.map((rule, index) => {
        const column = data.find((c) => c.id === rule.when.column)
        if (!column && rule.when.formula === undefined) return null
        return (
          <section
            key={rule.id}
            aria-label={`Color rule ${index + 1}`}
            className="flex flex-col gap-1.5 border p-2"
          >
            <div className="flex items-center gap-1.5">
              <Condition
                place={conditionPlace(databaseId)}
                columns={data}
                column={column}
                filter={rule.when}
                onChange={(when) => patch(rule.id, { when })}
              />
              <RemoveButton
                label={`Remove color rule ${index + 1}`}
                onClick={() =>
                  update((rules) => rules.filter((r) => r.id !== rule.id))
                }
              />
            </div>
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <span
                aria-hidden
                className={cn("size-5 shrink-0", optionColors[rule.color])}
              />
              <Select
                size="sm"
                aria-label="Color"
                className="w-26 text-foreground"
                value={rule.color}
                onChange={(next) => patch(rule.id, { color: next })}
              >
                {OPTION_COLORS.map((color) => (
                  <Option key={color} value={color}>
                    {colorName(color)}
                  </Option>
                ))}
              </Select>
              on
              <Select
                size="sm"
                aria-label="Apply to"
                className="w-36 text-foreground"
                value={rule.column ?? ""}
                onChange={(next) =>
                  patch(rule.id, { column: next || undefined })
                }
              >
                <Option value="">the whole row</Option>
                {data.map((c) => (
                  <Option key={c.id} value={c.id}>
                    {c.name || "Untitled"}
                  </Option>
                ))}
              </Select>
            </div>
          </section>
        )
      })}
      <Button
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => {
          const first = data.find((c) => c.type === "select") ?? data[0]
          const when = newFilter(first)
          const rule: ColorRule = {
            id: when.id,
            when,
            color: OPTION_COLORS[(colors.length % 7) + 1],
          }
          update((rules) =>
            rules.some((r) => r.id === rule.id) ? rules : [...rules, rule]
          )
        }}
      >
        <PlusIcon /> Add color
      </Button>
    </>
  )
}

export function FilterValue({
  column,
  filter,
  onChange,
}: {
  column: Column
  filter: Filter
  onChange: (value: Filter["value"]) => void
}) {
  const type = valueType(column)
  if (isChoice(type) || type === "checkbox") {
    const choices =
      type !== "checkbox"
        ? (column.options ?? []).map((o) => [o.id, o.name])
        : [
            ["true", "checked"],
            ["false", "unchecked"],
          ]
    return (
      <Select
        size="sm"
        aria-label="Value"
        className="min-w-0 flex-1"
        value={filter.value === null ? "" : String(filter.value)}
        onChange={(value) => {
          onChange(type === "checkbox" ? value === "true" : value)
        }}
      >
        {type !== "checkbox" && <Option value="">Select…</Option>}
        {choices.map(([value, label]) => (
          <Option key={value} value={value}>
            {label}
          </Option>
        ))}
      </Select>
    )
  }
  return (
    <Input
      // Tipe input berganti mengikuti kolom, jadi mulai dari kotak baru.
      key={column.id}
      type={type === "number" || type === "date" ? type : "text"}
      step="any"
      aria-label="Value"
      placeholder={
        type === "number" && column.format?.style === "duration"
          ? "minutes"
          : undefined
      }
      className="h-7 min-w-0 flex-1 dark:scheme-dark"
      defaultValue={filter.value === null ? "" : String(filter.value)}
      onChange={(event) => {
        const { value } = event.target
        onChange(
          value === "" ? null : type === "number" ? Number(value) : value
        )
      }}
    />
  )
}

export function SortPanel({ databaseId, view, columns }: Props) {
  const update = (change: (sorts: Sort[]) => Sort[]) =>
    updateDatabase(
      databaseId,
      changeView(view.id, ({ sorts }) => ({ sorts: change(sorts) }))
    )
  const unused = columns.filter(
    (c) => !view.sorts.some((s) => s.column === c.id)
  )
  return (
    <>
      {view.sorts.length === 0 && (
        <p className="text-muted-foreground">
          Without a sort, you can drag rows to reorder them.
        </p>
      )}
      {view.sorts.map((sort) => {
        const column = columns.find((c) => c.id === sort.column)
        if (!column) return null
        return (
          <div key={sort.column} className="flex items-center gap-1.5">
            <ColumnSelect
              columns={columns.filter(
                (c) => c === column || unused.includes(c)
              )}
              value={column.id}
              onChange={(next) =>
                update((sorts) =>
                  sorts.map((s) =>
                    s.column === column.id ? { ...s, column: next.id } : s
                  )
                )
              }
            />
            <Select
              size="sm"
              aria-label="Direction"
              value={sort.direction}
              onChange={(direction) => {
                update((sorts) =>
                  sorts.map((s) =>
                    s.column === column.id ? { ...s, direction } : s
                  )
                )
              }}
            >
              <Option value="asc">Ascending</Option>
              <Option value="desc">Descending</Option>
            </Select>
            <RemoveButton
              label={`Remove ${column.name} sort`}
              onClick={() =>
                update((sorts) => sorts.filter((s) => s.column !== column.id))
              }
            />
          </div>
        )
      })}
      {unused.length > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => {
            const column = unused[0].id
            update((sorts) =>
              sorts.some((s) => s.column === column)
                ? sorts
                : [...sorts, { column, direction: "asc" }]
            )
          }}
        >
          <PlusIcon /> Add sort
        </Button>
      )}
    </>
  )
}

const ROW_HEIGHTS: [lines: number, label: string][] = [
  [1, "Short"],
  [2, "Medium"],
  [4, "Tall"],
  [0, "Fit content"],
]

/** Tulisan nama kolom paling banyak; 0 berarti semuanya. */
const HEADER_HEIGHTS: [lines: number, label: string][] = [
  [1, "One line"],
  [2, "Two lines"],
  [0, "Whole name"],
]

const Heading = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mt-1 font-medium">{children}</h3>
)

/** Wujud tampilannya: ukuran, garis, dan tombol yang ditampilkan. */
export function DisplayPanel({
  databaseId,
  view,
  columns,
  embedded,
}: Props & {
  /** Tabelnya ada di tengah tulisan, jadi judulnya bisa disembunyikan. */
  embedded: boolean
}) {
  const update = (patch: Partial<View>) =>
    updateDatabase(
      databaseId,
      changeView(view.id, () => patch)
    )
  const part = (id: ViewPart, label: string) => (
    <Toggle
      label={label}
      checked={showsPart(view, id)}
      onChange={(show) =>
        updateDatabase(databaseId, showPart(view.id, id, show))
      }
    />
  )
  const { type } = view
  const isTable = type === "table"
  const shown = columns.filter((c) => !view.hidden?.includes(c.id))
  return (
    <>
      {isTable && (
        <>
          <LayoutChoice
            label="Row height"
            value={String(view.lines ?? 1)}
            options={ROW_HEIGHTS.map(([n, label]) => [String(n), label])}
            onChange={(value) => update({ lines: Number(value) })}
          />
          <LayoutChoice
            label="Load limit"
            value={String(loadLimit(view))}
            options={LOAD_LIMITS.map((n) => [String(n), `${n} rows`])}
            onChange={(value) => update({ limit: Number(value) })}
          />
          <LayoutChoice
            label="Freeze up to"
            value={shown.find((c) => c.id === view.frozen)?.id ?? ""}
            options={[
              ["", "Nothing"],
              ...shown.map((c): [string, string] => [
                c.id,
                c.name || "Untitled",
              ]),
            ]}
            onChange={(value) => update({ frozen: value || undefined })}
          />
          {part("rowLines", "Lines between rows")}
          {part("columnLines", "Lines between columns")}
          <Toggle
            label="Keep the open button visible"
            checked={view.openButton ?? false}
            onChange={(on) => update({ openButton: on || undefined })}
          />
        </>
      )}
      {(isTable || type === "list" || type === "gallery") &&
        part("newRow", "“New row” below the rows")}
      {isTable && (
        <>
          <Heading>Column names</Heading>
          <LayoutChoice
            label="Name height"
            value={String(view.nameLines ?? 1)}
            options={HEADER_HEIGHTS.map(([n, label]) => [String(n), label])}
            onChange={(value) => update({ nameLines: Number(value) })}
          />
          {part("newColumn", "Button to add a column")}
        </>
      )}
      <Heading>Toolbar</Heading>
      {embedded && part("title", "Table title")}
      {type !== "form" && part("search", "Search")}
      {type !== "form" && part("chips", "Active sorts and filters")}
      {type !== "form" && part("new", "“New” button")}
    </>
  )
}

const SIDES: [string, string][] = [
  ["", "Inline"],
  ["top", "Top"],
  ["left", "Left"],
]

/** Kelompok dan induk baris di tampilan tabel. */
export function GroupPanel({ databaseId, view, columns }: Props) {
  const [group, subgroup] = groupings(view, columns)
  const parents = nestColumns(columns, databaseId)
  const nested = parents.find((c) => c.id === view.nest)
  const update = (patch: Partial<View>) =>
    updateDatabase(
      databaseId,
      changeView(view.id, () => patch)
    )
  const orderChoice = (label: string, by: Grouping) => {
    const order = orderOf(view, by)
    return (
      <LayoutChoice
        label={label}
        value={typeof order === "string" ? order : "custom"}
        options={[
          ["asc", "Ascending"],
          ["desc", "Descending"],
          ["custom", "Custom (drag)"],
        ]}
        onChange={(value) =>
          updateDatabase(
            databaseId,
            orderGroups(
              view.id,
              by,
              value === "custom" ? [] : (value as "asc" | "desc")
            )
          )
        }
      />
    )
  }
  return (
    <>
      <LayoutChoice
        label="Group by"
        value={group?.column.id ?? ""}
        options={[
          ["", "No grouping"],
          ...groupColumns(columns).map((c): [string, string] => [
            c.id,
            c.name || "Untitled",
          ]),
        ]}
        onChange={(column) =>
          update({
            column,
            subgroup: undefined,
            groupOrder: undefined,
            collapsed: [],
          })
        }
      />
      {group && (
        <LayoutChoice
          label="Group position"
          value={group.side ?? ""}
          options={SIDES}
          onChange={(side) =>
            update({ side: (side || undefined) as GroupSide, collapsed: [] })
          }
        />
      )}
      {group && valueType(group.column) === "date" && (
        <LayoutChoice
          label="Dates by"
          value={group.interval}
          options={Object.entries(INTERVALS)}
          onChange={(value) =>
            update({
              interval: value as View["interval"],
              groupOrder: undefined,
              collapsed: [],
            })
          }
        />
      )}
      {group && orderChoice("Group order", group)}
      {group && (
        <LayoutChoice
          label="Then by"
          value={subgroup?.column.id ?? ""}
          options={[
            ["", "Nothing"],
            ...groupColumns(columns)
              .filter((c) => c !== group.column || valueType(c) === "date")
              .map((c): [string, string] => [c.id, c.name || "Untitled"]),
          ]}
          onChange={(column) =>
            update({
              subgroup: column
                ? { column, side: view.subgroup?.side }
                : undefined,
              collapsed: [],
            })
          }
        />
      )}
      {subgroup && (
        <LayoutChoice
          label="Subgroup position"
          value={subgroup.side ?? ""}
          options={SIDES}
          onChange={(side) =>
            update({
              subgroup: {
                ...view.subgroup!,
                side: (side || undefined) as GroupSide,
              },
              collapsed: [],
            })
          }
        />
      )}
      {subgroup && valueType(subgroup.column) === "date" && (
        <LayoutChoice
          label="Then dates by"
          value={subgroup.interval}
          options={Object.entries(INTERVALS)}
          onChange={(value) =>
            update({
              subgroup: {
                ...view.subgroup!,
                interval: value as View["interval"],
                order: undefined,
              },
              collapsed: [],
            })
          }
        />
      )}
      {subgroup && orderChoice("Subgroup order", subgroup)}
      <LayoutChoice
        label="Sub-items"
        value={nested?.id ?? ""}
        options={[["", "Off"], ...relationChoices(parents)]}
        onChange={(value) => {
          if (value === "new") addNesting(databaseId, view.id)
          else update({ nest: value || undefined })
        }}
      />
    </>
  )
}

/** Relasi yang sudah ada, atau pasangan baru untuk keperluan ini. */
const relationChoices = (columns: Column[]): [string, string][] => [
  ...columns.map((c): [string, string] => [c.id, `By ${c.name || "Untitled"}`]),
  ["new", columns.length > 0 ? "New relation" : "On"],
]

/** Baris mana yang menunggu baris lain di linimasa. */
export function DependencyPanel({ databaseId, view, columns }: Props) {
  const { dependency } = view
  const chosen = dependencyColumn(view, columns)
  const update = (next: View["dependency"]) =>
    updateDatabase(
      databaseId,
      changeView(view.id, () => ({ dependency: next }))
    )
  return (
    <>
      <LayoutChoice
        label="Dependencies"
        value={chosen?.id ?? ""}
        options={[
          ["", "Off"],
          ...relationChoices(nestColumns(columns, databaseId)),
        ]}
        onChange={(value) => {
          if (value === "new") addDependencies(databaseId, view.id)
          else update(value ? { ...dependency, column: value } : undefined)
        }}
      />
      {chosen && (
        <>
          <LayoutChoice
            label="When rows overlap"
            value={dependency!.shift ? "shift" : ""}
            options={[
              ["", "Only mark them"],
              ["shift", "Move the later rows"],
            ]}
            onChange={(value) =>
              update({ column: chosen.id, shift: value !== "" || undefined })
            }
          />
          <p className="text-muted-foreground">
            Drag the dot at the end of a bar to the row that has to wait for it.
            Click a line to remove it.
          </p>
        </>
      )}
    </>
  )
}

export const LayoutChoice = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: [value: string, label: string][]
  onChange: (value: string) => void
}) => (
  <label className="flex items-center justify-between gap-2 text-muted-foreground">
    {label}
    <Select
      size="sm"
      aria-label={label}
      className="w-40 text-foreground"
      value={value}
      onChange={onChange}
    >
      {options.map(([id, name]) => (
        <Option key={id} value={id}>
          {name}
        </Option>
      ))}
    </Select>
  </label>
)

/** Memilih kolom yang tampil. Yang disembunyikan hanya di tampilan ini. */
export function ColumnsPanel({ databaseId, view, columns }: Props) {
  const { hidden = [] } = view
  const others = columns.filter((c) => c.type !== "title")
  return (
    <>
      <p className="px-1 pb-1 text-muted-foreground">
        Columns shown in “{view.name}”
      </p>
      <div className="max-h-72 overflow-y-auto">
        {others.map((column) => {
          const shown = !hidden.includes(column.id)
          return (
            <label
              key={column.id}
              className="flex h-7 items-center gap-2 px-1 hover:bg-muted pointer-coarse:h-10"
            >
              <Checkbox
                checked={shown}
                onCheckedChange={(show) =>
                  updateDatabase(
                    databaseId,
                    hideColumn(view.id, column.id, !show)
                  )
                }
              />
              <span className="truncate">{column.name || "Untitled"}</span>
            </label>
          )
        })}
      </div>
      {hidden.length > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="mt-1 w-fit"
          onClick={() =>
            updateDatabase(
              databaseId,
              changeView(view.id, () => ({ hidden: [] }))
            )
          }
        >
          Show all
        </Button>
      )}
    </>
  )
}

/** Mencari di semua sel. Tidak ikut tersimpan di tampilannya. */
export function SearchControl({
  query,
  onChange,
}: {
  query: string
  onChange: (query: string) => void
}) {
  const [open, setOpen] = useState(false)
  const close = () => {
    onChange("")
    setOpen(false)
  }
  if (!open && !query) {
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Search this table"
        title="Search this table"
        onClick={() => setOpen(true)}
      >
        <SearchIcon />
      </Button>
    )
  }
  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute top-1.5 left-2 size-4 text-muted-foreground" />
      <Input
        autoFocus
        aria-label="Search this table"
        placeholder="Search…"
        maxLength={200}
        className="h-7 w-44 px-7"
        value={query}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => {
          if (!query.trim()) close()
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return
          event.preventDefault()
          close()
        }}
      />
      {query && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Clear search"
          className="absolute top-0.5 right-0.5"
          onClick={close}
        >
          <XIcon />
        </Button>
      )}
    </div>
  )
}
