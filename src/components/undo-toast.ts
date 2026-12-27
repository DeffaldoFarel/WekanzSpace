import { toast, type ExternalToast } from "sonner"
import { errorMessage } from "@/lib/baseforge"
import { freshEdit, undoEdit } from "@/lib/undo"

/**
 * Pemberitahuan tentang tindakan yang baru saja selesai, dengan tombol Undo.
 * Panggil tepat setelahnya, sebelum menunggu yang lain. `instead` cara lain
 * mengurungkannya, bila riwayatnya sudah tidak bisa.
 */
export function toastUndo(
  message: string,
  {
    slot = "action",
    instead,
    success = false,
    ...options
  }: ExternalToast & {
    slot?: "action" | "cancel"
    instead?: () => unknown
    success?: boolean
  } = {}
) {
  const edit = freshEdit()
  const run = async () => {
    try {
      await (edit ? undoEdit(edit, instead) : instead?.())
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }
  const id = (success ? toast.success : toast)(message, {
    ...options,
    ...((edit || instead) && {
      [slot]: { label: "Undo", onClick: () => void run() },
    }),
  })
  // Setelah diurungkan dengan Ctrl+Z, tombolnya tidak ada gunanya lagi.
  if (edit) edit.onUndone = () => toast.dismiss(id)
}
