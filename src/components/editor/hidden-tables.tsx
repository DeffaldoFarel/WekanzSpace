import { useId, useState } from "react"
import { useEditorState } from "@blocknote/react"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { ChevronRightIcon } from "lucide-react"
import { PageIcon } from "@/components/page-icon"
import { Button } from "@/components/ui/button"
import { findTableHosts } from "@/lib/backlinks"
import { DATABASE, showsTable } from "@/lib/blocks"
import { useDatabaseIds } from "@/lib/databases"
import { flushAll, type Blocks } from "@/lib/documents"
import { byPosition, nameOf } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import { cn } from "@/lib/utils"
import type { Block } from "./block-actions"
import type { Editor } from "./schema"
import { refsIn } from "./use-table-homes"

/** Tabel yang bloknya baru dihapus masih menunggu dipindahkan ke Sampah. */
const SETTLE = 1500

/**
 * Tabel tidak ada di sidebar, jadi yang tidak tampil di halaman induknya
 * disebut di sini: yang disembunyikan, salinan, buatan agen, atau yang baru
 * dipulihkan dari Sampah.
 */
export function HiddenTables({
  editor,
  pageId,
  editable,
}: {
  editor: Editor
  pageId: string
  editable: boolean
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const databases = useDatabaseIds()
  const shown = useEditorState({
    editor,
    on: "change",
    selector: ({ editor }) => refsIn(editor.prosemirrorState.doc).tables,
  })
  const tables = (usePages().data ?? [])
    .filter(
      (p) =>
        p.parent === pageId &&
        !p.trashedAt &&
        databases.has(p.id) &&
        !shown.includes(p.id)
    )
    .sort(byPosition)
  const ids = tables.map((table) => table.id)
  const { data: missing = [] } = useQuery({
    queryKey: ["hidden-tables", pageId, ids],
    enabled: ids.length > 0,
    gcTime: 0,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      await new Promise((resolve) => setTimeout(resolve, SETTLE))
      // Mungkin tampil di ringkasan, atau lewat synced block.
      const blocks = editor.document as Blocks
      const others = ids.filter((id) => !showsTable(blocks, id))
      if (others.length === 0) return []
      await flushAll()
      const hosts = await Promise.all(others.map((id) => findTableHosts(id)))
      return others.filter((_, index) => !hosts[index].includes(pageId))
    },
  })
  const hidden = tables.filter(({ id }) => missing.includes(id))
  if (hidden.length === 0) return null
  return (
    <section
      aria-label="Hidden tables"
      className="mx-5 mt-12 border-t pt-3 sm:mx-14"
    >
      <Button
        variant="ghost"
        size="xs"
        aria-expanded={open}
        aria-controls={listId}
        className="-ml-2 font-normal text-muted-foreground"
        onClick={() => setOpen(!open)}
      >
        <ChevronRightIcon
          className={cn("transition-transform", open && "rotate-90")}
        />
        Hidden tables
        <span className="tabular-nums">{hidden.length}</span>
      </Button>
      {open && (
        <ul id={listId}>
          {hidden.map((table) => (
            <li key={table.id} className="flex items-center gap-2">
              <Link
                to="/p/$pageId"
                params={{ pageId: table.id }}
                className="-ml-2 flex h-7 min-w-0 flex-1 items-center gap-1.5 px-2 text-xs hover:bg-muted"
              >
                <PageIcon page={table} />
                <span className="truncate">{nameOf(table)}</span>
              </Link>
              {editable && (
                <Button
                  variant="outline"
                  size="xs"
                  aria-label={`Show ${nameOf(table)} here`}
                  onClick={() => {
                    const block = {
                      type: DATABASE,
                      props: { databaseId: table.id },
                    }
                    editor.insertBlocks(
                      [block] as unknown as Block[],
                      editor.document.at(-1)!,
                      "after"
                    )
                  }}
                >
                  Show here
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
