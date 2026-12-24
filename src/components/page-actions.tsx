import { useNavigate } from "@tanstack/react-router"
import { CopyIcon, DownloadIcon, StarIcon, StarOffIcon } from "lucide-react"
import { toast } from "sonner"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { errorMessage } from "@/lib/baseforge"
import { duplicatePage } from "@/lib/copy-pages"
import { setFavorite, useFavorites } from "@/lib/favorites"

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
export function PageActions({ pageId }: { pageId: string }) {
  const navigate = useNavigate()
  const favorite = useFavorites().includes(pageId)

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

  return (
    <>
      <DropdownMenuItem onClick={() => void setFavorite(pageId, !favorite)}>
        {favorite ? <StarOffIcon /> : <StarIcon />}
        {favorite ? "Hapus dari favorit" : "Tambah ke favorit"}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void duplicate()}>
        <CopyIcon />
        Duplikat
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void runExport(pageId)}>
        <DownloadIcon />
        Ekspor
      </DropdownMenuItem>
    </>
  )
}
