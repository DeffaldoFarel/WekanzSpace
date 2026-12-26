import { useNavigate } from "@tanstack/react-router"
import {
  CopyIcon,
  CornerUpRightIcon,
  DownloadIcon,
  LayoutTemplateIcon,
  LinkIcon,
  LockIcon,
  LockOpenIcon,
  StarIcon,
  StarOffIcon,
} from "lucide-react"
import { toast } from "sonner"
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { errorMessage } from "@/lib/baseforge"
import { copyLink } from "@/lib/copy-link"
import { duplicatePage } from "@/lib/copy-pages"
import { useDatabaseIds } from "@/lib/databases"
import { setFavorite, useFavorites } from "@/lib/favorites"
import { askToMove } from "@/lib/moving-page"
import type { Page } from "@/lib/page-tree"
import { updatePage } from "@/lib/pages"

/** Ekspor satu halaman, atau semuanya, dengan pemberitahuan kemajuannya. */
export async function runExport(pageId?: string) {
  const id = toast.loading("Preparing export…")
  try {
    // Editor hanya dimuat saat dibutuhkan, karena ukurannya besar.
    const { exportPages } = await import("@/lib/export")
    const { name, failed } = await exportPages(pageId)
    if (failed.length === 0) {
      toast.success(`“${name}” downloaded.`, { id })
      return
    }
    toast.warning(`“${name}” downloaded, but some files couldn’t be fetched.`, {
      id,
      description: failed.join(", "),
      duration: Infinity,
      closeButton: true,
    })
  } catch (error) {
    toast.error(errorMessage(error), { id })
  }
}

/** Isi menu "…" sebuah halaman, di sidebar maupun di atas halamannya. */
export function PageActions({ page }: { page: Page }) {
  const pageId = page.id
  const navigate = useNavigate()
  const favorite = useFavorites().includes(pageId)
  const databases = useDatabaseIds()
  const isRow = page.parent !== null && databases.has(page.parent)

  const duplicate = async () => {
    const id = toast.loading("Duplicating page…")
    try {
      const copy = await duplicatePage(pageId)
      toast.success("Page duplicated.", { id })
      await navigate({ to: "/p/$pageId", params: { pageId: copy } })
    } catch (error) {
      toast.error(errorMessage(error), { id })
    }
  }

  const toggleTemplate = async () => {
    const template = !page.template
    if (!(await updatePage(pageId, { template }))) return
    toast.success(
      template
        ? isRow
          ? "This row is now a template. Use it from the arrow next to “New row”."
          : "This page is now under “Templates”."
        : isRow
          ? "This template is a regular row again."
          : "This page is no longer a template."
    )
  }

  return (
    <>
      <DropdownMenuItem onClick={() => void setFavorite(pageId, !favorite)}>
        {favorite ? <StarOffIcon /> : <StarIcon />}
        {favorite ? "Remove from Favorites" : "Add to Favorites"}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void copyLink(pageId)}>
        <LinkIcon />
        Copy link
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => void duplicate()}>
        <CopyIcon />
        Duplicate
      </DropdownMenuItem>
      {/* Baris milik tabelnya, dan tabel mengikuti halaman tempatnya. */}
      {!isRow && !databases.has(pageId) && (
        <DropdownMenuItem onClick={() => askToMove(pageId)}>
          <CornerUpRightIcon />
          Move to…
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => void toggleTemplate()}>
        <LayoutTemplateIcon />
        {page.template ? "Stop using as template" : "Turn into template"}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onClick={() => void updatePage(pageId, { locked: !page.locked })}
      >
        {page.locked ? <LockOpenIcon /> : <LockIcon />}
        {page.locked ? "Unlock page" : "Lock page"}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void runExport(pageId)}>
        <DownloadIcon />
        Export
      </DropdownMenuItem>
    </>
  )
}
