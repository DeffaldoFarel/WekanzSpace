import { generateKeyBetween } from "fractional-indexing"
import type { PageLayout } from "./page-layout"
import type { TextReminder } from "./text-dates"

export type Page = {
  id: string
  title: string | null
  /** Nama dari kolom lain di tabelnya. Tidak disimpan, lihat `withNames`. */
  shown?: string
  parent: string | null
  position: string
  trashedAt: string | null
  /** Satu emoji. */
  icon?: string | null
  /** Lihat covers.ts. */
  cover?: string | null
  /** Bisa dipilih di "Dari template". */
  template?: boolean | null
  /** Judul dan isinya tidak bisa diubah; jenis kuncinya dibaca lockOf. */
  locked?: boolean | null
  /** Bukan halaman, melainkan tempat isi synced block. Lihat synced.ts. */
  synced?: boolean | null
  layout?: PageLayout | null
  /** Disalin dari isi halaman, lihat text-dates.ts. */
  reminders?: TextReminder[] | null
  created: string
  updated: string
}

/** Nama halaman seperti yang ditampilkan. */
export const nameOf = (page: Pick<Page, "title" | "shown">) =>
  page.shown || page.title || "Untitled"

/** Halaman dengan nama barisnya dari `rowNames`. */
export const withNames = (
  pages: Page[],
  names: ReadonlyMap<string, string>
): Page[] =>
  names.size === 0
    ? pages
    : pages.map((page) => {
        const shown = names.get(page.id)
        return shown ? { ...page, shown } : page
      })

/** Judul aslinya tetap bisa dicari walau yang tampil nama lain. */
export const nameIncludes = (page: Page, needle: string) =>
  [page.shown, page.title].some((name) => name?.toLowerCase().includes(needle))

export type PageNode = Page & { children: PageNode[] }
export type DropZone = "before" | "inside" | "after"

export const byPosition = (a: Page, b: Page) =>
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

/** ID halaman yang dirinya atau salah satu induknya memenuhi `test`. */
export function withMarkedAncestor(
  pages: Page[],
  test: (page: Page) => boolean
): Set<string> {
  const map = new Map(pages.map((p) => [p.id, p]))
  const known = new Map<string, boolean>()
  for (const page of pages) {
    const path: string[] = []
    let current: Page | undefined = page
    let marked = false
    while (current && !marked && !path.includes(current.id)) {
      path.push(current.id)
      marked = known.get(current.id) ?? test(current)
      if (known.has(current.id)) break
      current = current.parent ? map.get(current.parent) : undefined
    }
    for (const id of path) known.set(id, marked)
  }
  return new Set(pages.filter((p) => known.get(p.id)).map((p) => p.id))
}

/**
 * Halaman yang cocok untuk dipilih; yang judulnya diawali ketikan lebih dulu.
 */
export function findPages(
  pages: Page[],
  query: string,
  allowed: (page: Page) => boolean
) {
  const needle = query.trim().toLowerCase()
  const rank = (page: Page) =>
    (page.shown || page.title || "").toLowerCase().startsWith(needle) ? 0 : 1
  return pages
    .filter(
      (page) =>
        !isInTrash(pages, page.id) &&
        (!needle || nameIncludes(page, needle)) &&
        allowed(page)
    )
    .sort((a, b) => rank(a) - rank(b) || b.updated.localeCompare(a.updated))
    .slice(0, 8)
    .map((page) => ({ page, path: pathOf(pages, page.id) }))
}

const trashCache = new WeakMap<Page[], Set<string>>()

/** Letak halaman: nama induk-induknya dari yang teratas. */
export const pathOf = (pages: Page[], id: string): string =>
  ancestors(pages, id).slice(1).reverse().map(nameOf).join(" / ")

export function isInTrash(pages: Page[], id: string): boolean {
  let trashed = trashCache.get(pages)
  if (!trashed) {
    trashed = withMarkedAncestor(pages, (p) => Boolean(p.trashedAt))
    trashCache.set(pages, trashed)
  }
  return trashed.has(id)
}

/**
 * Halaman yang tidak punya tempat di sidebar: baris tabel dan isinya, juga
 * tabel di sebuah halaman, yang dibuka dari halamannya. Tabel yang tidak punya
 * halaman induk tetap ditampilkan supaya bisa ditemukan.
 */
export function outsideTree(
  pages: Page[],
  databases: ReadonlySet<string>
): Set<string> {
  const known = new Set(pages.map((p) => p.id))
  return withMarkedAncestor(
    pages,
    ({ id, parent }) =>
      parent !== null &&
      (databases.has(parent) || (databases.has(id) && known.has(parent)))
  )
}

/**
 * Menyusun halaman aktif menjadi pohon. Halaman yang induknya hilang, atau yang
 * saling menjadi induk (dua perangkat memindahkan bersamaan), tetap ditampilkan
 * di tingkat teratas supaya tidak pernah lenyap dari sidebar.
 * `databases` adalah halaman yang berupa tabel, lihat `outsideTree`.
 */
export function buildTree(
  pages: Page[],
  databases: ReadonlySet<string> = new Set()
): PageNode[] {
  const outside = outsideTree(pages, databases)
  const visible = pages
    .filter((p) => !isInTrash(pages, p.id) && !outside.has(p.id))
    .sort(byPosition)
  const nodes = new Map<string, PageNode>(
    visible.map((p) => [p.id, { ...p, children: [] }])
  )
  const byParent = new Map<string, Page[]>()
  for (const p of visible) {
    if (!p.parent) continue
    const siblings = byParent.get(p.parent)
    if (siblings) siblings.push(p)
    else byParent.set(p.parent, [p])
  }
  const roots: PageNode[] = []
  const placed = new Set<string>()
  const attach = (node: PageNode) => {
    placed.add(node.id)
    for (const p of byParent.get(node.id) ?? []) {
      if (placed.has(p.id)) continue
      const child = nodes.get(p.id)!
      node.children.push(child)
      attach(child)
    }
  }
  const addRoot = (p: Page) => {
    if (placed.has(p.id)) return
    roots.push(nodes.get(p.id)!)
    attach(nodes.get(p.id)!)
  }
  visible.filter((p) => !p.parent || !nodes.has(p.parent)).forEach(addRoot)
  // Sisanya hanya yang induknya melingkar.
  visible.forEach(addRoot)
  return roots
}

function siblings(pages: Page[], parent: string | null, exclude?: string) {
  return pages
    .filter((p) => p.parent === parent && p.id !== exclude)
    .sort(byPosition)
}

/** Posisi yang paling akhir di bawah `parent`. */
export const lastSibling = (pages: Page[], parent: string | null) =>
  siblings(pages, parent).at(-1)?.position ?? null

/** Posisi baru di urutan paling akhir di bawah `parent`. */
export const lastPosition = (pages: Page[], parent: string | null): string =>
  generateKeyBetween(lastSibling(pages, parent), null)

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
