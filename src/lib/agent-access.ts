import { withMarkedAncestor, type Page } from "./page-tree"

/**
 * Halaman yang boleh dipakai sebuah agen, beserta semua yang ada di dalamnya.
 * Diatur di Settings, dan diterapkan server MCP (mcp/guard.ts).
 */
export type Access = {
  mode: "all" | "except" | "only"
  /** Yang disembunyikan, atau satu-satunya yang boleh, menurut `mode`. */
  pages: string[]
}

export const EVERYTHING: Access = { mode: "all", pages: [] }

/** Yang tidak dikenali berarti tidak ada yang boleh. */
export function readAccess(record: {
  mode?: unknown
  pages?: unknown
}): Access {
  const { mode, pages } = record
  const known = mode === "all" || mode === "except" || mode === "only"
  const list = Array.isArray(pages) && pages.every((p) => typeof p === "string")
  if (!known || !list) return { mode: "only", pages: [] }
  return { mode, pages }
}

/** ID halaman yang boleh dipakai. */
export function allowedPages(pages: Page[], access: Access): Set<string> {
  if (access.mode === "all") return new Set(pages.map(({ id }) => id))
  const chosen = new Set(access.pages)
  const inside = withMarkedAncestor(pages, ({ id }) => chosen.has(id))
  if (access.mode === "only") return inside
  return new Set(pages.flatMap(({ id }) => (inside.has(id) ? [] : [id])))
}
