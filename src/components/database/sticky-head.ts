/**
 * Judul kolom ikut turun saat halamannya digulir. `sticky` tidak bisa, karena
 * tabelnya sendiri bisa digulir ke samping. Gerakannya ada di index.css; di
 * sini hanya jaraknya: dari mana mulai, dan sejauh apa.
 */
export const stickyHead = (table: HTMLTableElement | null) => {
  const frame = table?.closest<HTMLElement>("[data-tables]")
  const head = table?.tHead
  if (!table || !frame || !head) return
  const observer = new ResizeObserver(() => {
    const area = frame.getBoundingClientRect()
    const box = table.getBoundingClientRect()
    // Judul di atas kelompok berjajar ada di tabelnya sendiri.
    const end = table.tBodies.length > 0 ? box.bottom : area.bottom
    const travel = Math.max(0, end - box.top - head.offsetHeight)
    table.style.setProperty("--head-from", `${box.top - area.top}px`)
    table.style.setProperty("--head-travel", `${travel}px`)
  })
  observer.observe(table)
  observer.observe(frame)
  return () => observer.disconnect()
}
