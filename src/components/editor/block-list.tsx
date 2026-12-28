import { useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { DefaultReactSuggestionItem } from "@blocknote/react"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Editor } from "./schema"

type Item = DefaultReactSuggestionItem

const openers = new WeakMap<Editor, () => void>()

/** Buka daftar blok milik editor ini. */
export const openBlockList = (editor: Editor) => openers.get(editor)?.()

/**
 * Semua blok dalam satu layar, dari tombol "+" di atas papan ketik. Tidak ada
 * yang berubah di halamannya sebelum salah satunya dipilih.
 */
export function BlockList({
  editor,
  itemsFor,
}: {
  editor: Editor
  itemsFor: (query: string) => Item[]
}) {
  const [open, setOpen] = useState(false)
  const chosen = useRef(false)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    openers.set(editor, () => {
      chosen.current = false
      setOpen(true)
    })
    return () => void openers.delete(editor)
  }, [editor])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        full
        showCloseButton={false}
        // Bukan ke pencariannya, supaya papan ketiknya turun dan daftarnya
        // terlihat penuh.
        initialFocus={list}
        finalFocus={() => !chosen.current && editor.prosemirrorView.dom}
        className="top-1/4 translate-y-0 overflow-hidden p-0 sm:max-w-md"
      >
        <DialogTitle className="sr-only">Add a block</DialogTitle>
        <Items
          ref={list}
          itemsFor={itemsFor}
          onChoose={(item) => {
            chosen.current = true
            // Ditutup dulu, karena dialog yang terbuka menahan fokusnya.
            flushSync(() => setOpen(false))
            editor.focus()
            item.onItemClick()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function Items({
  ref,
  itemsFor,
  onChoose,
}: {
  ref: React.Ref<HTMLDivElement>
  itemsFor: (query: string) => Item[]
  onChoose: (item: Item) => void
}) {
  const [query, setQuery] = useState("")
  // Pilihannya bergantung pada letak kursor saat dibuka. Setelah memilih,
  // kursornya pindah selagi dialognya masih menutup.
  const [find] = useState(() => itemsFor)
  const groups = useMemo(() => {
    const found = new Map<string, Item[]>()
    for (const item of find(query)) {
      const name = item.group ?? ""
      found.set(name, [...(found.get(name) ?? []), item])
    }
    return [...found]
  }, [find, query])

  return (
    <Command ref={ref} label="Blocks" shouldFilter={false} loop>
      <CommandInput
        placeholder="Search blocks…"
        value={query}
        onValueChange={setQuery}
        action={<DialogCancel />}
      />
      <CommandList className="max-h-80 max-sm:max-h-none max-sm:flex-1">
        {groups.map(([name, items]) => (
          <CommandGroup key={name} heading={name}>
            {items.map((item) => (
              <CommandItem
                key={item.title}
                value={`${name} ${item.title}`}
                className="gap-3 px-3"
                onSelect={() => onChoose(item)}
              >
                <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                  {item.icon}
                </span>
                <span className="truncate">{item.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        {groups.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No matching blocks.
          </p>
        )}
      </CommandList>
    </Command>
  )
}
