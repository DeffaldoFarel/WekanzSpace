import { toast } from "sonner"
import { PagePickerDialog } from "@/components/editor/page-picker"
import { useDatabaseIds } from "@/lib/databases"
import { askToMove, useMovingPage } from "@/lib/moving-page"
import {
  lastPosition,
  nameOf,
  withMarkedAncestor,
  type Page,
} from "@/lib/page-tree"
import { cachedPages, movePage, usePages } from "@/lib/pages"

/** Memindahkan halaman yang dipilih lewat `askToMove`. */
export function MovePageDialog() {
  const id = useMovingPage()
  const pages = usePages().data ?? []
  const databases = useDatabaseIds()
  const page = pages.find((p) => p.id === id)
  const inside = page
    ? withMarkedAncestor(pages, (p) => p.id === page.id)
    : new Set<string>()
  const close = () => askToMove(null)

  const move = async (target: Page | null) => {
    close()
    if (!page) return
    const { parent, position } = page
    const place = target?.id ?? null
    const next = { parent: place, position: lastPosition(cachedPages(), place) }
    if (!(await movePage(page.id, next))) return
    toast.success(
      target
        ? `“${nameOf(page)}” moved to “${nameOf(target)}”.`
        : `“${nameOf(page)}” moved to the top level.`,
      {
        action: {
          label: "Undo",
          onClick: () => void movePage(page.id, { parent, position }),
        },
      }
    )
  }

  return (
    <PagePickerDialog
      open={page !== undefined}
      onClose={close}
      title="Move page"
      label="Search for a new place"
      placeholder={`Move “${page ? nameOf(page) : ""}” to…`}
      // Tidak ke dalam dirinya sendiri, dan tabel hanya berisi baris.
      allowed={(target) =>
        target.id !== page?.parent &&
        !databases.has(target.id) &&
        !inside.has(target.id)
      }
      onSelect={(target) => void move(target)}
      top={
        page?.parent
          ? { label: "Top level", onSelect: () => void move(null) }
          : undefined
      }
    />
  )
}
