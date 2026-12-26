/**
 * Unduh kode halaman dan editornya sekarang, bersamaan dengan datanya. Yang
 * gagal diunduh dicoba lagi saat benar-benar dibuka.
 */
export function warmUp() {
  import("@/pages/page").catch(() => {})
  import("@/components/page-editor").catch(() => {})
}
