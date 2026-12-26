import type Katex from "katex"
import type { KatexOptions } from "katex"

// Dipakai paket rumus matematika sebagai pengganti "katex" (lihat alias di
// vite.config.ts). Perpustakaannya besar, jadi baru diunduh saat ada rumus.

let katex: typeof Katex | undefined
let loading: Promise<typeof Katex> | undefined
const load = () =>
  (loading ??= import("katex/dist/katex.mjs").then(
    ({ default: loaded }) => (katex = loaded),
    (error: unknown) => {
      loading = undefined
      throw error
    }
  ))

const TAG = "pending-math"

/** Menampilkan tulisan rumusnya, lalu menggantinya begitu bisa digambar. */
class PendingMath extends HTMLElement {
  connectedCallback() {
    const source = this.textContent
    const displayMode = this.hasAttribute("display")
    load().then(
      (loaded) => {
        this.innerHTML = loaded.renderToString(source, {
          throwOnError: false,
          displayMode,
        })
      },
      // Sedang offline: tulisannya tetap terbaca.
      () => {}
    )
  }
}
customElements.define(TAG, PendingMath)

const escaped = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;")

function renderToString(source: string, options: KatexOptions = {}): string {
  if (katex) return katex.renderToString(source, options)
  void load().catch(() => {})
  const text = escaped(source)
  // Untuk disalin atau diekspor; dibaca kembali dari anotasinya.
  return options.output === "mathml"
    ? `<math><semantics><mtext>${text}</mtext><annotation encoding="application/x-tex">${text}</annotation></semantics></math>`
    : `<${TAG}${options.displayMode ? " display" : ""}>${text}</${TAG}>`
}

/** Sebelum dimuat, tidak ada yang bisa salah tulis. */
class NotLoaded extends Error {}

export default {
  renderToString,
  get ParseError() {
    return katex?.ParseError ?? NotLoaded
  },
}
