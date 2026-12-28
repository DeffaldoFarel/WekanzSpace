import { useEffect } from "react"
import { useRouter } from "@tanstack/react-router"

/**
 * Di ponsel tombol Kembali menutup yang sedang terbuka, bukan pindah halaman.
 *
 * Chrome di Android memberi tahu lewat CloseWatcher, juga saat tidak ada
 * halaman sebelumnya. Browser lain hanya bisa menahan perpindahannya, dan
 * aplikasi Android bertanya dulu lewat `appback` (MainActivity.kt).
 */
type Layer = { isOpen: () => boolean; close: () => void }

/** Belum ada di tipe bawaan TypeScript. */
type Watcher = EventTarget & { destroy: () => void }
const { CloseWatcher } = globalThis as unknown as {
  CloseWatcher?: new () => Watcher
}

const touch = window.matchMedia("(pointer: coarse)")
/** Yang paling akhir dibuka ada di ujung. */
const layers: Layer[] = []
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

function add(layer: Layer) {
  if (!touch.matches) return
  let watcher: Watcher | undefined
  const watch = () => {
    if (!CloseWatcher) return
    watcher = new CloseWatcher()
    watcher.addEventListener("close", () => {
      if (layer.isOpen()) layer.close()
      // Bisa tetap terbuka, misalnya karena bertanya dulu.
      setTimeout(() => layers.includes(layer) && watch())
    })
  }
  layers.push(layer)
  watch()
  changed()
  return () => {
    layers.splice(layers.indexOf(layer), 1)
    watcher?.destroy()
    changed()
  }
}

let escapedAt = -Infinity
window.addEventListener(
  "keydown",
  (event) => {
    if (event.isTrusted && event.key === "Escape") escapedAt = event.timeStamp
  },
  true
)

/** Tutup menu atau dialognya seperti Escape, dari dalamnya sendiri. */
export function closeLayer(element: HTMLElement) {
  // Dari dalam menunya, supaya dialog di sekitarnya tidak ikut menutup.
  const inner = element.dataset.slot
    ? element
    : (element.querySelector("[data-slot]") ?? element)
  inner.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    })
  )
}

/** Dipasang sebagai `ref` menu dan dialog, yang sudah tertutup oleh Escape. */
export const closesOnBack = (element: HTMLElement | null) => {
  if (!element) return
  return add({
    // Selama animasi keluarnya, elemennya masih ada.
    isOpen: () => element.hasAttribute("data-open"),
    close: () => {
      // Escape dari papan ketik juga sampai ke CloseWatcher.
      if (performance.now() - escapedAt < 200) return
      closeLayer(element)
    },
  })
}

/** Untuk yang bukan menu atau dialog, selama `open`. */
export function useClosesOnBack(open: boolean, close: () => void) {
  useEffect(
    () => (open ? add({ isOpen: () => true, close }) : undefined),
    [open, close]
  )
}

/** Tutup yang paling atas, bila ada yang terbuka. */
function closeTop() {
  const top = layers.findLast((layer) => layer.isOpen())
  top?.close()
  return top !== undefined
}

/** Dipasang sekali, di kerangka aplikasinya. */
export function useBackButton() {
  const { history } = useRouter()
  useEffect(() => {
    let release: (() => void) | undefined
    const update = () => {
      if (layers.length === 0) {
        release?.()
        release = undefined
        return
      }
      release ??= history.block({
        enableBeforeUnload: false,
        blockerFn: ({ action }) => action === "BACK" && closeTop(),
      })
    }
    const onAppBack = (event: Event) => {
      if (closeTop()) event.preventDefault()
    }
    listeners.add(update)
    window.addEventListener("appback", onAppBack)
    update()
    return () => {
      window.removeEventListener("appback", onAppBack)
      listeners.delete(update)
      release?.()
    }
  }, [history])
}
