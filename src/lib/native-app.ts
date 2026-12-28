/**
 * Aplikasi Android membuka website ini di WebView, yang tidak bisa menyimpan
 * file atau mewarnai bilah statusnya sendiri. Pesannya diterima PageMessages.kt.
 */
const app = (
  globalThis as unknown as {
    WekanzApp?: { postMessage: (message: string | ArrayBuffer) => void }
  }
).WekanzApp

export const inNativeApp = app !== undefined

/** Simpan ke Downloads, atau buka dengan aplikasi lain. */
export async function sendFile(name: string, blob: Blob, open = false) {
  const data = await blob.arrayBuffer()
  // Isinya harus tepat sesudah keterangannya.
  app?.postMessage(
    JSON.stringify({ type: "file", name, mime: blob.type, open })
  )
  app?.postMessage(data)
}

export function setBarColor(color: string) {
  app?.postMessage(JSON.stringify({ type: "color", color }))
}
