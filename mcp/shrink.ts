// Mengecilkan gambar yang tidak tersimpan di BaseForge.

/** Gambar yang dibuka memakan 4 byte per titik, di server yang kecil. */
const MAX_MEGAPIXELS = 30

function megapixels(bytes: Buffer, mimeType: string) {
  if (mimeType === "image/png") {
    return (bytes.readUInt32BE(16) * bytes.readUInt32BE(20)) / 1e6
  }
  if (mimeType === "image/gif") {
    return (bytes.readUInt16LE(6) * bytes.readUInt16LE(8)) / 1e6
  }
  // Ukuran JPEG diperiksa oleh pembacanya sendiri.
  return 0
}

/**
 * Pembuat salinan JPEG yang muat di `size` × `size`, dipanggil dari yang
 * terbesar. Undefined bila gambarnya
 * rusak, terlalu besar, atau jenisnya tidak dikenal, misalnya WebP.
 */
export async function shrinker(bytes: Buffer, mimeType: string) {
  try {
    if (megapixels(bytes, mimeType) > MAX_MEGAPIXELS) return
    const { Jimp } = await import("jimp")
    const image = await Jimp.read(bytes, {
      "image/jpeg": { maxResolutionInMP: MAX_MEGAPIXELS },
    } as never)
    return async (size: number) => {
      // Aslinya langsung diganti, supaya memorinya tidak terpakai dua kali.
      if (Math.max(image.width, image.height) > size) {
        image.scaleToFit({ w: size, h: size })
      }
      // JPEG tidak mengenal bagian yang tembus pandang.
      const { width, height } = image
      const paper = new Jimp({ width, height, color: 0xffffffff })
      return paper.composite(image).getBuffer("image/jpeg", { quality: 80 })
    }
  } catch {
    return
  }
}
