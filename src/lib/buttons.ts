import { assign, resultValue, type Calculate } from "./automation"
import { today } from "./calendar"
import { duplicatePage } from "./copy-pages"
import {
  cachedDatabases,
  cachedValues,
  cachedVersion,
  createRow,
  formulaTester,
  getTables,
  inBatches,
  linkRow,
  loadTables,
  sameValue,
  setValues,
} from "./databases"
import { cachedPages, renamePage, restorePage, trashPage } from "./pages"
import type { Page } from "./page-tree"
import {
  TITLE_COLUMN,
  allFilters,
  filterTest,
  getValue,
  isComplete,
  linkTarget,
  type Assignment,
  type Step,
  type Values,
} from "./table"
import type { RowPlace } from "./tables"
import { plural } from "./utils"

// Menekan tombol di sebuah baris: langkahnya dijalankan berurutan, dan tiap
// langkah membaca hasil langkah sebelumnya.

export type StepResult = {
  /** Yang perlu diketahui pengguna. */
  message?: string
  undo?: () => unknown
  /** Baris baru yang bisa dibuka. */
  added?: string
}

type StepOf<K extends Step["kind"]> = Extract<Step, { kind: K }>

/** Isiannya lengkap. Tabel dan kolomnya baru diperiksa saat ditekan. */
export function isStepReady(step: Step): boolean {
  switch (step.kind) {
    case "fill":
      return step.values.length > 0
    case "add":
      return step.table !== ""
    case "change":
      return step.table !== "" && step.values.length > 0
    case "open":
      return Boolean(step.column || (step.url && linkTarget(step.url.trim())))
    default:
      return true
  }
}

const currentTables = () => getTables(cachedDatabases(), cachedPages())

/** Kolom sebuah tabel yang masih ada; `what` untuk pesannya. */
function columnsOf(table: string, what: string) {
  const tables = currentTables()
  if (!tables.available().includes(table)) {
    throw new Error(`The table this button ${what} has been deleted.`)
  }
  return tables.columns(table)
}

/** Isi baris `target`, termasuk namanya. Null bila tidak ada yang berubah. */
function changeRow(
  { table, page }: RowPlace,
  patch: Values
): (() => void) | null {
  const current: Values = {
    ...cachedValues(table, page.id),
    [TITLE_COLUMN]: page.title || null,
  }
  const { [TITLE_COLUMN]: title, ...values } = Object.fromEntries(
    Object.entries(patch).filter(([id, v]) => !sameValue(current[id], v))
  )
  const undos: (() => void)[] = []
  if (Object.keys(values).length > 0) {
    undos.push(setValues(table, page.id, values))
  }
  if (title !== undefined) {
    const before = page.title ?? ""
    renamePage(page.id, titleText(title))
    undos.push(() => renamePage(page.id, before))
  }
  if (undos.length === 0) return null
  return () => undos.forEach((undo) => undo())
}

const titleText = (value: Values[string] | undefined) =>
  String(value ?? "").slice(0, 500)

/**
 * Penghitung isian di baris-baris `table`. Semuanya dibaca sebelum ada yang
 * diubah, jadi urutan barisnya tidak berpengaruh. `button` diisi bila rumusnya
 * berdiri di baris yang diubah, bukan di baris tombolnya.
 */
async function reading(
  table: string,
  formulas: Pick<Assignment, "kind" | "value">[],
  button?: RowPlace
) {
  const before = currentTables()
  await loadTables([
    ...new Set([
      ...before.needs(table),
      ...before.inputNeeds(table),
      ...before.assignmentNeeds(table, formulas, button?.table),
    ]),
  ])
  const tables = currentTables()
  const reader = tables.reader(cachedValues, today(), cachedVersion)
  const calculate =
    (page: Page): Calculate =>
    (column, source) => {
      const { formula, error } = tables.expression(table, source, button?.table)
      if (!formula) {
        throw new Error(
          `The formula for “${column.name}” has an error. ${error}`
        )
      }
      const value = reader.evaluate({ table, page }, formula, button)
      return resultValue(column, value, formula.type, formula.format)
    }
  return { tables, reader, calculate }
}

/** Baris tombolnya seperti sekarang; langkah sebelumnya bisa mengubahnya. */
const latest = ({ table, page }: RowPlace): RowPlace => ({
  table,
  page: cachedPages().find((p) => p.id === page.id) ?? page,
})

async function fill(row: RowPlace, { values }: StepOf<"fill">) {
  const { tables, calculate } = await reading(row.table, values)
  const patch = assign(
    values,
    tables.columns(row.table),
    cachedValues(row.table, row.page.id) ?? {},
    today(),
    calculate(row.page)
  )
  return { undo: changeRow(row, patch) ?? undefined }
}

async function add(
  row: RowPlace,
  { table, values, link }: StepOf<"add">
): Promise<StepResult | null> {
  const columns = columnsOf(table, "adds to")
  const { tables, calculate } = await reading(row.table, values)
  const { [TITLE_COLUMN]: title, ...filled } = assign(
    values,
    columns,
    {},
    today(),
    calculate(row.page)
  )
  const page = await createRow(table, filled, titleText(title))
  // Kegagalannya sudah ditunjukkan saat halamannya dibuat.
  if (!page) return null
  if (link) linkRow(row.table, row.page.id, link, { table, page })
  return {
    message: `Row added to “${tables.title(table)}”.`,
    added: page.id,
    undo: () => trashPage(page.id),
  }
}

async function change(
  row: RowPlace,
  { table, filters, match = "all", values }: StepOf<"change">
): Promise<StepResult> {
  const columns = columnsOf(table, "changes")
  const conditions = allFilters(filters)
  const { tables, reader, calculate } = await reading(
    table,
    [
      ...values,
      ...conditions.flatMap(({ formula }) =>
        formula === undefined
          ? []
          : [{ kind: "formula" as const, value: formula }]
      ),
    ],
    row
  )
  const formulaTest = formulaTester(tables, reader, table, row)
  // Syarat yang rusak tidak boleh dilewati: yang berubah bisa terlalu banyak.
  const usable = conditions.every(
    (filter) =>
      isComplete(filter, columns) &&
      filterTest(filter, columns, formulaTest) !== null
  )
  if (!usable) {
    throw new Error(
      "A condition of this button no longer works. Edit the button to fix it."
    )
  }
  const passes = filterTest({ id: "", match, filters }, columns, formulaTest)
  const changes = tables.rowPages(table).flatMap((page) => {
    const found = reader.row(table, page)
    if (passes && !passes(found)) return []
    const patch = assign(
      values,
      columns,
      found.values,
      today(),
      calculate(page)
    )
    const changed = columns.some(
      (c) => c.id in patch && !sameValue(getValue(found, c), patch[c.id])
    )
    return changed ? [{ page, patch }] : []
  })
  const undos: (() => void)[] = []
  await inBatches(changes, ({ page, patch }) => {
    const undo = changeRow(latest({ table, page }), patch)
    if (undo) undos.push(undo)
  })
  const title = tables.title(table)
  if (undos.length === 0) return { message: `Nothing to change in “${title}”.` }
  return {
    message: `${plural(undos.length, "row")} changed in “${title}”.`,
    undo: () => inBatches(undos, (undo) => undo()),
  }
}

async function runStep(row: RowPlace, step: Step): Promise<StepResult | null> {
  const { table, page } = row
  switch (step.kind) {
    case "fill":
      return fill(row, step)
    case "add":
      return add(row, step)
    case "change":
      return change(row, step)
    case "duplicate": {
      const copy = await duplicatePage(page.id)
      return {
        message: `“${page.title || "Untitled"}” was duplicated.`,
        undo: () => trashPage(copy),
      }
    }
    case "delete":
      if (!(await trashPage(page.id))) return null
      return {
        message: "Row moved to Trash.",
        undo: () => restorePage(page),
      }
    case "open": {
      const text = step.column
        ? cachedValues(table, page.id)?.[step.column]
        : step.url
      const url = typeof text === "string" ? linkTarget(text) : undefined
      if (!url) throw new Error("There’s no link to open in this row.")
      window.open(url, "_blank", "noopener")
      return {}
    }
  }
}

/**
 * Jalankan langkah-langkah sebuah tombol. Berhenti di langkah pertama yang
 * gagal; yang sudah dikerjakan tetap dilaporkan supaya bisa diurungkan.
 */
export async function pressButton(row: RowPlace, steps: Step[]) {
  const results: StepResult[] = []
  let error: unknown
  try {
    for (const step of steps) {
      const result = await runStep(latest(row), step)
      if (!result) break
      results.push(result)
    }
  } catch (caught) {
    error = caught
  }
  const undos = results.flatMap(({ undo }) => undo ?? []).reverse()
  const messages = results.flatMap(({ message }) => message ?? [])
  // Yang hanya mengisi barisnya sendiri juga harus bisa diurungkan.
  if (messages.length === 0 && undos.length > 0) {
    messages.push(`“${row.page.title || "Untitled"}” updated.`)
  }
  return {
    message: messages.join(" "),
    /** Hanya bila tombolnya memang cuma menambah satu baris. */
    added: steps.length === 1 ? results[0]?.added : undefined,
    undo:
      undos.length > 0
        ? async () => {
            for (const undo of undos) await undo()
          }
        : undefined,
    error,
  }
}
