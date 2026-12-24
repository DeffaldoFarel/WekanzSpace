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
import { createRow, useTables } from "@/lib/databases"
import { formatValue, selectedOptions } from "@/lib/table"
import { cn } from "@/lib/utils"
import { cellClass, readOnlyClass } from "./cell-class"
import type { CellProps } from "./cells"
import { OptionTag } from "./option-tag"

/** Pilihan yang ditampilkan sekaligus; selebihnya ditemukan lewat pencarian. */
const MAX_SHOWN = 50

/** Baris tabel lain yang terhubung dengan baris ini. */
export function RelationCell({
  column,
  value,
  rowName,
  wrap,
  onChange,
}: CellProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [creating, setCreating] = useState(false)
  const tables = useTables()
  const label = `${column.name}, ${rowName}`
  if (column.error) {
    return (
      <p
        data-cell
        tabIndex={-1}
        title={column.error}
        className={cn(readOnlyClass, "text-muted-foreground")}
      >
        {wrap ? column.error : "–"}
      </p>
    )
  }

  const target = column.relation!.table
  const selected = selectedOptions(column, value)
  const ids = selected.map((option) => option.id)
  const name = search.trim()
  const query = name.toLocaleLowerCase("id")
  const others = (column.options ?? []).filter(
    (option) =>
      !ids.includes(option.id) &&
      option.name.toLocaleLowerCase("id").includes(query)
  )
  const link = (id: string) => {
    onChange([...ids, id])
    setSearch("")
  }
  const create = async () => {
    setCreating(true)
    const page = await createRow(target, {}, name)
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
        aria-label={`${label}: ${formatValue(column, value) || "kosong"}`}
        className={cn(
          cellClass,
          "gap-1",
          wrap ? "h-auto min-h-9 flex-wrap py-1" : "overflow-hidden"
        )}
      >
        {selected.map((option) => (
          <OptionTag
            key={option.id}
            option={option}
            className={wrap ? undefined : "shrink-0"}
          />
        ))}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-0 p-0">
        {selected.length > 0 && (
          <ul
            aria-label="Terhubung"
            className="max-h-40 overflow-y-auto border-b p-1"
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
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Lepas ${option.name}`}
                  title="Lepas hubungan"
                  onClick={() => {
                    const next = ids.filter((id) => id !== option.id)
                    onChange(next.length > 0 ? next : null)
                  }}
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={`Cari di ${tables.title(target)}…`}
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
                {others.length - MAX_SHOWN} lagi, ketik namanya untuk mencari.
              </p>
            )}
            {name && (
              <CommandItem
                value="buat"
                disabled={creating}
                onSelect={() => void create()}
              >
                <PlusIcon />
                <span className="truncate">
                  Buat “{name}” di {tables.title(target)}
                </span>
              </CommandItem>
            )}
            {others.length === 0 && !name && (
              <p className="p-2 text-xs text-muted-foreground">
                Ketik nama untuk membuat baris baru di {tables.title(target)}.
              </p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
