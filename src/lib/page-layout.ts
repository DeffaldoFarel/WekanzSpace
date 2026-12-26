import type { Page } from "./page-tree"

export type PageLayout = {
  width?: "wide" | "full"
  font?: "serif" | "mono"
  small?: boolean
  /** Kerangka judul di tepi kanan halaman. */
  hideOutline?: boolean
  /** Pelonggar `locked`, lihat lockOf. Tanpa itu semuanya terkunci. */
  lock?: "text"
}

/**
 * "text": tulisan dan susunannya tetap, tetapi kontrol, tombol, checklist, dan
 * tabelnya bisa dipakai. "all": hanya bisa dibaca.
 */
export type PageLock = "text" | "all"

/** Tampilan halaman ini; isian yang tidak dikenal dianggap bawaan. */
export function layoutOf({ layout }: Pick<Page, "layout">): PageLayout {
  const { width, font, small, hideOutline, lock } = layout ?? {}
  return {
    ...((width === "wide" || width === "full") && { width }),
    ...((font === "serif" || font === "mono") && { font }),
    ...(small === true && { small }),
    ...(hideOutline === true && { hideOutline }),
    ...(lock === "text" && { lock }),
  }
}

export const lockOf = (
  page: Pick<Page, "layout" | "locked">
): PageLock | undefined =>
  page.locked ? (layoutOf(page).lock ?? "all") : undefined

/** Perubahan yang mengunci halaman ini, atau membukanya. */
export const withLock = (
  page: Pick<Page, "layout">,
  lock: PageLock | undefined
): Pick<Page, "layout" | "locked"> => ({
  locked: lock !== undefined,
  // Isian undefined hilang saat disimpan.
  layout: { ...layoutOf(page), lock: lock === "text" ? lock : undefined },
})
