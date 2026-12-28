/**
 * Aplikasi Android membuka website ini di WebView, yang tidak bisa menyimpan
 * file, mewarnai bilah statusnya, atau menerima pemberitahuan sendiri. Pesannya
 * diterima PageMessages.kt.
 */
type NativeApp = EventTarget & {
  postMessage: (message: string | ArrayBuffer) => void
}
const app = (globalThis as unknown as { WekanzApp?: NativeApp }).WekanzApp

export const inNativeApp = app !== undefined

export const tellApp = (message: { type: string } & Record<string, unknown>) =>
  app?.postMessage(JSON.stringify(message))

/** Simpan ke Downloads, atau buka dengan aplikasi lain. */
export async function sendFile(name: string, blob: Blob, open = false) {
  const data = await blob.arrayBuffer()
  // Isinya harus tepat sesudah keterangannya.
  tellApp({ type: "file", name, mime: blob.type, open })
  app?.postMessage(data)
}

export const setBarColor = (color: string) => tellApp({ type: "color", color })

/** Pengguna mungkin sedang membaca permintaan izinnya. */
const ANSWER_MS = 60_000

/** Kirim pesan dan tunggu jawabannya, yang jenisnya sama. */
export function askApp(type: string): Promise<Record<string, string>> {
  return new Promise((resolve) => {
    const finish = (answer: Record<string, string>) => {
      clearTimeout(timer)
      app?.removeEventListener("message", onMessage)
      resolve(answer)
    }
    const onMessage = (event: Event) => {
      const answer = JSON.parse((event as MessageEvent<string>).data)
      if (answer.type === type) finish(answer)
    }
    const timer = setTimeout(() => finish({ error: "failed" }), ANSWER_MS)
    app?.addEventListener("message", onMessage)
    tellApp({ type })
  })
}
