import { inlineSynced, syncedRefs } from "./blocks"
import { today } from "./calendar"
import {
  fetchDatabases,
  fetchRowValues,
  getTables,
  type Database,
} from "./databases"
import { loadContents, saveEverything, type Blocks } from "./documents"
import { formulaNeeds, withFormulaTexts } from "./page-formulas"
import { fetchPages } from "./pages"
import { buildTree, type Page, type PageNode } from "./page-tree"
import { columnOrder, orderedColumns, type Column, type Values } from "./table"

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
export type FullSnapshot = Snapshot & {
  /** Kolom dan isi baris dengan rumus, ringkasan, dan relasinya terhitung. */
  calculated: { columns: Map<string, Column[]>; values: Map<string, Values> }
}

/** Seperti yang tampil di layar, untuk dibaca di luar aplikasi. */
export const withResults = ({
  calculated,
  ...snapshot
}: FullSnapshot): Snapshot => ({
  ...snapshot,
  values: calculated.values,
  databases: new Map(
    [...snapshot.databases].map(([id, database]) => [
      id,
      { ...database, columns: calculated.columns.get(id)! },
    ])
  ),
})

/** Dengan isi synced block di tempatnya, karena di luar tidak ada kaitannya. */
export async function withSynced(snapshot: Snapshot): Promise<Snapshot> {
  const found = new Map<string, Blocks>()
  for (
    let ids = [...snapshot.contents.values()].flatMap(syncedRefs);
    ids.length > 0;
    ids = ids.flatMap((id) => syncedRefs(found.get(id) ?? []))
  ) {
    ids = [...new Set(ids)].filter((id) => !found.has(id))
    const loaded = await loadContents(ids)
    ids.forEach((id) => found.set(id, loaded.get(id) ?? []))
  }
  return {
    ...snapshot,
    contents: new Map(
      [...snapshot.contents].map(([id, blocks]) => [
        id,
        inlineSynced(blocks, found),
      ])
    ),
  }
}

/** Dengan hasil rumus di tengah tulisannya; tabelnya bisa dari mana saja. */
export async function withFormulas(snapshot: Snapshot): Promise<Snapshot> {
  const tables = getTables(await fetchDatabases(), snapshot.pages)
  const bodies = [...snapshot.contents]
  const needs = [
    ...new Set(bodies.flatMap(([, blocks]) => formulaNeeds(blocks, tables))),
  ]
  const rows = await Promise.all(needs.map((id) => fetchRowValues(id)))
  const stored = new Map(needs.map((id, i) => [id, rows[i]]))
  const reader = tables.reader(
    (table, row) => stored.get(table)?.[row]?.value,
    today(),
    (table, row) => stored.get(table)?.[row]?.version
  )
  return {
    ...snapshot,
    contents: new Map(
      bodies.map(([id, blocks]) => [
        id,
        withFormulaTexts(blocks, tables, reader),
      ])
    ),
  }
}

/** Halaman di `nodes` dan semua di bawahnya, induk selalu lebih dulu. */
export const flatten = (nodes: PageNode[]): PageNode[] =>
  nodes.flatMap((node) => [node, ...flatten(node.children)])

/** Baca `pageId` dan sub-halamannya, atau semuanya. Isi sampah tidak ikut. */
export async function takeSnapshot(pageId?: string): Promise<FullSnapshot> {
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
  const tables = getTables(allDatabases, pages)
  const needs = [...new Set(databases.flatMap((d) => tables.needs(d.id)))]
  const [contents, ...rows] = await Promise.all([
    loadContents([...ids]),
    ...needs.map((id) => fetchRowValues(id)),
  ])
  const stored = new Map(needs.map((id, i) => [id, rows[i]]))
  const read = (table: string, row: string) => stored.get(table)?.[row]?.value
  const row = tables.evaluator(
    read,
    today(),
    (table, row) => stored.get(table)?.[row]?.version
  )
  const tableRows = included.filter(
    (node) => node.parent && stored.has(node.parent)
  )
  return {
    roots,
    pages,
    contents,
    databases: new Map(databases.map((d) => [d.id, d])),
    values: new Map(
      tableRows.flatMap((node) => {
        const values = read(node.parent!, node.id)
        return values ? [[node.id, values]] : []
      })
    ),
    calculated: {
      columns: new Map(
        databases.map((d) => [
          d.id,
          orderedColumns(tables.columns(d.id), columnOrder(d.views)),
        ])
      ),
      values: new Map(
        tableRows.map((node) => [node.id, row(node.parent!, node).values])
      ),
    },
  }
}
