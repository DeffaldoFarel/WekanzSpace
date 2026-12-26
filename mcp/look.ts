import { COVERS, coverKey } from "../src/lib/covers"
import {
  ICON_COLORS,
  iconKey,
  parseIcon,
  searchIcons,
  type IconColor,
} from "../src/lib/icons"
import type { Page } from "../src/lib/page-tree"
import { isEmoji } from "./values"
import { ToolError } from "./workspace"

// Ikon dan sampul halaman, dengan nama yang dikenal agen.

const MAX_SIMILAR = 12
const COVER_NAMES = Object.values(COVERS).map(({ label }) => label)
export const COVER_LIST = COVER_NAMES.join(", ")

/** "💡", "wallet", atau "wallet blue"; kosong untuk membuangnya. */
export async function readPageIcon(wanted: string): Promise<string | null> {
  const text = wanted.trim()
  if (!text) return null
  if (isEmoji(text)) return text
  const [name, color = "default", ...rest] = text
    .toLowerCase()
    .replace(/^icon:/, "")
    .split(/[\s:]+/)
  // Gambarnya ikut termuat, jadi hanya bila memang dibutuhkan.
  const { ICONS, ICON_GROUPS } = await import("../src/lib/icon-set")
  if (rest.length === 0 && ICONS.has(name)) {
    if (Object.hasOwn(ICON_COLORS, color)) {
      return iconKey(name, color as IconColor)
    }
    throw new ToolError(
      `There’s no icon color “${color}”. Colors: ${Object.keys(ICON_COLORS).join(", ")}`
    )
  }
  const similar = searchIcons<readonly [string, unknown, string]>(
    ICON_GROUPS,
    name.replaceAll("-", " ")
  )
  throw new ToolError(
    `There’s no icon “${text}”. Use one emoji, or the name of a line icon with a color, such as wallet blue.` +
      (similar.length > 0
        ? ` Similar: ${similar
            .slice(0, MAX_SIMILAR)
            .map(([found]) => found)
            .join(", ")}`
        : "")
  )
}

export function readCover(wanted: string): string | null {
  const name = wanted.trim().toLowerCase()
  if (!name) return null
  const found = Object.entries(COVERS).find(
    ([, { label }]) => label.toLowerCase() === name
  )
  if (found) return coverKey(found[0])
  throw new ToolError(
    `There’s no cover “${wanted}”. Covers: ${COVER_LIST}. For a picture, use add_file with use: cover.`
  )
}

/** Ikon yang bukan emoji, dan sampulnya; emojinya sudah ada di judul. */
export function lookOf({ icon, cover }: Pick<Page, "icon" | "cover">) {
  const parsed = icon ? parseIcon(icon) : undefined
  const shown =
    parsed?.kind === "icon"
      ? `icon ${parsed.name}${parsed.color === "default" ? "" : ` ${parsed.color}`}`
      : parsed?.kind === "image" && `icon ${parsed.url}`
  const known = Object.entries(COVERS).find(([key]) => coverKey(key) === cover)
  return [shown, cover && `cover ${known?.[1].label ?? cover}`]
}
