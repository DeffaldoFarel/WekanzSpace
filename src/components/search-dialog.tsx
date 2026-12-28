import { useEffect, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { PageIcon } from "@/components/page-icon"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command"
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import { errorMessage } from "@/lib/baseforge"
import { snippet } from "@/lib/block-text"
import { useContentSearch } from "@/lib/backlinks"
import {
  nameIncludes,
  nameOf,
  isInTrash,
  pathOf,
  type Page,
} from "@/lib/page-tree"
import { shortDate } from "@/lib/short-date"
import { useSmallScreen } from "@/lib/use-small-screen"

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
        full
        showCloseButton={false}
        className="top-1/4 translate-y-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Search pages</DialogTitle>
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
  const recent = useSmallScreen() ? 20 : 8
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 250)
    return () => clearTimeout(timer)
  }, [input])

  const content = useContentSearch(query)
  const active = pages.filter((p) => !isInTrash(pages, p.id))
  const needle = input.trim().toLowerCase()
  const byTitle = needle
    ? active.filter((p) => nameIncludes(p, needle)).slice(0, 10)
    : active
        .toSorted((a, b) => b.updated.localeCompare(a.updated))
        .slice(0, recent)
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
      <PageIcon page={page} />
      <div className="min-w-0 flex-1">
        <div className="flex gap-x-2 max-sm:flex-col">
          <span className="shrink-0 truncate sm:max-w-3/4">{nameOf(page)}</span>
          {/* Membedakan halaman yang namanya sama. */}
          <span className="truncate text-muted-foreground">
            {pathOf(pages, page.id)}
          </span>
        </div>
        {text && (
          <div className="truncate text-muted-foreground">
            {snippet(text, query)}
          </div>
        )}
      </div>
      <CommandShortcut className="shrink-0 tracking-normal">
        {shortDate(page.updated)}
      </CommandShortcut>
    </CommandItem>
  )

  return (
    <Command shouldFilter={false} loop>
      <CommandInput
        placeholder="Search page titles or content…"
        value={input}
        onValueChange={setInput}
        action={<DialogCancel />}
      />
      <CommandList className="max-h-80 max-sm:max-h-none max-sm:flex-1">
        {byTitle.length > 0 && (
          <CommandGroup heading={needle ? "Title" : "Last edited"}>
            {byTitle.map((page) => item(page))}
          </CommandGroup>
        )}
        {byContent.length > 0 && (
          <CommandGroup heading="Page content">
            {byContent.map(({ page, text }) => item(page, text))}
          </CommandGroup>
        )}
        {byTitle.length + byContent.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {waiting
              ? "Searching…"
              : content.isError
                ? errorMessage(content.error)
                : "No matching pages."}
          </p>
        )}
      </CommandList>
    </Command>
  )
}
