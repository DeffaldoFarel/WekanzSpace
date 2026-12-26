import { useState } from "react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ListFilterIcon,
  PlusIcon,
  XIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { updateDatabase } from "@/lib/databases"
import {
  changeView,
  editFilters,
  formatValue,
  isChoice,
  isFilterGroup,
  needsValue,
  operatorsFor,
  selectedOptions,
  valueType,
  type Column,
  type FilterItem,
  type View,
} from "@/lib/table"
import { cn, plural } from "@/lib/utils"
import { FilterPanel, SortPanel } from "./view-controls"

const nameOfColumn = (column: Column) => column.name || "Untitled"

/** Satu syarat dalam beberapa kata, misalnya "Status is Done". */
function describe(item: FilterItem, columns: Column[]) {
  if (isFilterGroup(item))
    return `Group of ${plural(item.filters.length, "condition")}`
  if (item.formula !== undefined) return "Formula"
  const column = columns.find((c) => c.id === item.column)
  if (!column) return null
  const operator = operatorsFor(column).find(([id]) => id === item.operator)
  const words = [nameOfColumn(column), operator?.[1] ?? item.operator]
  const { value } = item
  if (needsValue(item.operator) && value !== null && value !== "") {
    const type = valueType(column)
    words.push(
      type === "checkbox"
        ? value === true
          ? "checked"
          : "unchecked"
        : isChoice(type)
          ? selectedOptions(column, value)
              .map((option) => option.name)
              .join(", ")
          : formatValue(column, value)
    )
  }
  return words.join(" ")
}

const chip = "flex h-6 max-w-64 items-center bg-muted text-xs"

/**
 * Urutan dan filter yang sedang berlaku, di bawah toolbar. Diklik untuk
 * mengubahnya.
 */
export function ViewChips({
  databaseId,
  view,
  columns,
  locked,
}: {
  databaseId: string
  view: View
  columns: Column[]
  locked: boolean
}) {
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState<"filter" | "sort">("filter")
  if (view.filters.length === 0 && view.sorts.length === 0) return null
  const show = (next: "filter" | "sort") => {
    setPanel(next)
    setOpen(true)
  }
  const props = { databaseId, view, columns }
  return (
    <div
      role="group"
      aria-label="Active sorts and filters"
      className="flex flex-wrap items-center gap-1.5 pt-1.5"
    >
      {view.sorts.map((sort) => {
        const column = columns.find((c) => c.id === sort.column)
        if (!column) return null
        const Arrow = sort.direction === "asc" ? ArrowUpIcon : ArrowDownIcon
        return (
          <button
            key={sort.column}
            type="button"
            disabled={locked}
            aria-label={`Edit sort: ${nameOfColumn(column)} ${sort.direction === "asc" ? "ascending" : "descending"}`}
            className={cn(chip, "gap-1 px-2 enabled:hover:bg-accent")}
            onClick={() => show("sort")}
          >
            <span className="truncate">{nameOfColumn(column)}</span>
            <Arrow className="size-3 shrink-0" />
          </button>
        )
      })}
      {view.filters.map((item) => {
        const text = describe(item, columns)
        if (text === null) return null
        return (
          <div key={item.id} className={chip}>
            <button
              type="button"
              disabled={locked}
              aria-label={`Edit filter: ${text}`}
              className="flex h-full min-w-0 items-center gap-1 pl-2 enabled:hover:bg-accent"
              onClick={() => show("filter")}
            >
              <ListFilterIcon className="size-3 shrink-0" />
              <span className="truncate pr-1">{text}</span>
            </button>
            {!locked && (
              <button
                type="button"
                aria-label={`Clear chip: ${text}`}
                className="flex h-full w-6 shrink-0 items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={() =>
                  updateDatabase(
                    databaseId,
                    changeView(view.id, ({ filters }) => ({
                      filters: editFilters(filters, item.id, () => null),
                    }))
                  )
                }
              >
                <XIcon className="size-3" />
              </button>
            )}
          </div>
        )
      })}
      {!locked && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="xs"
                className="text-muted-foreground"
              />
            }
            aria-label="Add a filter"
            onClick={() => setPanel("filter")}
          >
            <PlusIcon /> Filter
          </PopoverTrigger>
          <PopoverContent
            align="start"
            aria-label={panel === "filter" ? "Filter" : "Sort"}
            className={cn(
              "max-h-(--available-height) max-w-[95vw] gap-2 overflow-y-auto",
              panel === "filter" ? "w-[31rem]" : "w-76"
            )}
          >
            {panel === "filter" ? (
              <FilterPanel {...props} />
            ) : (
              <SortPanel {...props} />
            )}
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
