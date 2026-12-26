import type { Column, Value } from "@/lib/table"

/**
 * Tulisan samar di atas sel yang kosong, di luar tabel. Pembungkusnya perlu
 * `group/value relative`, dan isinya dibaca dari nama selnya sendiri.
 */
export function EmptyHint({
  column,
  value,
  children,
}: {
  column: Column
  value: Value
  children: string
}) {
  // Kotak centang dan bintang selalu terlihat.
  if (column.type === "button" || column.type === "checkbox") return null
  if (column.error) return null
  if (["rating", "slider"].includes(column.format?.style ?? "")) return null
  const blank =
    value === null || value === "" || (Array.isArray(value) && !value[0])
  if (!blank) return null
  return (
    // Hilang begitu selnya berubah menjadi kotak isian.
    <span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-sm text-muted-foreground group-has-[input:not([type=file]),textarea]/value:hidden"
    >
      {children}
    </span>
  )
}
