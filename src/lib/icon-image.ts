import { COVER_TYPES } from "./covers"

export const ICON_TYPES = [...COVER_TYPES, "image/svg+xml"]
/** Ikon terbesar tampil 48px; sisanya untuk layar yang rapat. */
const SIZE = 192

/**
 * Gambar yang dikecilkan supaya daftar halaman tidak memuat foto besar. SVG
 * ikut menjadi gambar biasa, karena bisa berisi skrip.
 */
export async function iconImage(file: File): Promise<File> {
  if (!ICON_TYPES.includes(file.type)) {
    throw new Error("Choose a PNG, JPG, WebP, GIF, AVIF, or SVG image.")
  }
  // GIF kecil dibiarkan, supaya tetap bergerak.
  if (file.type === "image/gif" && file.size < 300_000) return file
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => {
      throw new Error("This image can’t be read.")
    })
    // SVG tanpa ukuran dianggap persegi.
    const width = image.naturalWidth || SIZE
    const height = image.naturalHeight || SIZE
    const vector = file.type === "image/svg+xml"
    const scale = SIZE / Math.max(width, height)
    const ratio = vector ? scale : Math.min(1, scale)
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(width * ratio))
    canvas.height = Math.max(1, Math.round(height * ratio))
    const context = canvas.getContext("2d")!
    context.imageSmoothingQuality = "high"
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/png")
    )
    if (!blob) throw new Error("This image can’t be read.")
    const name = file.name.replace(/\.[^.]*$/, "") || "icon"
    return new File([blob], `${name}.png`, { type: "image/png" })
  } finally {
    URL.revokeObjectURL(url)
  }
}
