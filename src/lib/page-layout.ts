import type { Page } from "./page-tree"

export type PageLayout = {
  width?: "wide" | "full"
  font?: "serif" | "mono"
  small?: boolean
  /** Kerangka judul di tepi kanan halaman. */
  hideOutline?: boolean
}

/** Tampilan halaman ini; isian yang tidak dikenal dianggap bawaan. */
export function layoutOf({ layout }: Pick<Page, "layout">): PageLayout {
  const { width, font, small, hideOutline } = layout ?? {}
  return {
    ...((width === "wide" || width === "full") && { width }),
    ...((font === "serif" || font === "mono") && { font }),
    ...(small === true && { small }),
    ...(hideOutline === true && { hideOutline }),
  }
}
