import { useNavigate } from "@tanstack/react-router"
import {
  CopyIcon,
  DownloadIcon,
  LayoutTemplateIcon,
  LinkIcon,
  LockIcon,
  LockOpenIcon,
  StarIcon,
  StarOffIcon,
} from "lucide-react"
import { toast } from "sonner"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { errorMessage } from "@/lib/baseforge"
import { copyLink } from "@/lib/copy-link"
import { duplicatePage } from "@/lib/copy-pages"
import { useDatabaseIds } from "@/lib/databases"
import { setFavorite, useFavorites } from "@/lib/favorites"
import type { Page } from "@/lib/page-tree"
import { updatePage } from "@/lib/pages"

/** Ekspor satu halaman, atau semuanya, dengan pemberitahuan kemajuannya. */
export async function runExport(pageId?: string) {
  const id = toast.loading("Menyiapkan ekspor…")
  try {
    // Editor hanya dimuat saat dibutuhkan, karena ukurannya besar.
    const { exportPages } = await import("@/lib/export")
    const { name, failed } = await exportPages(pageId)
    if (failed.length === 0) {
      toast.success(`“${name}” diunduh.`, { id })
      return
    }
    toast.warning(`“${name}” diunduh, tetapi ada file yang gagal diambil.`, {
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
    const id = toast.loading("Menduplikat halaman…")
    try {
      const copy = await duplicatePage(pageId)
      toast.success("Halaman diduplikat.", { id })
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
          ? "Baris ini sekarang template. Pakai lewat panah di samping “Baris baru”."
          : "Halaman ini sekarang ada di “Dari template”."
        : isRow
          ? "Template ini kembali menjadi baris biasa."
          : "Halaman ini bukan template lagi."
    )
  }

  return (
    <>
      <DropdownMenuItem onClick={() => void setFavorite(pageId, !favorite)}>
        {favorite ? <StarOffIcon /> : <StarIcon />}
        {favorite ? "Hapus dari favorit" : "Tambah ke favorit"}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void copyLink(pageId)}>
        <LinkIcon />
        Salin tautan
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void duplicate()}>
        <CopyIcon />
        Duplikat
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void toggleTemplate()}>
        <LayoutTemplateIcon />
        {page.template ? "Berhenti jadi template" : "Jadikan template"}
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => void updatePage(pageId, { locked: !page.locked })}
      >
        {page.locked ? <LockOpenIcon /> : <LockIcon />}
        {page.locked ? "Buka kunci halaman" : "Kunci halaman"}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void runExport(pageId)}>
        <DownloadIcon />
        Ekspor
      </DropdownMenuItem>
    </>
  )
}
