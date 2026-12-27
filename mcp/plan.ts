import {
  createTable,
  loadTables,
  numberNewRows,
  setValues,
  updateDatabase,
  type Database,
} from "../src/lib/databases"
import type { Page } from "../src/lib/page-tree"
import { trashPage } from "../src/lib/pages"
import { mapFormulas, type DatabaseConfig, type Values } from "../src/lib/table"
import { inParts, settle, type Change } from "./changes"
import { patch, same } from "../src/lib/patch"
import { ToolError, type Workspace } from "./workspace"

// Perubahan susunan tabel dicoba dulu di salinannya, termasuk di tabel lain
// yang ikut berubah. Baru disimpan bila seluruhnya benar.

const configOf = ({
  columns,
  views,
  automations,
}: DatabaseConfig): DatabaseConfig => ({ columns, views, automations })

/** Susunan tabel hanya bisa dibuka oleh pengguna, apa pun tingkat kuncinya. */
export function refuseLockedSetup(space: Workspace, table: string) {
  if (space.config(table).automations?.lock) {
    throw new ToolError(
      `The table “${space.title(table)}” is locked. Only the user can unlock it, in the app.`
    )
  }
}

export class Plan {
  private readonly before: Workspace
  private readonly drafts = new Map<string, DatabaseConfig>()
  private readonly created: Page[] = []
  /** Isi kolom yang jenisnya diganti, per tabel dan barisnya. */
  private readonly values = new Map<string, Map<string, Values>>()
  private current?: Workspace

  constructor(space: Workspace) {
    this.before = space
  }

  /** Isi akun seandainya semua perubahannya sudah disimpan. */
  get now(): Workspace {
    return (this.current ??= this.before.draft(
      [
        ...this.before.databases.map((database) => ({
          ...database,
          ...this.drafts.get(database.id),
        })),
        ...this.created.map(({ id }): Database => ({
          id,
          version: "",
          ...this.drafts.get(id)!,
        })),
      ],
      this.created
    ))
  }

  isNew = (table: string) => this.created.some(({ id }) => id === table)
  config = (table: string): DatabaseConfig =>
    this.drafts.get(table) ?? configOf(this.before.config(table))

  start(page: Page, config: DatabaseConfig) {
    this.created.push(page)
    this.drafts.set(page.id, config)
    this.current = undefined
  }

  change(table: string, change: (config: DatabaseConfig) => DatabaseConfig) {
    if (!this.isNew(table)) refuseLockedSetup(this.before, table)
    this.set(table, change)
  }
  private set(
    table: string,
    change: (config: DatabaseConfig) => DatabaseConfig
  ) {
    this.drafts.set(table, configOf(change(this.config(table))))
    this.current = undefined
  }

  /**
   * Arahkan semua yang memakai sebuah kolom ke penggantinya, juga di tabel
   * yang dikunci: isinya tetap sama.
   */
  retarget(change: (config: DatabaseConfig) => DatabaseConfig) {
    for (const { id } of this.now.databases) {
      if (!same(change(this.config(id)), this.config(id))) this.set(id, change)
    }
  }

  fill(table: string, column: string, values: Values) {
    const rows = this.values.get(table) ?? new Map<string, Values>()
    this.values.set(table, rows)
    for (const [row, value] of Object.entries(values)) {
      rows.set(row, { ...rows.get(row), [column]: value })
    }
  }

  /** Tabel lain yang ikut berubah. */
  others = (table: string) =>
    [...this.drafts.keys()].filter(
      (id) =>
        id !== table && !same(this.config(id), configOf(this.before.config(id)))
    )

  /** Tidak boleh ada kolom, syarat, atau tombol yang menjadi rusak. */
  check() {
    const known = new Set(problems(this.before).map(({ key }) => key))
    const found = problems(this.now).filter(({ key }) => !known.has(key))
    if (found.length === 0) return
    const list = [...new Set(found.map(({ text }) => text))]
    throw new ToolError(
      `Nothing was saved, because this would break something:\n${list
        .slice(0, 10)
        .map((text) => `- ${text}`)
        .join("\n")}`
    )
  }

  async save(change: Change) {
    for (const page of this.created) {
      await createTable(page, this.config(page.id))
      change.undoWith(() => trashPage(page.id))
    }
    // Isinya lebih dulu, supaya yang terputus di tengah masih memakai kolom
    // lama yang utuh.
    for (const [table, rows] of this.values) {
      await loadTables([table])
      await inParts([...rows], ([row, values]) => {
        setValues(table, row, values)
      })
    }
    for (const [id, after] of this.drafts) {
      if (this.isNew(id)) continue
      const before = configOf(this.before.config(id))
      if (same(before, after)) continue
      updateDatabase(id, (config) => patch(before, after, configOf(config)))
      change.undoWith(() =>
        updateDatabase(id, (config) => patch(after, before, configOf(config)))
      )
      const hasSerial = ({ columns }: DatabaseConfig) =>
        columns.filter(({ type }) => type === "serial").length
      if (hasSerial(after) > hasSerial(before)) {
        await settle()
        await loadTables([id])
        await numberNewRows(id)
      }
    }
    await settle()
  }
}

type Problem = { key: string; text: string }

/** Kolom dan rumus yang tidak bisa dihitung, di semua tabel. */
function problems(space: Workspace): Problem[] {
  const { tables } = space
  return tables.available().flatMap((table) => {
    const title = tables.title(table)
    const labels = space.labels(table)
    const found: Problem[] = tables.columns(table).flatMap(({ id, error }) =>
      error
        ? {
            key: `${table}/${id}/${error}`,
            text: `[${labels.get(id)}] in “${title}”: ${error}`,
          }
        : []
    )
    const own = new Set(
      tables.columns(table).flatMap(({ formula }) => formula ?? [])
    )
    mapFormulas(space.config(table), (source, target) => {
      const spot =
        target === undefined ? { table } : { table: target, button: table }
      const { error } = tables.placed(spot, source)
      // Rumus kolomnya sendiri sudah dilaporkan di atas.
      if (error && !(target === undefined && own.has(source))) {
        const text = space.editable(source, space.labelsAt(spot))
        found.push({
          key: `${table}/${error}`,
          text: `“${text}” in “${title}”: ${error}`,
        })
      }
      return source
    })
    return found
  })
}
