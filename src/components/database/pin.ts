import type { CSSProperties } from "react"
import { cn } from "@/lib/utils"

/** Ruang kosong di kiri tabel untuk pegangan baris, dalam piksel. */
export const GRIP = 20
/** Lebar kolom centang. */
export const GUTTER = 28

/**
 * Lapisan warna sel, dari atas: pilihan sel, sorotan barisnya, lalu warna
 * otomatis.
 */
export const cellLayers =
  "bg-[linear-gradient(var(--pick,transparent),var(--pick,transparent)),linear-gradient(var(--row,transparent),var(--row,transparent)),linear-gradient(var(--tint,transparent),var(--tint,transparent))]"

const coversGrip =
  "before:absolute before:inset-y-0 before:-left-5 before:w-5 before:bg-background"

export type Pin = { className?: string; style?: CSSProperties }

/**
 * Sel yang tetap di tempatnya saat tabel digulir ke samping. `left` dihitung
 * dari tepi tabelnya; ruang pegangan sudah termasuk jarak wadahnya.
 */
export const pinned = (
  left: number,
  last: boolean,
  /** Tanpa kolom centang, ruang pegangan di kirinya ditutupi sel ini. */
  first = false
): Pin => ({
  style: { left },
  className: cn(
    // Tidak tembus pandang, karena sel lain lewat di bawahnya.
    "sticky z-5 bg-background",
    cellLayers,
    first && coversGrip,
    last && "pin-edge border-r-ring/60"
  ),
})

/** Kolom centang ikut diam, dan menutupi ruang pegangan di kirinya. */
export const pinnedGutter: Pin = {
  style: { left: 0 },
  className: cn("sticky z-5 bg-background", coversGrip),
}
