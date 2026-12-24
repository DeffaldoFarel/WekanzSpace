import { useState } from "react"
import {
  ArrowUpDownIcon,
  EyeIcon,
  EyeOffIcon,
  ListFilterIcon,
  PlusIcon,
  Rows3Icon,
  SearchIcon,
  XIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { updateDatabase } from "@/lib/databases"
import {
  activeFilters,
  changeView,
  hideColumn,
  isChoice,
  needsValue,
  newFilter,
  operatorsFor,
  valueType,
  type Column,
  type Filter,
  type Operator,
  type Sort,
  type View,
} from "@/lib/table"

type Props = { databaseId: string; view: View; columns: Column[] }

const ColumnSelect = ({
  columns,
  value,
  onChange,
}: {
  columns: Column[]
  value: string
  onChange: (column: Column) => void
}) => (
  <NativeSelect
    size="sm"
    aria-label="Columns"
    className="w-32 shrink-0"
    value={value}
    onChange={(event) =>
      onChange(columns.find((c) => c.id === event.target.value)!)
    }
  >
    {columns.map((column) => (
      <NativeSelectOption key={column.id} value={column.id}>
        {column.name || "Untitled"}
      </NativeSelectOption>
    ))}
  </NativeSelect>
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

/** Tombol toolbar: ikon saja, dengan jumlahnya bila sedang dipakai. */
const ToolbarTrigger = ({
  label,
  count,
  children,
}: {
  label: string
  count: number
  children: React.ReactNode
}) => (
  <PopoverTrigger
    render={
      <Button
        variant={count > 0 ? "secondary" : "ghost"}
        size={count > 0 ? "sm" : "icon-sm"}
        aria-label={count > 0 ? `${label} (${count})` : label}
        title={label}
        className={count > 0 ? "px-2" : undefined}
      />
    }
  >
    {children}
    {count > 0 && count}
  </PopoverTrigger>
)

export function FilterControl({ databaseId, view, columns }: Props) {
  const active = activeFilters(view, columns).length
  const update = (change: (filters: Filter[]) => Filter[]) =>
    updateDatabase(
      databaseId,
      changeView(view.id, ({ filters }) => ({ filters: change(filters) }))
    )
  const patch = (id: string, change: Partial<Filter>) =>
    update((filters) =>
      filters.map((f) => (f.id === id ? { ...f, ...change } : f))
    )

  return (
    <Popover>
      <ToolbarTrigger label="Filter" count={active}>
        <ListFilterIcon />
      </ToolbarTrigger>
      <PopoverContent align="end" className="w-[26rem] max-w-[95vw]">
        {view.filters.length === 0 && (
          <p className="text-muted-foreground">
            Show only rows that match the conditions.
          </p>
        )}
        {view.filters.length > 1 && (
          <label className="flex items-center gap-2 text-muted-foreground">
            Show rows that match
            <NativeSelect
              size="sm"
              aria-label="Filter matching"
              className="text-foreground"
              value={view.match ?? "all"}
              onChange={(event) => {
                const match = event.target.value as View["match"]
                updateDatabase(
                  databaseId,
                  changeView(view.id, () => ({ match }))
                )
              }}
            >
              <NativeSelectOption value="all">
                all conditions
              </NativeSelectOption>
              <NativeSelectOption value="any">any condition</NativeSelectOption>
            </NativeSelect>
          </label>
        )}
        {view.filters.map((filter) => {
          const column = columns.find((c) => c.id === filter.column)
          if (!column) return null
          return (
            <div
              key={filter.id}
              role="group"
              aria-label={`${column.name} filter`}
              className="flex items-center gap-1.5"
            >
              <ColumnSelect
                columns={columns}
                value={column.id}
                onChange={(next) =>
                  patch(filter.id, { ...newFilter(next), id: filter.id })
                }
              />
              <NativeSelect
                size="sm"
                aria-label="Condition"
                className="shrink-0"
                value={filter.operator}
                onChange={(event) =>
                  patch(filter.id, { operator: event.target.value as Operator })
                }
              >
                {operatorsFor(column).map(([operator, label]) => (
                  <NativeSelectOption key={operator} value={operator}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {needsValue(filter.operator) && (
                <FilterValue
                  column={column}
                  filter={filter}
                  onChange={(value) => patch(filter.id, { value })}
                />
              )}
              <RemoveButton
                label={`Remove ${column.name} filter`}
                onClick={() =>
                  update((filters) => filters.filter((f) => f.id !== filter.id))
                }
              />
            </div>
          )
        })}
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => {
            const filter = newFilter(columns[0])
            update((filters) =>
              filters.some((f) => f.id === filter.id)
                ? filters
                : [...filters, filter]
            )
          }}
        >
          <PlusIcon /> Add filter
        </Button>
      </PopoverContent>
    </Popover>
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
      <NativeSelect
        size="sm"
        aria-label="Value"
        className="min-w-0 flex-1"
        value={filter.value === null ? "" : String(filter.value)}
        onChange={(event) => {
          const value = event.target.value
          onChange(type === "checkbox" ? value === "true" : value)
        }}
      >
        {type !== "checkbox" && (
          <NativeSelectOption value="">Select…</NativeSelectOption>
        )}
        {choices.map(([value, label]) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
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

export function SortControl({ databaseId, view, columns }: Props) {
  const update = (change: (sorts: Sort[]) => Sort[]) =>
    updateDatabase(
      databaseId,
      changeView(view.id, ({ sorts }) => ({ sorts: change(sorts) }))
    )
  const unused = columns.filter(
    (c) => !view.sorts.some((s) => s.column === c.id)
  )
  return (
    <Popover>
      <ToolbarTrigger label="Sort" count={view.sorts.length}>
        <ArrowUpDownIcon />
      </ToolbarTrigger>
      <PopoverContent align="end" className="w-80 max-w-[95vw]">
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
              <NativeSelect
                size="sm"
                aria-label="Direction"
                value={sort.direction}
                onChange={(event) => {
                  const direction = event.target.value as Sort["direction"]
                  update((sorts) =>
                    sorts.map((s) =>
                      s.column === column.id ? { ...s, direction } : s
                    )
                  )
                }}
              >
                <NativeSelectOption value="asc">Ascending</NativeSelectOption>
                <NativeSelectOption value="desc">Descending</NativeSelectOption>
              </NativeSelect>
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
      </PopoverContent>
    </Popover>
  )
}

const ROW_HEIGHTS: [lines: number, label: string][] = [
  [1, "Short"],
  [2, "Medium"],
  [4, "Tall"],
  [0, "Fit content"],
]

/** Susunan baris di tampilan tabel. */
export function LayoutControl({ databaseId, view }: Props) {
  const update = (patch: Partial<View>) =>
    updateDatabase(
      databaseId,
      changeView(view.id, () => patch)
    )
  return (
    <Popover>
      <ToolbarTrigger label="Table layout" count={0}>
        <Rows3Icon />
      </ToolbarTrigger>
      <PopoverContent align="end" className="w-72 gap-2 p-2.5">
        <LayoutChoice
          label="Row height"
          value={String(view.lines ?? 1)}
          options={ROW_HEIGHTS.map(([lines, label]) => [String(lines), label])}
          onChange={(value) => update({ lines: Number(value) })}
        />
      </PopoverContent>
    </Popover>
  )
}

const LayoutChoice = ({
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
    <NativeSelect
      size="sm"
      aria-label={label}
      className="w-40 text-foreground"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map(([id, name]) => (
        <NativeSelectOption key={id} value={id}>
          {name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  </label>
)

/** Memilih kolom yang tampil. Yang disembunyikan hanya di tampilan ini. */
export function ColumnsControl({ databaseId, view, columns }: Props) {
  const { hidden = [] } = view
  const others = columns.filter((c) => c.type !== "title")
  return (
    <Popover>
      <ToolbarTrigger
        label={hidden.length > 0 ? "Hidden columns" : "Visible columns"}
        count={hidden.length}
      >
        {hidden.length > 0 ? <EyeOffIcon /> : <EyeIcon />}
      </ToolbarTrigger>
      <PopoverContent align="end" className="w-60 gap-1 p-2">
        <p className="px-1 pb-1 text-muted-foreground">
          Columns shown in “{view.name}”
        </p>
        <div className="max-h-72 overflow-y-auto">
          {others.map((column) => {
            const shown = !hidden.includes(column.id)
            return (
              <label
                key={column.id}
                className="flex h-7 items-center gap-2 px-1 hover:bg-muted"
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
      </PopoverContent>
    </Popover>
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
