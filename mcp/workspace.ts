import { today } from "../src/lib/calendar"
import {
  loadRowNames,
  cachedDatabases,
  cachedValues,
  cachedVersion,
  fetchDatabases,
  getTables,
  loadTables,
  type Database,
} from "../src/lib/databases"
import type { Blocks } from "../src/lib/documents"
import {
  FormulaError,
  columnLabels,
  namedTables,
  toEditable,
  toStored,
} from "../src/lib/formula"
import {
  nameOf,
  ancestors,
  findPages,
  isInTrash,
  type Page,
} from "../src/lib/page-tree"
import { allCachedPages, cachedPages, fetchAllPages } from "../src/lib/pages"
import { BUTTON_ROW, type Column } from "../src/lib/table"
import type { PageFormula, Reader, Tables } from "../src/lib/tables"
import type { AgentPage } from "./guard"

/** Kesalahan yang bisa diperbaiki agen, jadi pesannya dibaca olehnya. */
export class ToolError extends Error {}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * Tempat sebuah rumus berdiri: di baris `table`, atau di halaman bila kosong.
 * `button` adalah tabel tombolnya, atau kontrol di halamannya, bila rumusnya
 * berdiri di baris yang diubah tombol itu.
 */
export type Spot = { table?: string; button?: string | Column[] }

/** Agen kadang menyertakan tanda "=" seperti yang dibacanya. */
export const bare = (source: string) => source.trim().replace(/^=(?!=)\s*/, "")

/** Nama barisnya bisa dari kolom lain; judul aslinya tetap dikenali. */
const called = (page: Page, wanted: string) =>
  [page.shown, page.title].some((name) => same((name ?? "").trim(), wanted))

/** Isi akun saat satu alat dipanggil. */
export class Workspace {
  /** Tanpa tempat isi synced block. */
  readonly pages: Page[]
  readonly synced: Page[]
  readonly databases: Database[]
  readonly tables: Tables
  /** Isi synced block yang belum punya tempat, menurut ID sementaranya. */
  readonly newSynced = new Map<string, Blocks>()
  /** ID synced block yang sudah dibuat, untuk dilaporkan. */
  readonly madeSynced: string[] = []
  private readonly byId: Map<string, Page>
  private readonly names = new Map<string, Map<string, string>>()

  /** Selalu dari server, karena aplikasinya bisa sedang dipakai. */
  static async open() {
    await Promise.all([fetchAllPages(), fetchDatabases()])
    await loadRowNames()
    const synced = allCachedPages().filter((page) => page.synced)
    const pages = cachedPages()
    return new Workspace([...synced, ...pages], pages, cachedDatabases())
  }

  private constructor(all: Page[], pages: Page[], databases: Database[]) {
    this.pages = pages
    this.synced = all.filter((page) => page.synced)
    this.databases = databases
    this.tables = getTables(this.databases, this.pages)
    this.byId = new Map(all.map((page) => [page.id, page]))
  }

  /** Isi yang sama dengan tabel yang sudah diubah atau ditambah. */
  draft = (databases: Database[], added: Page[]) =>
    new Workspace(
      [...this.synced, ...this.pages, ...added],
      [...this.pages, ...added],
      databases
    )

  title = (id: string) => {
    const page = this.byId.get(id)
    return page && nameOf(page)
  }

  /** "Finance / Tagihan", atau kosong di tingkat teratas. */
  path(page: Page): string {
    return ancestors(this.pages, page.id)
      .slice(1)
      .reverse()
      .map(nameOf)
      .join(" / ")
  }

  /** Menyalinnya akan ikut menyalin yang tidak boleh dilihat agennya. */
  hidesInside = (id: string) =>
    (this.byId.get(id) as AgentPage | undefined)?.guarded === "inside"
  /** Ada halaman yang tidak boleh dilihat agennya di sebelahnya. */
  isEdge = (id: string) =>
    (this.byId.get(id) as AgentPage | undefined)?.guarded === "beside"

  isTable = (id: string | null) => this.databases.some((d) => d.id === id)
  config = (id: string) => this.databases.find((d) => d.id === id)!

  /** Dari ID, tautan, atau judul yang hanya dimiliki satu halaman. */
  private find(reference: string, among: Page[], what: string): Page {
    const wanted = reference.trim()
    const id = wanted.match(/\/p\/([\w-]+)/)?.[1] ?? wanted
    const known = this.byId.get(id)
    if (known) {
      if (isInTrash(this.pages, id)) {
        throw new ToolError(`“${this.title(id)}” is in the Trash.`)
      }
      if (among.includes(known)) return known
      throw new ToolError(`“${this.title(id)}” (${id}) is not a ${what}.`)
    }
    const named = among.filter(
      (page) => called(page, wanted) && !isInTrash(this.pages, page.id)
    )
    if (named.length === 1) return named[0]
    const list = (pages: Page[]) =>
      pages.map((page) => `\n- ${this.place(page)}`).join("")
    if (named.length > 1) {
      throw new ToolError(
        `${named.length} ${what}s are called “${wanted}”. Use an ID:${list(named.slice(0, 10))}`
      )
    }
    const close = findPages(this.pages, wanted, (page) => among.includes(page))
    throw new ToolError(
      `There’s no ${what} “${wanted}”.` +
        (close.length > 0
          ? ` Similar:${list(close.map(({ page }) => page))}`
          : " Try search or list_pages.")
    )
  }

  page = (reference: string) =>
    this.find(reference, [...this.pages, ...this.synced], "page")
  table = (reference: string) =>
    this.find(
      reference,
      this.pages.filter((page) => this.isTable(page.id)),
      "table"
    )

  row = (table: string, reference: string) =>
    this.find(
      reference,
      this.tables.rowPages(table),
      `row of “${this.tables.title(table)}”`
    )

  /** Yang dibuang sendiri, bukan karena induknya dibuang. */
  trashed(reference: string): Page {
    const wanted = reference.trim()
    const id = wanted.match(/\/p\/([\w-]+)/)?.[1] ?? wanted
    const known = this.byId.get(id)
    if (known?.trashedAt) return known
    if (known && isInTrash(this.pages, id)) {
      const parent = ancestors(this.pages, id).find((p) => p.trashedAt)!
      throw new ToolError(
        `“${this.title(id)}” went to the Trash with “${this.title(parent.id)}” (${parent.id}). Restore that one.`
      )
    }
    if (known) {
      throw new ToolError(`“${this.title(id)}” is not in the Trash.`)
    }
    const named = this.pages.filter(
      (page) => page.trashedAt && called(page, wanted)
    )
    if (named.length === 1) return named[0]
    throw new ToolError(
      named.length > 1
        ? `${named.length} pages in the Trash are called “${wanted}”. Use an ID:${named.map((page) => `\n- ${this.place(page)}`).join("")}`
        : `There’s no “${wanted}” in the Trash. See list_pages with show: trash.`
    )
  }

  /** "Listrik (ID) in Finance / Tagihan". */
  place(page: Page): string {
    const path = this.path(page)
    return `${nameOf(page)} (${page.id})${path && ` in ${path}`}`
  }

  // ── Rumus ──────────────────────────────────────────────────────────────────

  /** Nama kolom di rumus: milik `table` sendiri, atau "Tabel.Kolom". */
  labels(table?: string, columns = table ? this.tables.columns(table) : []) {
    let labels =
      columns.length === 0 || table ? this.names.get(table ?? "") : undefined
    if (!labels) {
      const others = this.tables.available().map((id) => ({
        id,
        name: this.tables.title(id),
        columns: this.config(id).columns,
      }))
      labels = columnLabels(columns, namedTables(others))
      if (columns.length === 0 || table) this.names.set(table ?? "", labels)
    }
    return labels
  }

  editable = (source: string, labels: Map<string, string>) =>
    toEditable(this.tables.current(source), labels)

  /** Nama kolom untuk rumus di `spot`, seperti yang dipakai aplikasinya. */
  labelsAt({ table, button }: Spot) {
    const onPage = Array.isArray(button)
    if (!table) return this.labels(undefined, onPage ? button : [])
    if (!button) return this.labels(table)
    const columns = onPage ? button : this.tables.columns(button)
    const outside = columns.map((c) => ({
      ...c,
      id: BUTTON_ROW + c.id,
      name: `Button ${onPage ? "page" : "row"}.${c.name || "Untitled"}`,
    }))
    return this.labels(undefined, [...this.tables.columns(table), ...outside])
  }

  /** Rumus dari agen, dengan ID kolom di tempat namanya. */
  store(source: string, spot: Spot): string {
    try {
      return toStored(bare(source), this.labelsAt(spot))
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error
      throw new ToolError(`Formula error: ${error.message}`)
    }
  }

  compile(source: string, spot: Spot = {}) {
    const stored = this.store(source, spot)
    const compiled: PageFormula = this.tables.placed(spot, stored)
    const { formula, needs, error } = compiled
    if (!formula) throw new ToolError(`Formula error: ${error}`)
    return { formula, needs, stored }
  }

  /** Rumus yang memilih baris. */
  condition = (source: string, table: string, what = "“where”") =>
    this.test(source, { table }, what)

  /** Rumus yang hasilnya benar atau salah. */
  test(source: string, spot: Spot, what: string) {
    const compiled = this.compile(source, spot)
    const { type } = compiled.formula
    if (type === "checkbox") return compiled
    throw new ToolError(
      `${what} needs to be true or false${spot.table ? ' for each row, such as [Status] = "Done"' : ""}. This gives a ${type}.`
    )
  }

  /** Kolom menurut namanya, seperti di rumus. */
  column(table: string, name: string): Column {
    const labels = this.labels(table)
    const wanted = name.trim().replace(/^\[(.*)\]$/, "$1")
    const columns = this.tables.columns(table)
    const column = columns.find((c) => same(labels.get(c.id)!, wanted))
    if (column) return column
    const known = columns.map((c) => `[${labels.get(c.id)}]`).join(", ")
    throw new ToolError(`There’s no “${wanted}” column. Columns: ${known}`)
  }

  /** Penghitung setelah isi tabel-tabel ini dimuat. */
  async reader(needs: string[]): Promise<Reader> {
    await loadTables([...new Set(needs)])
    return this.tables.reader(cachedValues, today(), cachedVersion)
  }
}
