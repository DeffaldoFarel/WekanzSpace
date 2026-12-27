import { useEffect, useEffectEvent, useLayoutEffect, useState } from "react"

// Tabel yang panjang hanya menggambar baris di sekitar layar. Sisanya diganti
// satu baris kosong per potongan, setinggi baris-baris aslinya.

export const CHUNK = 25
/** Tabel yang lebih pendek dari ini digambar seluruhnya. */
const LONG = 120
/** Sejauh ini di luar layar barisnya sudah digambar. */
const AHEAD = 800
/** Tinggi baris yang belum pernah digambar. */
const ROW = 37

type Drawn = {
  near: ReadonlySet<string>
  heights: ReadonlyMap<string, number>
}

const chunkOf = (element: Element | null | undefined) => {
  let row = element?.closest("tr") ?? null
  while (row && !row.dataset.chunk) {
    row = row.previousElementSibling as HTMLTableRowElement | null
  }
  return row?.dataset.chunk
}

/** Potongan yang perlu digambar, menurut letaknya sekarang. */
function look(body: HTMLElement, { near, heights }: Drawn): Drawn {
  const marks = [
    ...body.querySelectorAll<HTMLTableRowElement>("tr[data-chunk]"),
  ]
  // Yang sedang dipakai tidak boleh lenyap, juga tetangganya: panah pindah ke
  // sana walau halamannya sudah digulir jauh.
  const used = new Set(
    [
      body.contains(document.activeElement) ? document.activeElement : null,
      ...body.querySelectorAll("[data-dragging], [aria-expanded=true]"),
    ].flatMap((element) => chunkOf(element) ?? [])
  )
  const measured = new Map(heights)
  const next = new Set<string>()
  marks.forEach((mark, index) => {
    const id = mark.dataset.chunk!
    const { top } = mark.getBoundingClientRect()
    let last: Element = mark
    for (let step = 1; step < CHUNK; step++) {
      const row = last.nextElementSibling as HTMLElement | null
      if (!row || row.dataset.chunk || "rest" in mark.dataset) break
      last = row
    }
    const { bottom } = last.getBoundingClientRect()
    if (!("rest" in mark.dataset)) measured.set(id, bottom - top)
    // Batas keluarnya lebih jauh, supaya tidak berganti bolak-balik.
    const reach = near.has(id) ? AHEAD * 1.5 : AHEAD
    if (
      (bottom > -reach && top < window.innerHeight + reach) ||
      [index - 1, index, index + 1].some((at) =>
        used.has(marks[at]?.dataset.chunk ?? "")
      )
    ) {
      next.add(id)
    }
  })
  return { near: next, heights: measured }
}

/** Yang digambar dari `count` baris di dalam `body`. */
export function useRowWindow(
  body: React.RefObject<HTMLElement | null>,
  count: number
) {
  const [drawn, setDrawn] = useState<Drawn>({
    near: new Set(),
    heights: new Map(),
  })
  const isLong = count > LONG
  const update = useEffectEvent(() => {
    if (!isLong || !body.current) return
    const next = look(body.current, drawn)
    const isSame =
      next.near.size === drawn.near.size &&
      [...next.near].every((id) => drawn.near.has(id))
    if (!isSame) setDrawn(next)
  })
  // Setelah tiap gambar ulang: barisnya bisa bertambah, disaring, atau dilipat.
  // Letaknya baru diketahui setelah digambar, dan harus benar sebelum terlihat.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useLayoutEffect(() => update())
  useEffect(() => {
    if (!isLong) return
    let frame = 0
    const later = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => update())
    }
    const options = { capture: true, passive: true }
    document.addEventListener("scroll", later, options)
    document.addEventListener("focusin", later)
    window.addEventListener("resize", later)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener("scroll", later, options)
      document.removeEventListener("focusin", later)
      window.removeEventListener("resize", later)
    }
  }, [isLong])
  return {
    isLong,
    isNear: (id: string) => !isLong || drawn.near.has(id),
    heightOf: (id: string, rows: number) => drawn.heights.get(id) ?? rows * ROW,
  }
}
