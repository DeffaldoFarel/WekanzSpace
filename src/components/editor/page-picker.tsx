import { useState } from "react"
import { PageIcon } from "@/components/page-icon"
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { findPages, type Page } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"

type Props = {
  title: string
  label: string
  placeholder: string
  allowed: (page: Page) => boolean
  onSelect: (page: Page) => void
}

/** Dialog untuk memilih satu halaman. */
export function PagePickerDialog({
  open,
  onClose,
  ...props
}: Props & { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="top-1/4 translate-y-0 overflow-hidden p-0 sm:max-w-md"
      >
        <DialogTitle className="sr-only">{props.title}</DialogTitle>
        <Choices {...props} />
      </DialogContent>
    </Dialog>
  )
}

function Choices({ label, placeholder, allowed, onSelect }: Props) {
  const pages = usePages().data ?? []
  const [query, setQuery] = useState("")
  const found = findPages(pages, query, allowed)
  return (
    <Command shouldFilter={false} loop>
      <CommandInput
        aria-label={label}
        placeholder={placeholder}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList className="max-h-80 p-1">
        {found.map(({ page, path }) => (
          <CommandItem
            key={page.id}
            value={page.id}
            onSelect={() => onSelect(page)}
          >
            <PageIcon page={page} />
            <span className="min-w-0">
              <span className="block truncate">{page.title || "Untitled"}</span>
              {path && (
                <span className="block truncate text-muted-foreground">
                  {path}
                </span>
              )}
            </span>
          </CommandItem>
        ))}
        {found.length === 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No matching pages.
          </p>
        )}
      </CommandList>
    </Command>
  )
}
