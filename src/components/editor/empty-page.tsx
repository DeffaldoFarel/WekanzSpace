import { viewTypes } from "@/components/database/view-types"
import { Button } from "@/components/ui/button"
import { useDatabaseIds } from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import type { ViewType } from "@/lib/table"
import { builtInTemplates } from "@/lib/templates"
import { insertNewTable } from "./new-table"
import type { Editor } from "./schema"
import { insertTemplate } from "./slash-items"

const VIEWS: ViewType[] = ["table", "board", "calendar"]

/** Pilihan awal di bawah halaman yang masih kosong; hilang begitu ditulisi. */
export function EmptyPage({ editor, page }: { editor: Editor; page: Page }) {
  const databases = useDatabaseIds()
  // Baris tabel punya templatenya sendiri.
  if (page.parent && databases.has(page.parent)) return null
  const start = (insert: () => void) => () => {
    editor.setTextCursorPosition(editor.document[0], "start")
    editor.focus()
    insert()
  }
  return (
    <section
      aria-labelledby="empty-page"
      className="mt-6 px-5 text-muted-foreground sm:px-14"
    >
      <h2 id="empty-page" className="mb-1.5 text-xs">
        Get started with
      </h2>
      <div className="flex flex-wrap gap-1.5">
        {VIEWS.map((type) => {
          const { icon: Icon, label } = viewTypes[type]
          return (
            <Button
              key={type}
              variant="outline"
              size="sm"
              onClick={start(() => void insertNewTable(editor, page.id, type))}
            >
              <Icon /> {label}
            </Button>
          )
        })}
        {builtInTemplates.map((template) => (
          <Button
            key={template.id}
            variant="outline"
            size="sm"
            onClick={start(() => insertTemplate(editor, template))}
          >
            <span aria-hidden>{template.icon}</span> {template.name}
          </Button>
        ))}
      </div>
    </section>
  )
}
