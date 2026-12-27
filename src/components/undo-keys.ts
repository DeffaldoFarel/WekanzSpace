import { useEffect } from "react"
import { toast } from "sonner"
import { errorMessage } from "@/lib/baseforge"
import { saveEverything } from "@/lib/documents"
import { redo, startUndo, undo } from "@/lib/undo"

/** Kotak yang tulisannya diurungkan oleh browser sendiri. */
const TYPED =
  "textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file], [type=color], [type=button])"

export const undoLast = () => attempt(undo)
export const redoLast = () => attempt(redo)
const attempt = (work: () => Promise<void>) =>
  void work().catch((error) => toast.error(errorMessage(error)))

/** Ctrl+Z dan Ctrl+Shift+Z di halaman ini, untuk tulisan dan tabelnya. */
export function useUndoKeys(page: string) {
  useEffect(() => {
    const stop = startUndo(saveEverything)
    const typed = new WeakSet<EventTarget>()

    /** Yang ditekan di sini bukan untuk halamannya. */
    const isOwn = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false
      if (target.closest("[role=alertdialog], [data-slot=dialog-content]")) {
        return true
      }
      if (target.matches(TYPED)) {
        // Kotak yang baru dibuka tidak punya apa pun untuk diurungkan.
        const { value } = target as HTMLInputElement
        return value !== "" || typed.has(target)
      }
      return target.isContentEditable && !target.closest(".bn-editor")
    }
    const take = (event: Event, work: () => void) => {
      event.preventDefault()
      event.stopPropagation()
      work()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const { ctrlKey, metaKey, shiftKey, altKey, isComposing } = event
      if (!(ctrlKey || metaKey) || altKey || isComposing) return
      const key = event.key.toLowerCase()
      const again = key === "y" ? ctrlKey && !shiftKey : shiftKey
      if ((key !== "z" && !(key === "y" && again)) || isOwn(event.target)) {
        return
      }
      take(event, again ? redoLast : undoLast)
    }
    // Dari menu klik kanan, atau keyboard di HP.
    const onBeforeInput = (event: InputEvent) => {
      const { inputType, target } = event
      if (!inputType.startsWith("history") || isOwn(target)) return
      take(event, inputType === "historyRedo" ? redoLast : undoLast)
    }
    const onInput = ({ target }: Event) => void (target && typed.add(target))
    const onLeave = ({ target }: Event) => void (target && typed.delete(target))

    const listen = { capture: true }
    document.addEventListener("keydown", onKeyDown, listen)
    document.addEventListener("beforeinput", onBeforeInput, listen)
    document.addEventListener("input", onInput, listen)
    document.addEventListener("focusout", onLeave, listen)
    return () => {
      stop()
      document.removeEventListener("keydown", onKeyDown, listen)
      document.removeEventListener("beforeinput", onBeforeInput, listen)
      document.removeEventListener("input", onInput, listen)
      document.removeEventListener("focusout", onLeave, listen)
    }
  }, [page])
}
