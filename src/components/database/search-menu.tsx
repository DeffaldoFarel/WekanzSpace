import { useState } from "react"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"

export type SearchItem = {
  id: string
  label: string
  icon: React.ReactNode
  /** Sebutan lain yang mungkin dicari. */
  also?: string
  /** Penjelasan singkat di ujung kanannya. */
  hint?: string
}

/** Tiap kata yang dicari menjadi awal sebuah kata di nama atau sebutannya. */
function matches({ label, also = "" }: SearchItem, query: string) {
  const text = ` ${label} ${also}`.toLowerCase()
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(` ${word}`))
}

/** Pilihan berkelompok yang bisa dicari, untuk diletakkan di sebuah popup. */
export function SearchMenu<T extends SearchItem>({
  label,
  empty,
  groups,
  value,
  onSelect,
}: {
  label: string
  empty: string
  groups: { name: string; items: T[] }[]
  /** Yang sedang dipilih. */
  value?: string
  onSelect: (item: T) => void
}) {
  const [query, setQuery] = useState("")
  const found = groups
    .map(({ name, items }) => ({
      name,
      items: items.filter((item) => matches(item, query)),
    }))
    .filter(({ items }) => items.length > 0)
  return (
    <Command label={label} shouldFilter={false} loop defaultValue={value}>
      <CommandInput
        placeholder={`${label}…`}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList className="max-h-[min(32rem,calc(var(--available-height)-2.25rem))] p-1">
        {found.map(({ name, items }) => (
          <CommandGroup key={name} heading={name}>
            {items.map((item) => (
              <CommandItem
                key={item.id}
                value={item.id}
                aria-label={item.label}
                data-checked={item.id === value}
                className="py-1.5 [&>svg:first-child]:text-muted-foreground"
                onSelect={() => onSelect(item)}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
                {item.hint && (
                  <span className="flex-1 truncate pl-3 text-right text-muted-foreground">
                    {item.hint}
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        {found.length === 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {empty}
          </p>
        )}
      </CommandList>
    </Command>
  )
}
