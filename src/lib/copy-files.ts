import { ClientResponseError } from "@wekanz/baseforge"
import { fileRefs, rewriteBlocks } from "./blocks"
import { downloadFile, uploadFile, type Blocks } from "./documents"

/**
 * File ikut disalin, karena file asli terhapus bersama halaman asalnya.
 * Undefined bila file aslinya memang sudah hilang.
 */
export async function copyFile(url: string, name: string, page: string) {
  try {
    const blob = await downloadFile(url)
    return await uploadFile(page, new File([blob], name, { type: blob.type }))
  } catch (error) {
    // File yang sudah hilang tidak boleh menghalangi penyalinan.
    if (error instanceof ClientResponseError && error.status === 404) return
    throw error
  }
}

/** Alamat salinan dari tiap file di `blocks`, milik halaman `page`. */
export async function copyFileRefs(blocks: Blocks, page: string) {
  const files = new Map<string, string>()
  for (const { url, name } of fileRefs(blocks)) {
    const copy = await copyFile(url, name, page)
    if (copy) files.set(url, copy)
  }
  return files
}

/** `blocks` dengan file yang menjadi milik halaman `page`. */
export async function copyFiles(blocks: Blocks, page: string) {
  const files = await copyFileRefs(blocks, page)
  return rewriteBlocks(blocks, { file: (url) => files.get(url) ?? url })
}
