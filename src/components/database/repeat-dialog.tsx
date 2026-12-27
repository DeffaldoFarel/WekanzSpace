import { useState } from "react"
import { Link } from "@tanstack/react-router"
import {
  FileTextIcon,
  PencilIcon,
  PlusIcon,
  CircleStopIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import { describeRepeat, nextDay } from "@/lib/automation"
import { formatRange, today } from "@/lib/calendar"
import { updateDatabase, type Database } from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import { repeatsOf } from "@/lib/repeats"
import { changeRepeats, type Repeat } from "@/lib/table"
import { Heading } from "./dialog-parts"
import { FormDialog } from "./form-dialog"
import { RepeatForm } from "./repeat-form"

/** Jadwal untuk membuat baris dari sebuah template. */
export const RepeatDialog = ({
  database,
  template,
  onClose,
}: {
  database: Database
  template: Page | null
  onClose: () => void
}) => (
  <FormDialog
    open={template !== null}
    onClose={onClose}
    className="sm:max-w-md"
  >
    {template && (
      <RepeatForm
        key={template.id}
        database={database}
        template={template}
        onClose={onClose}
      />
    )}
  </FormDialog>
)

/** Semua baris berulang di sebuah tabel. */
export function RepeatsDialog({
  database,
  templates,
  open,
  onOpenChange,
}: {
  database: Database
  templates: Page[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  /** Yang sedang diatur; kosong bila sedang di daftarnya. */
  const [editing, setEditing] = useState<Page | "new" | null>(null)
  const back = () => setEditing(null)
  const repeats = repeatsOf(database, templates)
  return (
    <FormDialog
      open={open}
      onClose={() => {
        back()
        onOpenChange(false)
      }}
      className="sm:max-w-md"
    >
      {editing ? (
        <RepeatForm
          database={database}
          template={editing === "new" ? null : editing}
          unused={templates.filter(
            (page) => !repeats.some(({ template }) => template === page)
          )}
          onClose={back}
        />
      ) : (
        <>
          <Heading title="Repeating rows">
            Rows that are added on their own, such as a bill every month or a
            chore every week.
          </Heading>
          {repeats.length > 0 && (
            <ul className="divide-y border" aria-label="Repeating rows">
              {repeats.map(({ repeat, template }) => (
                <RepeatItem
                  key={template.id}
                  table={database.id}
                  repeat={repeat}
                  template={template}
                  onEdit={() => setEditing(template)}
                />
              ))}
            </ul>
          )}
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => setEditing("new")}
          >
            <PlusIcon /> Add repeating row
          </Button>
        </>
      )}
    </FormDialog>
  )
}

function RepeatItem({
  table,
  repeat,
  template,
  onEdit,
}: {
  table: string
  repeat: Repeat
  template: Page
  onEdit: () => void
}) {
  const now = today()
  const name = template.title || "Untitled"
  const next = nextDay(repeat, now)
  const stop = () => {
    updateDatabase(
      table,
      changeRepeats((all) => all.filter((r) => r.template !== template.id))
    )
    toast(`“${name}” no longer repeats.`, {
      action: {
        label: "Undo",
        onClick: () =>
          updateDatabase(
            table,
            changeRepeats((all) =>
              all.some((r) => r.template === template.id)
                ? all
                : [...all, repeat]
            )
          ),
      },
    })
  }
  return (
    <li className="flex flex-col gap-2 p-3 text-sm">
      <div>
        <p className="truncate font-medium">{name}</p>
        <p className="text-muted-foreground">{describeRepeat(repeat)}</p>
        {next && (
          <p className="text-muted-foreground">
            Next: {next === now ? "today" : formatRange(next)}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          variant="ghost"
          size="xs"
          aria-label={`Edit schedule of ${name}`}
          onClick={onEdit}
        >
          <PencilIcon /> Edit schedule
        </Button>
        <Link
          to="/p/$pageId"
          params={{ pageId: template.id }}
          aria-label={`Edit contents of ${name}`}
          className={buttonVariants({ variant: "ghost", size: "xs" })}
        >
          <FileTextIcon /> Edit contents
        </Link>
        <Button
          variant="ghost"
          size="xs"
          aria-label={`Stop repeating ${name}`}
          onClick={stop}
        >
          <CircleStopIcon /> Stop
        </Button>
      </div>
    </li>
  )
}
