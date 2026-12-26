import { useState } from "react"
import { FileTextIcon, PlusIcon, XIcon } from "lucide-react"
import { RowLink } from "@/components/row-link"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { createRow, useDatabases, useTables } from "@/lib/databases"
import { formatValue, namedValues, selectedOptions } from "@/lib/table"
import { cn } from "@/lib/utils"
import { cellClass, readOnlyClass, tagLines } from "./cell-class"
import type { CellProps } from "./cells"
import { OptionTag } from "./option-tag"
import { useTableLock } from "./table-lock"

/** Pilihan yang ditampilkan sekaligus; selebihnya ditemukan lewat pencarian. */
const MAX_SHOWN = 50

/** Baris tabel lain yang terhubung dengan baris ini. */
export function RelationCell({
  column,
  value,
  rowName,
  lines = 1,
  onChange,
}: CellProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [creating, setCreating] = useState(false)
  const tables = useTables()
  const databases = useDatabases().data
  const locked = useTableLock().rows
  const label = `${column.name}, ${rowName}`
  if (column.error) {
    return (
      <p
        data-cell
        tabIndex={-1}
        data-tip={column.error}
        aria-description={column.error}
        className={cn(readOnlyClass, "text-muted-foreground")}
      >
        {lines === 0 ? column.error : "–"}
      </p>
    )
  }

  const target = column.relation!.table
  const database = databases?.find((d) => d.id === target)
  const creatable = database?.automations?.lock !== "rows"
  const selected = selectedOptions(column, value)
  const ids = selected.map((option) => option.id)
  const name = search.trim()
  const query = name.toLocaleLowerCase("en")
  const others = (column.options ?? []).filter(
    (option) =>
      !ids.includes(option.id) &&
      option.name.toLocaleLowerCase("en").includes(query)
  )
  const { single } = column.relation!
  const link = (id: string) => {
    onChange(single ? [id] : [...ids, id])
    setSearch("")
    if (single) setOpen(false)
  }
  const create = async () => {
    setCreating(true)
    const { title, values } = namedValues(database?.columns ?? [], name)
    const page = await createRow(target, values, title)
    setCreating(false)
    if (page) link(page.id)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setSearch("")
      }}
    >
      <PopoverTrigger
        data-cell
        // Baris yang terhubung tetap bisa dibuka dari tabel yang dikunci.
        disabled={locked && selected.length === 0}
        aria-label={`${label}: ${formatValue(column, value) || "empty"}`}
        className={cn(cellClass, "gap-1", tagLines(lines))}
      >
        {selected.map((option) => (
          <OptionTag
            key={option.id}
            option={option}
            className={lines === 1 ? "shrink-0" : undefined}
          />
        ))}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-0 p-0">
        {selected.length > 0 && (
          <ul
            aria-label="Related"
            className={cn(
              "max-h-40 overflow-y-auto p-1",
              !locked && "border-b"
            )}
          >
            {selected.map((option) => (
              <li key={option.id} className="flex items-center gap-1">
                <RowLink
                  id={option.id}
                  onClick={() => setOpen(false)}
                  className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 outline-none hover:bg-muted focus-visible:bg-muted"
                >
                  <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{option.name}</span>
                </RowLink>
                {!locked && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Unlink ${option.name}`}
                    title="Unlink"
                    onClick={() => {
                      const next = ids.filter((id) => id !== option.id)
                      onChange(next.length > 0 ? next : null)
                    }}
                  >
                    <XIcon />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!locked && (
          <Command shouldFilter={false}>
            <CommandInput
              placeholder={`Search ${tables.title(target)}…`}
              maxLength={500}
              value={search}
              onValueChange={setSearch}
            />
            <CommandList className="p-1">
              {others.slice(0, MAX_SHOWN).map((option) => (
                <CommandItem
                  key={option.id}
                  value={option.id}
                  onSelect={() => link(option.id)}
                >
                  <span className="truncate">{option.name}</span>
                </CommandItem>
              ))}
              {others.length > MAX_SHOWN && (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  {others.length - MAX_SHOWN} more. Type a name to find them.
                </p>
              )}
              {name && creatable && (
                <CommandItem
                  value="create"
                  disabled={creating}
                  onSelect={() => void create()}
                >
                  <PlusIcon />
                  <span className="truncate">
                    Create “{name}” in {tables.title(target)}
                  </span>
                </CommandItem>
              )}
              {others.length === 0 && !name && (
                <p className="p-2 text-xs text-muted-foreground">
                  {creatable
                    ? `Type a name to create a new row in ${tables.title(target)}.`
                    : `${tables.title(target)} is locked, so rows can’t be added.`}
                </p>
              )}
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  )
}
