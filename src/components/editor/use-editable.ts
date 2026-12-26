import { useCallback, useLayoutEffect, useSyncExternalStore } from "react"

type Source = {
  readonly isEditable: boolean
  readonly domElement?: Element | null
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

// Halaman yang hanya tulisannya dikunci: editornya tidak bisa diketik, tetapi
// kontrol, tombol, checklist, dan tabel di dalamnya tetap bisa dipakai.

const usable = new WeakSet<object>()
const listeners = new WeakMap<object, Set<() => void>>()

export const isUsable = (editor: unknown) =>
  (editor as Source).isEditable || usable.has(editor as object)

/** Bagian yang dipakai, bukan ditulis. Selalu benar bila bisa ditulis. */
export const useUsable = (editor: unknown) => {
  const editable = useEditable(editor)
  const used = useSyncExternalStore(
    useCallback(
      (listener) => {
        const key = editor as object
        const all = listeners.get(key) ?? new Set()
        listeners.set(key, all.add(listener))
        return () => void all.delete(listener)
      },
      [editor]
    ),
    () => usable.has(editor as object)
  )
  return editable || used
}

/** Dipanggil oleh yang menampilkan editornya. */
export function useProvideUsable(editor: unknown, value: boolean) {
  useLayoutEffect(() => {
    const key = editor as object
    if (value) usable.add(key)
    else usable.delete(key)
    listeners.get(key)?.forEach((listener) => listener())
    // Kotak checklist bukan komponen React, lihat check-list.ts.
    ;(editor as Source).domElement
      ?.querySelectorAll<HTMLInputElement>(
        "[data-content-type=checkListItem] input"
      )
      .forEach((box) => (box.disabled = !value))
  }, [editor, value])
}
