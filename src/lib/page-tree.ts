import { generateKeyBetween } from "fractional-indexing"

export type Page = {
  id: string
  title: string | null
  parent: string | null
  position: string
  trashedAt: string | null
  created: string
  updated: string
}

export type PageNode = Page & { children: PageNode[] }
export type DropZone = "before" | "inside" | "after"

const byPosition = (a: Page, b: Page) =>
  a.position < b.position
    ? -1
    : a.position > b.position
      ? 1
      : a.id < b.id
        ? -1
        : 1

/** Halaman dari `id` sampai ke akar. Berhenti bila data membentuk lingkaran. */
export function ancestors(pages: Page[], id: string): Page[] {
  const map = new Map(pages.map((p) => [p.id, p]))
  const path: Page[] = []
  const seen = new Set<string>()
  let current = map.get(id)
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    path.push(current)
    current = current.parent ? map.get(current.parent) : undefined
  }
  return path
}

export const isInTrash = (pages: Page[], id: string) =>
  ancestors(pages, id).some((p) => p.trashedAt)

/**
 * Menyusun halaman aktif menjadi pohon. Halaman yang induknya hilang, atau yang
 * saling menjadi induk (dua perangkat memindahkan bersamaan), tetap ditampilkan
 * di tingkat teratas supaya tidak pernah lenyap dari sidebar.
 */
export function buildTree(pages: Page[]): PageNode[] {
  const visible = pages.filter((p) => !isInTrash(pages, p.id)).sort(byPosition)
  const nodes = new Map<string, PageNode>(
    visible.map((p) => [p.id, { ...p, children: [] }])
  )
  const roots: PageNode[] = []
  const placed = new Set<string>()
  const attach = (node: PageNode) => {
    if (placed.has(node.id)) return
    placed.add(node.id)
    for (const p of visible) {
      if (p.parent !== node.id || placed.has(p.id)) continue
      const child = nodes.get(p.id)!
      node.children.push(child)
      attach(child)
    }
  }
  for (const p of visible) {
    if (p.parent && nodes.has(p.parent)) continue
    roots.push(nodes.get(p.id)!)
    attach(nodes.get(p.id)!)
  }
  for (const p of visible) {
    if (placed.has(p.id)) continue
    roots.push(nodes.get(p.id)!)
    attach(nodes.get(p.id)!)
  }
  return roots
}

function siblings(pages: Page[], parent: string | null, exclude?: string) {
  return pages
    .filter((p) => p.parent === parent && p.id !== exclude)
    .sort(byPosition)
}

/** Posisi baru di urutan paling akhir di bawah `parent`. */
export function lastPosition(pages: Page[], parent: string | null): string {
  return generateKeyBetween(
    siblings(pages, parent).at(-1)?.position ?? null,
    null
  )
}

/** Induk dan posisi baru setelah halaman dijatuhkan, atau null bila tidak sah. */
export function resolveDrop(
  pages: Page[],
  id: string,
  targetId: string,
  zone: DropZone
): Pick<Page, "parent" | "position"> | null {
  const target = pages.find((p) => p.id === targetId)
  // Tidak boleh masuk ke dirinya sendiri atau ke keturunannya.
  if (!target || ancestors(pages, targetId).some((p) => p.id === id)) {
    return null
  }
  if (zone === "inside") {
    return { parent: target.id, position: lastPosition(pages, target.id) }
  }
  const list = siblings(pages, target.parent, id)
  const index = list.findIndex((p) => p.id === targetId)
  if (zone === "after") {
    // Lewati posisi kembar: kunci baru hanya bisa dibuat di antara dua nilai
    // yang berbeda.
    const next = list.slice(index + 1).find((p) => p.position > target.position)
    return {
      parent: target.parent,
      position: generateKeyBetween(target.position, next?.position ?? null),
    }
  }
  const previous = list
    .slice(0, index)
    .findLast((p) => p.position < target.position)
  return {
    parent: target.parent,
    position: generateKeyBetween(previous?.position ?? null, target.position),
  }
}
