import { useState } from "react"
import { PanelLeftIcon } from "lucide-react"
import { PageIcon } from "@/components/page-icon"
import {
  Command,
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
import { nameOf, findPages, type Page } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"

type Props = {
  title: string
  label: string
  placeholder: string
  allowed: (page: Page) => boolean
  onSelect: (page: Page) => void
  /** Pilihan di luar semua halaman, selama belum ada yang dicari. */
  top?: { label: string; onSelect: () => void }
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
        full
        showCloseButton={false}
        className="top-1/4 translate-y-0 overflow-hidden p-0 sm:max-w-md"
      >
        <DialogTitle className="sr-only">{props.title}</DialogTitle>
        <Choices {...props} />
      </DialogContent>
    </Dialog>
  )
}

function Choices({ label, placeholder, allowed, onSelect, top }: Props) {
  const pages = usePages().data ?? []
  const [query, setQuery] = useState("")
  const found = findPages(pages, query, allowed)
  return (
    <Command label={label} shouldFilter={false} loop>
      <CommandInput
        placeholder={placeholder}
        value={query}
        onValueChange={setQuery}
        action={<DialogCancel />}
      />
      <CommandList className="max-h-80 p-1 max-sm:max-h-none max-sm:flex-1">
        {top && !query.trim() && (
          <CommandItem value="top" onSelect={top.onSelect}>
            <PanelLeftIcon className="size-3.5 text-muted-foreground" />
            {top.label}
          </CommandItem>
        )}
        {found.map(({ page, path }) => (
          <CommandItem
            key={page.id}
            value={page.id}
            onSelect={() => onSelect(page)}
          >
            <PageIcon page={page} />
            <span className="min-w-0">
              <span className="block truncate">{nameOf(page)}</span>
              {path && (
                <span className="block truncate text-muted-foreground">
                  {path}
                </span>
              )}
            </span>
          </CommandItem>
        ))}
        {found.length === 0 && !(top && !query.trim()) && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No matching pages.
          </p>
        )}
      </CommandList>
    </Command>
  )
}
