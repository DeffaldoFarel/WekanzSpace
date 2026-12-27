/** Bagian sel yang menerima fokus, di setiap jenis sel. */
const CELL = "[data-cell]"
/** Kotak isian sel yang sedang diketik. */
export const TYPING = "input[type=text], textarea"

const STEPS: Record<string, [rows: number, columns: number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  Home: [0, -Infinity],
  End: [0, Infinity],
}

/**
 * Klik kedua dari klik dua kali tidak menutup isian yang baru dibuka klik
 * pertamanya. Dipasang di sekeliling sel, sebelum kliknya sampai ke selnya.
 */
export function keepOpened(event: React.MouseEvent) {
  const cell = (event.target as Element).closest(CELL)
  if (event.detail < 2 || cell?.getAttribute("aria-expanded") !== "true") return
  event.preventDefault()
  event.stopPropagation()
}

/**
 * Baris berikutnya di tabel lain yang tepat di atas atau di bawahnya, bila
 * kelompoknya masing-masing menjadi tabel sendiri.
 */
function rowBeyond(row: HTMLTableRowElement, step: number) {
  const own = row.closest("tbody")
  const bodies = [
    ...(row
      .closest("[data-tables]")
      ?.querySelectorAll<HTMLTableSectionElement>("tbody") ?? []),
  ]
  const left = own?.getBoundingClientRect().left
  for (let at = bodies.indexOf(own!) + step; bodies[at]; at += step) {
    if (bodies[at].getBoundingClientRect().left !== left) continue
    const rows = [...bodies[at].rows].filter(
      (other) => !other.hasAttribute("data-group") && other.querySelector(CELL)
    )
    if (rows.length > 0) return step > 0 ? rows[0] : rows.at(-1)
  }
}

/**
 * Papan ketik di dalam `<tbody>`: panah berpindah sel. Enter membuka sel sudah
 * ditangani selnya sendiri, karena selnya berupa tombol.
 */
export function moveInGrid(event: React.KeyboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement
  const { key, shiftKey } = event
  // Isi menu sebuah sel ada di luar tabel, tetapi ketikannya tetap sampai sini.
  if (event.defaultPrevented || !event.currentTarget.contains(target)) return
  if (event.nativeEvent.isComposing) return
  if (event.ctrlKey || event.metaKey || event.altKey) return

  const typing = target.matches(TYPING)
  const cell = target.closest("td")
  const row = cell?.closest("tr")
  if (!cell || !row || !(typing || target.closest(CELL))) return

  if (key === "Enter" && target.matches("[role=checkbox], [role=switch]")) {
    event.preventDefault()
    target.click()
    return
  }
  // Selama mengetik, panah milik kotak isiannya; Tab pindah ke sel sebelah.
  const step = typing
    ? key === "Tab" && ([0, shiftKey ? -1 : 1] as const)
    : !shiftKey && STEPS[key]
  if (!step) return
  const { rows } = row.parentElement as HTMLTableSectionElement
  let at = row.sectionRowIndex + step[0]
  // Judul kelompok bukan baris; dibuka dan dilipat lewat Tab.
  while (step[0] && rows[at]?.hasAttribute("data-group")) at += step[0]
  const beside = step[0] ? (rows[at] ?? rowBeyond(row, step[0])) : rows[at]
  const { cells } = beside ?? { cells: [] }
  const index = Math.max(
    0,
    Math.min(cells.length - 1, cell.cellIndex + step[1])
  )
  // Sel paling kanan kosong, jadi mundur sampai ada yang bisa disorot.
  const next = [...cells]
    .slice(0, index + 1)
    .reverse()
    .find((td) => td.querySelector(CELL))
  // Dari sel terakhir, Tab keluar dari tabel seperti biasa.
  if (typing && (!next || (step[1] > 0 && next.cellIndex <= cell.cellIndex))) {
    return
  }
  event.preventDefault()
  next?.querySelector<HTMLElement>(CELL)?.focus()
}
