import { queryOptions } from "@tanstack/react-query"
import { FILE_SCHEME, fileName } from "./file-ref"

/**
 * Ikon halaman disimpan sebagai satu teks: emojinya langsung,
 * `icon:<nama>` atau `icon:<nama>:<warna>` untuk ikon garis, atau alamat file
 * untuk gambar yang diunggah.
 */
const PREFIX = "icon:"

export const ICON_COLORS = {
  default: "text-foreground",
  gray: "text-neutral-500 dark:text-neutral-400",
  red: "text-red-600 dark:text-red-400",
  orange: "text-orange-600 dark:text-orange-400",
  yellow: "text-yellow-600 dark:text-yellow-400",
  green: "text-green-600 dark:text-green-400",
  blue: "text-blue-600 dark:text-blue-400",
  purple: "text-purple-600 dark:text-purple-400",
  pink: "text-pink-600 dark:text-pink-400",
} as const
export type IconColor = keyof typeof ICON_COLORS

export type ParsedIcon =
  | { kind: "emoji"; emoji: string }
  | { kind: "icon"; name: string; color: IconColor }
  | { kind: "image"; url: string }

export const iconKey = (name: string, color: IconColor) =>
  PREFIX + name + (color === "default" ? "" : `:${color}`)

export function parseIcon(icon: string): ParsedIcon {
  if (icon.startsWith(FILE_SCHEME)) return { kind: "image", url: icon }
  if (!icon.startsWith(PREFIX)) return { kind: "emoji", emoji: icon }
  const [name, color = ""] = icon.slice(PREFIX.length).split(":")
  return {
    kind: "icon",
    name,
    color: Object.hasOwn(ICON_COLORS, color) ? (color as IconColor) : "default",
  }
}

/** Untuk tempat yang hanya bisa menampilkan teks; kosong bila bukan emoji. */
export function iconText(icon: string | null | undefined): string {
  const parsed = icon ? parseIcon(icon) : null
  return parsed?.kind === "emoji" ? parsed.emoji : ""
}

/** Nama ikon untuk pembaca layar. */
export function iconLabel(icon: string): string {
  const parsed = parseIcon(icon)
  if (parsed.kind === "emoji") return parsed.emoji
  return parsed.kind === "icon"
    ? parsed.name.replaceAll("-", " ")
    : fileName(parsed.url)
}

/** Ikon garis dimuat sekali, saat pertama kali ada yang perlu ditampilkan. */
export const iconSetQuery = queryOptions({
  queryKey: ["icon-set"],
  queryFn: () => import("./icon-set"),
  staleTime: Infinity,
  gcTime: Infinity,
  structuralSharing: false,
})

type Group<T> = { label: string; icons: T[] }

/** Ikon yang semua kata pencariannya cocok. */
export function searchIcons<T extends readonly [string, unknown, string]>(
  groups: Group<T>[],
  query: string
): T[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  return groups.flatMap(({ label, icons }) =>
    icons.filter(([name, , words]) => {
      const all = `${name.replaceAll("-", " ")} ${words} ${label.toLowerCase()}`
      return terms.every((term) =>
        all.split(" ").some((word) => word.startsWith(term))
      )
    })
  )
}
