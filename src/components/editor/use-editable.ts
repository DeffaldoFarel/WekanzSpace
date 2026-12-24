import { useCallback, useSyncExternalStore } from "react"

type Source = {
  readonly isEditable: boolean
  onEditableChange: (callback: () => void) => () => void
}

/** Ikut berubah saat halaman dikunci atau dibuka kuncinya. */
export const useEditable = (editor: unknown) => {
  const source = editor as Source
  return useSyncExternalStore(
    useCallback((listener) => source.onEditableChange(listener), [source]),
    () => source.isEditable
  )
}
