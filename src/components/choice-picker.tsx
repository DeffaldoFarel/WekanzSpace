import { useState } from "react"
import { ChevronDownIcon } from "lucide-react"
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

export type Choice = { id: string; name: string }

/** Pilihan yang ditampilkan sekaligus; selebihnya ditemukan lewat pencarian. */
const MAX_SHOWN = 50

/** Beberapa pilihan sekaligus dari sebuah daftar yang bisa dicari. */
export function ChoicePicker({
  name,
  choices,
  chosen,
  nothing,
  empty,
  joiner = ", ",
  disabled,
  className,
  onChange,
}: {
  name: string
  choices: Choice[]
  /** ID yang sedang dipilih. */
  chosen: string[]
  /** Tulisan tombolnya selama belum ada yang dipilih. */
  nothing: string
  /** Penjelasan bila daftarnya kosong. */
  empty: string
  /** Di antara nama-nama yang dipilih. */
  joiner?: string
  disabled?: boolean
  className?: string
  onChange: (chosen: string[]) => void
}) {
  const [search, setSearch] = useState("")
  const text = choices
    .filter(({ id }) => chosen.includes(id))
    .map((choice) => choice.name || "Untitled")
    .join(joiner)
  const query = search.trim().toLowerCase()
  const found = choices.filter((c) => c.name.toLowerCase().includes(query))
  const toggle = (id: string) =>
    onChange(
      chosen.includes(id) ? chosen.filter((one) => one !== id) : [...chosen, id]
    )
  return (
    <Popover onOpenChange={() => setSearch("")}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={`${name}: ${text || nothing.toLowerCase()}`}
        data-tip={text}
        className={className}
      >
        <span className="truncate">{text || nothing}</span>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 gap-0 p-0">
        <Command shouldFilter={false} label={name}>
          <CommandInput
            placeholder="Search…"
            maxLength={500}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="p-1">
            {found.slice(0, MAX_SHOWN).map((choice) => (
              <CommandItem
                key={choice.id}
                value={choice.id}
                data-checked={chosen.includes(choice.id)}
                onSelect={() => toggle(choice.id)}
              >
                <span className="truncate">{choice.name || "Untitled"}</span>
              </CommandItem>
            ))}
            {found.length > MAX_SHOWN && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                {found.length - MAX_SHOWN} more. Type a name to find them.
              </p>
            )}
            {found.length === 0 && (
              <p className="p-2 text-xs text-muted-foreground">
                {query ? "No matches." : empty}
              </p>
            )}
            {!query && chosen.length > 0 && (
              <CommandItem
                value="clear"
                className="text-muted-foreground"
                onSelect={() => onChange([])}
              >
                Clear
              </CommandItem>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
