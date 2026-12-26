import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { PageIcon } from "@/components/page-icon"
import { Button } from "@/components/ui/button"
import { findTableHosts } from "@/lib/backlinks"
import { DATABASE, showsTable } from "@/lib/blocks"
import { useDatabaseIds } from "@/lib/databases"
import { flushAll, type Blocks } from "@/lib/documents"
import { byPosition } from "@/lib/page-tree"
import { usePages } from "@/lib/pages"
import type { Block } from "./block-actions"
import type { Editor } from "./schema"

/** Tabel yang bloknya baru dihapus masih menunggu dipindahkan ke Sampah. */
const SETTLE = 1500

/**
 * Tabel tidak ada di sidebar, jadi yang belum tampil di halaman induknya,
 * misalnya salinan atau yang baru dipulihkan dari Sampah, disebut di sini.
 */
export function UnshownTables({
  editor,
  pageId,
  editable,
}: {
  editor: Editor
  pageId: string
  editable: boolean
}) {
  const databases = useDatabaseIds()
  const tables = (usePages().data ?? [])
    .filter((p) => p.parent === pageId && !p.trashedAt && databases.has(p.id))
    .sort(byPosition)
  const ids = tables.map((table) => table.id)
  const [placed, setPlaced] = useState<string[]>([])
  const { data: missing = [] } = useQuery({
    queryKey: ["unshown-tables", pageId, ids],
    enabled: ids.length > 0,
    gcTime: 0,
    queryFn: async () => {
      await new Promise((resolve) => setTimeout(resolve, SETTLE))
      // Kebanyakan tampil langsung di sini; sisanya mungkin lewat synced block.
      const blocks = editor.document as Blocks
      const others = ids.filter((id) => !showsTable(blocks, id))
      if (others.length === 0) return []
      await flushAll()
      const hosts = await Promise.all(others.map((id) => findTableHosts(id)))
      return others.filter((_, index) => !hosts[index].includes(pageId))
    },
  })
  const unshown = tables.filter(
    ({ id }) => missing.includes(id) && !placed.includes(id)
  )
  if (unshown.length === 0) return null
  return (
    <section
      aria-labelledby="unshown-tables"
      className="mx-5 mt-12 border-t pt-4 sm:mx-14"
    >
      <h2 id="unshown-tables" className="mb-1 text-xs text-muted-foreground">
        Tables not shown on this page
      </h2>
      <ul>
        {unshown.map((table) => (
          <li key={table.id} className="flex items-center gap-2">
            <Link
              to="/p/$pageId"
              params={{ pageId: table.id }}
              className="-ml-2 flex h-7 min-w-0 flex-1 items-center gap-1.5 px-2 text-xs hover:bg-muted"
            >
              <PageIcon page={table} />
              <span className="truncate">{table.title || "Untitled"}</span>
            </Link>
            {editable && (
              <Button
                variant="outline"
                size="xs"
                aria-label={`Show ${table.title || "Untitled"} here`}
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
                  setPlaced([...placed, table.id])
                }}
              >
                Show here
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
