import { useState } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { ChevronDownIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { PageIcon } from "@/components/page-icon"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { Page } from "@/lib/page-tree"
import { createPage } from "@/lib/pages"
import { trashRow } from "./cards"

/** Panah di samping "Baris baru": memakai, menambah, dan mengatur template. */
export function RowTemplates({
  databaseId,
  templates,
  disabled,
  onUse,
}: {
  databaseId: string
  templates: Page[]
  disabled: boolean
  onUse: (template: Page) => void
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)

  const create = async () => {
    setCreating(true)
    const page = await createPage(databaseId, "", { template: true })
    setCreating(false)
    if (!page) return
    setOpen(false)
    await navigate({ to: "/p/$pageId", params: { pageId: page.id } })
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            size="icon-sm"
            disabled={disabled}
            aria-label="Template baris"
            title="Template baris"
            className="border-l border-l-primary-foreground/25"
          />
        }
      >
        <ChevronDownIcon />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 gap-1 p-2">
        {templates.length === 0 && (
          <p className="px-1 pb-1 text-muted-foreground">
            Template menyimpan isi kolom dan tulisan yang sering dipakai, untuk
            baris baru di tabel ini.
          </p>
        )}
        <ul className="max-h-64 overflow-y-auto">
          {templates.map((page) => {
            const name = page.title || "Tanpa judul"
            return (
              <li key={page.id} className="flex items-center">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-w-0 flex-1 justify-start gap-2 font-normal"
                  onClick={() => {
                    setOpen(false)
                    onUse(page)
                  }}
                >
                  <PageIcon page={page} />
                  <span className="truncate">{name}</span>
                </Button>
                <Link
                  to="/p/$pageId"
                  params={{ pageId: page.id }}
                  aria-label={`Ubah template ${name}`}
                  title="Ubah template"
                  className={buttonVariants({
                    variant: "ghost",
                    size: "icon-sm",
                  })}
                >
                  <PencilIcon />
                </Link>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Hapus template ${name}`}
                  title="Pindahkan ke sampah"
                  onClick={() => void trashRow(page, "Template")}
                >
                  <Trash2Icon />
                </Button>
              </li>
            )
          })}
        </ul>
        <Button
          variant="ghost"
          size="sm"
          disabled={creating}
          className="w-full justify-start gap-2 font-normal"
          onClick={() => void create()}
        >
          <PlusIcon /> Buat template
        </Button>
      </PopoverContent>
    </Popover>
  )
}
