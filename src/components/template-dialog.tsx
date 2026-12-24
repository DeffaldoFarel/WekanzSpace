import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { PageIcon } from "@/components/page-icon"
import { errorMessage } from "@/lib/baseforge"
import { useDatabaseIds } from "@/lib/databases"
import { isInTrash, type Page } from "@/lib/page-tree"
import {
  builtInTemplates,
  createFromBuiltIn,
  createFromPage,
} from "@/lib/templates"

/** Memilih template untuk halaman baru di bawah `target.parent`. */
export function TemplateDialog({
  pages,
  target,
  onClose,
  onCreated,
}: {
  pages: Page[]
  target: { parent: string | null } | null
  onClose: () => void
  /** Dipanggil sebelum halaman barunya dibuka. */
  onCreated?: (pageId: string) => void
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85svh] flex-col gap-4 overflow-y-auto sm:max-w-lg">
        <div className="flex flex-col gap-1 pr-6">
          <DialogTitle>New page from a template</DialogTitle>
          <DialogDescription>
            Any page can become a template from its “…” menu. The text{" "}
            {"{date}"} and {"{day}"} inside it are replaced with today’s date.
          </DialogDescription>
        </div>
        {target && (
          <Choices
            pages={pages}
            parent={target.parent}
            onClose={onClose}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Choices({
  pages,
  parent,
  onClose,
  onCreated,
}: {
  pages: Page[]
  parent: string | null
  onClose: () => void
  onCreated?: (pageId: string) => void
}) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const databases = useDatabaseIds()
  // Template baris hanya dipakai di tabelnya sendiri.
  const own = pages.filter(
    (p) =>
      p.template &&
      !isInTrash(pages, p.id) &&
      !(p.parent && databases.has(p.parent))
  )

  const create = async (make: () => Promise<string | undefined>) => {
    setBusy(true)
    try {
      const pageId = await make()
      if (!pageId) return
      onCreated?.(pageId)
      onClose()
      await navigate({ to: "/p/$pageId", params: { pageId } })
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {own.length > 0 && (
        <Group label="My templates">
          {own.map((page) => (
            <Choice
              key={page.id}
              disabled={busy}
              icon={<PageIcon page={page} />}
              name={page.title || "Untitled"}
              onClick={() => void create(() => createFromPage(parent, page.id))}
            />
          ))}
        </Group>
      )}
      <Group label="Built-in">
        {builtInTemplates.map((template) => (
          <Choice
            key={template.id}
            disabled={busy}
            icon={
              <span aria-hidden className="text-base leading-none">
                {template.icon}
              </span>
            }
            name={template.name}
            description={template.description}
            onClick={() =>
              void create(
                async () => (await createFromBuiltIn(parent, template))?.id
              )
            }
          />
        ))}
      </Group>
    </>
  )
}

const Group = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <section aria-label={label}>
    <h3 className="mb-1.5 text-xs text-muted-foreground">{label}</h3>
    <div className="grid gap-1.5 sm:grid-cols-2">{children}</div>
  </section>
)

const Choice = ({
  icon,
  name,
  description,
  ...props
}: {
  icon: React.ReactNode
  name: string
  description?: string
} & React.ComponentProps<"button">) => (
  <button
    type="button"
    className="flex min-w-0 items-start gap-2 border p-2.5 text-left text-xs outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
    {...props}
  >
    <span className="flex h-4 items-center">{icon}</span>
    <span className="min-w-0">
      <span className="block truncate font-medium">{name}</span>
      {description && (
        <span className="block text-muted-foreground">{description}</span>
      )}
    </span>
  </button>
)
