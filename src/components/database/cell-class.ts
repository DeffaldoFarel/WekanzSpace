import type { OptionColor } from "@/lib/table"

const focusClass =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
export const cellClass = `flex h-9 w-full items-center px-2 text-left text-sm ${focusClass}`
/** Sel yang tidak bisa diubah, tetapi tetap bisa dilewati dengan panah. */
export const readOnlyClass = `flex min-h-9 items-center px-2 text-sm ${focusClass}`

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
