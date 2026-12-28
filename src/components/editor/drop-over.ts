import { createExtension } from "@blocknote/core"

/**
 * Melepas blok yang diseret di atas tabel, bookmark, atau tombol. Blok itu
 * menahan semua kejadian di dalamnya, sehingga garis penandanya muncul tetapi
 * bloknya tidak pernah pindah. Di sini kejadiannya diteruskan ke editornya.
 */
export const dropOver = createExtension(({ editor }) => ({
  key: "dropOver",
  mount: ({ dom, signal }) => {
    /** Blok yang diseret di atas isi editor ini, yang belum diterima. */
    const isOurs = ({ target, dataTransfer, defaultPrevented }: DragEvent) =>
      !defaultPrevented &&
      editor.isEditable &&
      dataTransfer?.types.includes("blocknote/html") === true &&
      target instanceof Element &&
      // Kejadian terusannya sendiri, dan milik synced block di dalamnya.
      target !== dom &&
      target.closest(".bn-editor") === dom
    dom.addEventListener(
      "dragover",
      (event) => {
        if (isOurs(event)) event.preventDefault()
      },
      { signal }
    )
    dom.addEventListener(
      "drop",
      (event) => {
        if (!isOurs(event)) return
        const { clientX, clientY, altKey, ctrlKey, metaKey } = event
        const { dataTransfer } = event
        const again = new DragEvent("drop", {
          ...{ clientX, clientY, altKey, ctrlKey, metaKey, dataTransfer },
          cancelable: true,
        })
        dom.dispatchEvent(again)
        if (again.defaultPrevented) event.preventDefault()
      },
      { signal }
    )
  },
}))
