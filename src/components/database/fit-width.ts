import { formatValue, getValue, type Column, type Row } from "@/lib/table"

const MAX = 600
/** Tulisan terpanjang dari baris yang tidak sedang digambar. */
const SAMPLES = 20

/** Lebar yang memuat judul dan isi kolomnya tanpa terpotong. */
export function fitWidth(area: Element, column: Column, rows: Row[]): number {
  const box = document.createElement("div")
  box.className = "invisible fixed top-0 left-0 w-max text-sm"
  box.inert = true
  const id = CSS.escape(column.id)
  const cells = area.querySelectorAll(
    `th[data-column="${id}"], td[data-column="${id}"]`
  )
  for (const cell of cells) {
    const copy = document.createElement("div")
    copy.append(...[...cell.children].map((child) => child.cloneNode(true)))
    // Pengenal dan namanya hanya milik yang asli.
    for (const child of copy.querySelectorAll("[id]"))
      child.removeAttribute("id")
    box.append(copy)
  }
  const texts = rows.map((row) => formatValue(column, getValue(row, column)))
  for (const text of texts
    .sort((a, b) => b.length - a.length)
    .slice(0, SAMPLES)) {
    const line = document.createElement("div")
    line.className = "px-2 whitespace-nowrap"
    if (column.type === "title") line.classList.add("font-medium")
    line.textContent = text
    box.append(line)
  }
  area.append(box)
  const width = Math.ceil(box.getBoundingClientRect().width) + 2
  box.remove()
  return Math.min(MAX, width)
}
