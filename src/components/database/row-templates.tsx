import { useState } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import {
  ChevronDownIcon,
  PencilIcon,
  PlusIcon,
  RepeatIcon,
  Trash2Icon,
} from "lucide-react"
import { PageIcon } from "@/components/page-icon"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { describeRepeat } from "@/lib/automation"
import type { Database } from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import { createPage } from "@/lib/pages"
import { trashRow } from "./cards"
import { RepeatDialog } from "./repeat-dialog"
import { useTableLock } from "./table-lock"

/** Panah di samping "Baris baru": memakai, menambah, dan mengatur template. */
export function RowTemplates({
  database,
  templates,
  disabled,
  onUse,
}: {
  database: Database
  templates: Page[]
  disabled: boolean
  onUse: (template: Page) => void
}) {
  const navigate = useNavigate()
  const lock = useTableLock()
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [repeating, setRepeating] = useState<Page | null>(null)

  const create = async () => {
    setCreating(true)
    const page = await createPage(database.id, "", { template: true })
    setCreating(false)
    if (!page) return
    setOpen(false)
    await navigate({ to: "/p/$pageId", params: { pageId: page.id } })
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              size="icon-sm"
              disabled={disabled}
              aria-label="Row templates"
              title="Row templates"
              className="border-l border-l-primary-foreground/25"
            />
          }
        >
          <ChevronDownIcon />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 gap-1 p-2">
          {templates.length === 0 && (
            <p className="px-1 pb-1 text-muted-foreground">
              Templates save the values and content you use often, for new rows
              in this table.
            </p>
          )}
          <ul className="max-h-64 overflow-y-auto">
            {templates.map((page) => {
              const name = page.title || "Untitled"
              const repeat = database.automations?.repeats?.find(
                (r) => r.template === page.id
              )
              return (
                <li key={page.id} className="flex items-center">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-auto min-h-7 min-w-0 flex-1 justify-start gap-2 py-1 font-normal"
                    onClick={() => {
                      setOpen(false)
                      onUse(page)
                    }}
                  >
                    <PageIcon page={page} />
                    <span className="flex min-w-0 flex-col items-start">
                      <span className="max-w-full truncate">{name}</span>
                      {repeat && (
                        <span className="max-w-full truncate text-[0.625rem] text-muted-foreground">
                          {describeRepeat(repeat)}
                        </span>
                      )}
                    </span>
                  </Button>
                  {!lock.setup && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Repeat template ${name}`}
                      title="Repeat on a schedule"
                      onClick={() => {
                        setOpen(false)
                        setRepeating(page)
                      }}
                    >
                      <RepeatIcon />
                    </Button>
                  )}
                  <Link
                    to="/p/$pageId"
                    params={{ pageId: page.id }}
                    aria-label={`Edit template ${name}`}
                    data-tip="Edit template"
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
                    aria-label={`Delete template ${name}`}
                    title="Move to Trash"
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
            <PlusIcon /> New template
          </Button>
        </PopoverContent>
      </Popover>
      <RepeatDialog
        database={database}
        template={repeating}
        onClose={() => setRepeating(null)}
      />
    </>
  )
}
