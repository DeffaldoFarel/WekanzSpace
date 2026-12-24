import { FILE_SCHEME } from "./blocks"

/** Sampul siap pakai. Kuncinya disimpan di halaman sebagai "warna:<kunci>". */
export const COVERS = {
  fajar: { label: "Fajar", css: "linear-gradient(120deg, #fde2c8, #f7b5b0)" },
  senja: { label: "Senja", css: "linear-gradient(120deg, #f6a36b, #8b5a9e)" },
  laut: { label: "Laut", css: "linear-gradient(120deg, #9fd8e8, #2f6f9f)" },
  hutan: { label: "Hutan", css: "linear-gradient(120deg, #c5dfb0, #3f7a5a)" },
  lavender: {
    label: "Lavender",
    css: "linear-gradient(120deg, #e3dcf5, #a596d4)",
  },
  pasir: { label: "Pasir", css: "linear-gradient(120deg, #efe6d5, #c9b18c)" },
  kabut: { label: "Kabut", css: "linear-gradient(120deg, #e4e7eb, #a3acb8)" },
  malam: { label: "Malam", css: "linear-gradient(120deg, #3d4a6b, #14182a)" },
} as const

const PREFIX = "warna:"
export const coverKey = (name: string) => PREFIX + name

/** Latar CSS untuk sampul siap pakai, atau undefined bila berupa file. */
export const coverColor = (cover: string): string | undefined =>
  COVERS[cover.slice(PREFIX.length) as keyof typeof COVERS]?.css

export const isCoverFile = (
  cover: string | null | undefined
): cover is string => Boolean(cover?.startsWith(FILE_SCHEME))

export const COVER_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]
