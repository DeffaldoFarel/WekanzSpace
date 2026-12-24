import { useEffect, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { FileTextIcon } from "lucide-react"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { errorMessage } from "@/lib/baseforge"
import { snippet } from "@/lib/block-text"
import { useContentSearch } from "@/lib/pages"
import { isInTrash, type Page } from "@/lib/page-tree"

export function SearchDialog({
  pages,
  open,
  onOpenChange,
}: {
  pages: Page[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-1/4 translate-y-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Cari halaman</DialogTitle>
        <SearchResults pages={pages} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function SearchResults({
  pages,
  onDone,
}: {
  pages: Page[]
  onDone: () => void
}) {
  const navigate = useNavigate()
  const [input, setInput] = useState("")
  const [query, setQuery] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 250)
    return () => clearTimeout(timer)
  }, [input])

  const content = useContentSearch(query)
  const active = pages.filter((p) => !isInTrash(pages, p.id))
  const needle = input.trim().toLowerCase()
  const byTitle = needle
    ? active
        .filter((p) => (p.title ?? "").toLowerCase().includes(needle))
        .slice(0, 10)
    : active.toSorted((a, b) => b.updated.localeCompare(a.updated)).slice(0, 8)
  const byContent = (needle ? (content.data ?? []) : []).flatMap((match) => {
    const page = active.find((p) => p.id === match.page)
    return page && !byTitle.includes(page) ? [{ page, text: match.text }] : []
  })
  const waiting =
    needle.length >= 2 && (input.trim() !== query || content.isFetching)

  const item = (page: Page, text?: string) => (
    <CommandItem
      key={page.id}
      value={page.id}
      onSelect={() => {
        onDone()
        void navigate({ to: "/p/$pageId", params: { pageId: page.id } })
      }}
    >
      <FileTextIcon className="text-muted-foreground" />
      <div className="min-w-0">
        <div className="truncate">{page.title || "Tanpa judul"}</div>
        {text && (
          <div className="truncate text-muted-foreground">
            {snippet(text, query)}
          </div>
        )}
      </div>
    </CommandItem>
  )

  return (
    <Command shouldFilter={false} loop>
      <CommandInput
        placeholder="Cari judul atau isi halaman…"
        value={input}
        onValueChange={setInput}
      />
      <CommandList className="max-h-80">
        {byTitle.length > 0 && (
          <CommandGroup heading={needle ? "Judul" : "Terakhir diubah"}>
            {byTitle.map((page) => item(page))}
          </CommandGroup>
        )}
        {byContent.length > 0 && (
          <CommandGroup heading="Isi halaman">
            {byContent.map(({ page, text }) => item(page, text))}
          </CommandGroup>
        )}
        {byTitle.length + byContent.length === 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {waiting
              ? "Mencari…"
              : content.isError
                ? errorMessage(content.error)
                : "Tidak ada halaman yang cocok."}
          </p>
        )}
      </CommandList>
    </Command>
  )
}
