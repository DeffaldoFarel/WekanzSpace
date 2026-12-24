import { ArrowUpDownIcon, ListFilterIcon, PlusIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { updateDatabase } from "@/lib/databases"
import {
  OPERATORS,
  activeFilters,
  changeView,
  needsValue,
  newFilter,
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
    aria-label="Kolom"
    className="w-32 shrink-0"
    value={value}
    onChange={(event) =>
      onChange(columns.find((c) => c.id === event.target.value)!)
    }
  >
    {columns.map((column) => (
      <NativeSelectOption key={column.id} value={column.id}>
        {column.name || "Tanpa nama"}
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
      <PopoverTrigger
        render={<Button variant={active ? "secondary" : "ghost"} size="sm" />}
      >
        <ListFilterIcon /> Filter{active > 0 && ` (${active})`}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[26rem] max-w-[95vw]">
        {view.filters.length === 0 && (
          <p className="text-muted-foreground">
            Tampilkan hanya baris yang memenuhi syarat.
          </p>
        )}
        {view.filters.map((filter) => {
          const column = columns.find((c) => c.id === filter.column)
          if (!column) return null
          return (
            <div
              key={filter.id}
              role="group"
              aria-label={`Filter ${column.name}`}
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
                aria-label="Syarat"
                className="shrink-0"
                value={filter.operator}
                onChange={(event) =>
                  patch(filter.id, { operator: event.target.value as Operator })
                }
              >
                {OPERATORS[column.type].map(([operator, label]) => (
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
                label={`Hapus filter ${column.name}`}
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
          <PlusIcon /> Tambah filter
        </Button>
      </PopoverContent>
    </Popover>
  )
}

function FilterValue({
  column,
  filter,
  onChange,
}: {
  column: Column
  filter: Filter
  onChange: (value: Filter["value"]) => void
}) {
  if (column.type === "select" || column.type === "checkbox") {
    const choices =
      column.type === "select"
        ? (column.options ?? []).map((o) => [o.id, o.name])
        : [
            ["true", "tercentang"],
            ["false", "tidak tercentang"],
          ]
    return (
      <NativeSelect
        size="sm"
        aria-label="Nilai"
        className="min-w-0 flex-1"
        value={filter.value === null ? "" : String(filter.value)}
        onChange={(event) => {
          const value = event.target.value
          onChange(column.type === "checkbox" ? value === "true" : value)
        }}
      >
        {column.type === "select" && (
          <NativeSelectOption value="">Pilih…</NativeSelectOption>
        )}
        {choices.map(([value, label]) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    )
  }
  const type = { number: "number", date: "date" }[column.type as string]
  return (
    <Input
      // Tipe input berganti mengikuti kolom, jadi mulai dari kotak baru.
      key={column.id}
      type={type ?? "text"}
      step="any"
      aria-label="Nilai"
      className="h-7 min-w-0 flex-1 dark:scheme-dark"
      defaultValue={filter.value === null ? "" : String(filter.value)}
      onChange={(event) => {
        const { value } = event.target
        onChange(
          value === "" ? null : column.type === "number" ? Number(value) : value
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
      <PopoverTrigger
        render={
          <Button
            variant={view.sorts.length ? "secondary" : "ghost"}
            size="sm"
          />
        }
      >
        <ArrowUpDownIcon /> Urutkan
        {view.sorts.length > 0 && ` (${view.sorts.length})`}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[95vw]">
        {view.sorts.length === 0 && (
          <p className="text-muted-foreground">
            Tanpa urutan, baris tampil sesuai urutan dibuat, atau sesuai susunan
            kartu di kanban.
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
                aria-label="Arah"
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
                <NativeSelectOption value="asc">Naik</NativeSelectOption>
                <NativeSelectOption value="desc">Turun</NativeSelectOption>
              </NativeSelect>
              <RemoveButton
                label={`Hapus urutan ${column.name}`}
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
            <PlusIcon /> Tambah urutan
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}
