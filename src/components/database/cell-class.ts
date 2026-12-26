import type { OptionColor } from "@/lib/table"
import { cn } from "@/lib/utils"

const focusClass =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
export const cellClass = `flex h-9 w-full items-center px-2 text-left text-sm ${focusClass}`
/** Sel yang tidak bisa diubah, tetapi tetap bisa dilewati dengan panah. */
export const readOnlyClass = `flex min-h-9 items-center px-2 text-sm ${focusClass}`

/**
 * Isi sel bisa memakai beberapa baris tulisan: `lines` paling banyak sekian,
 * atau 0 untuk semuanya. Di tabel, selnya setinggi barisnya.
 */
export const boxLines = (lines: number) =>
  lines === 1 ? "" : "h-full min-h-9 items-start py-2"
export const textLines = (lines: number) =>
  cn(
    lines === 1 ? "truncate" : "min-w-0 break-words whitespace-pre-wrap",
    lines === 2 && "line-clamp-2",
    lines === 4 && "line-clamp-4"
  )
/** Untuk deretan pilihan, yang tingginya lebih dari satu baris tulisan. */
export const tagLines = (lines: number) =>
  lines === 1
    ? "overflow-hidden"
    : cn(
        "h-full min-h-9 flex-wrap content-start py-1.5",
        lines === 2 && "max-h-15 overflow-hidden",
        lines === 4 && "max-h-28 overflow-hidden"
      )

/** Tombol di dalam kartu ringkasan (`group/card`). */
export const cardAction =
  "opacity-0 group-focus-within/card:opacity-100 group-hover/card:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100"

/** Warna otomatis baris dan sel, lebih pucat dari label pilihannya. */
export const tintColors: Record<OptionColor, string> = {
  gray: "[--tint:var(--color-neutral-200)] dark:[--tint:var(--color-neutral-800)]",
  blue: "[--tint:var(--color-blue-100)] dark:[--tint:var(--color-blue-950)]",
  green: "[--tint:var(--color-green-100)] dark:[--tint:var(--color-green-950)]",
  yellow:
    "[--tint:var(--color-yellow-100)] dark:[--tint:var(--color-yellow-950)]",
  red: "[--tint:var(--color-red-100)] dark:[--tint:var(--color-red-950)]",
  purple:
    "[--tint:var(--color-purple-100)] dark:[--tint:var(--color-purple-950)]",
  orange:
    "[--tint:var(--color-orange-100)] dark:[--tint:var(--color-orange-950)]",
  pink: "[--tint:var(--color-pink-100)] dark:[--tint:var(--color-pink-950)]",
}

/** Warna penuh untuk batang, cincin, dan penggeser. */
export const barColors: Record<OptionColor, string> = {
  gray: "[--bar:var(--color-neutral-500)]",
  blue: "[--bar:var(--color-blue-500)]",
  green: "[--bar:var(--color-green-500)]",
  yellow: "[--bar:var(--color-yellow-500)]",
  red: "[--bar:var(--color-red-500)]",
  purple: "[--bar:var(--color-purple-500)]",
  orange: "[--bar:var(--color-orange-500)]",
  pink: "[--bar:var(--color-pink-500)]",
}

export const colorName = (color: OptionColor) =>
  color[0].toUpperCase() + color.slice(1)

export const optionColors: Record<OptionColor, string> = {
  gray: "bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-100",
  blue: "bg-blue-100 text-blue-900 dark:bg-blue-900 dark:text-blue-100",
  green: "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100",
  yellow:
    "bg-yellow-100 text-yellow-900 dark:bg-yellow-900 dark:text-yellow-100",
  red: "bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100",
  purple:
    "bg-purple-100 text-purple-900 dark:bg-purple-900 dark:text-purple-100",
  orange:
    "bg-orange-100 text-orange-900 dark:bg-orange-900 dark:text-orange-100",
  pink: "bg-pink-100 text-pink-900 dark:bg-pink-900 dark:text-pink-100",
}
