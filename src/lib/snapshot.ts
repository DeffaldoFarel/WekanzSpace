import { fetchDatabases, fetchRowValues, type Database } from "./databases"
import { loadContents, saveEverything, type Blocks } from "./documents"
import { fetchPages } from "./pages"
import { buildTree, type Page, type PageNode } from "./page-tree"
import type { Values } from "./table"

/** Halaman beserta seluruh isinya, untuk diekspor atau disalin. */
export type Snapshot = {
  roots: PageNode[]
  /** Semua halaman pengguna, untuk membaca judul yang ditautkan. */
  pages: Page[]
  contents: Map<string, Blocks>
  databases: Map<string, Database>
  /** Isi kolom per halaman baris. */
  values: Map<string, Values>
}

/** Halaman di `nodes` dan semua di bawahnya, induk selalu lebih dulu. */
export const flatten = (nodes: PageNode[]): PageNode[] =>
  nodes.flatMap((node) => [node, ...flatten(node.children)])

/** Baca `pageId` dan sub-halamannya, atau semuanya. Isi sampah tidak ikut. */
export async function takeSnapshot(pageId?: string): Promise<Snapshot> {
  await saveEverything()
  const [pages, allDatabases] = await Promise.all([
    fetchPages(),
    fetchDatabases(),
  ])
  const tree = buildTree(pages)
  const roots = pageId
    ? flatten(tree).filter((node) => node.id === pageId)
    : tree
  const included = flatten(roots)
  const ids = new Set(included.map((node) => node.id))
  // Baris yang diambil sendirian tetap butuh kolom milik tabelnya.
  const parents = new Set(included.map((node) => node.parent))
  const databases = allDatabases.filter(
    (d) => ids.has(d.id) || parents.has(d.id)
  )
  const [contents, ...rows] = await Promise.all([
    loadContents([...ids]),
    ...databases.map((d) => fetchRowValues(d.id)),
  ])
  return {
    roots,
    pages,
    contents,
    databases: new Map(databases.map((d) => [d.id, d])),
    values: new Map(
      included.flatMap((node) => {
        const table = databases.findIndex((d) => d.id === node.parent)
        const stored = rows[table]?.[node.id]
        return stored ? [[node.id, stored.value]] : []
      })
    ),
  }
}
