import { assign, resultValue, type Calculate } from "./automation"
import { today } from "./calendar"
import {
  controlPlace,
  controlSource,
  controlValue,
  fillableControl,
  type Control,
} from "./controls"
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
  newRow,
  sameValue,
  setValues,
} from "./databases"
import type { Formula } from "./formula"
import { cachedPages, renamePage, restorePage, trashPage } from "./pages"
import type { Page } from "./page-tree"
import {
  TITLE_COLUMN,
  allFilters,
  filterTest,
  getValue,
  isComplete,
  linkTarget,
  valuesFromFilters,
  type Column,
  type Content,
  type Picked,
  type Step,
  type Value,
  type Values,
} from "./table"
import {
  resultText,
  scopeOf,
  type ButtonPlace,
  type FormulaSpot,
  type RowPlace,
} from "./tables"
import { createRowFromTemplate, createTemplatePage } from "./templates"
import { plural } from "./utils"

// Menekan tombol, di sebuah baris atau di halaman: langkahnya dijalankan
// berurutan, dan tiap langkah membaca hasil langkah sebelumnya.

export type StepResult = {
  /** Yang perlu diketahui pengguna. */
  message?: string
  undo?: () => unknown
  /** Baris baru yang bisa dibuka. */
  added?: string
  /** Yang harus langsung dibuka. */
  open?: { row?: string; page?: string }
}

/** Halaman yang tombolnya ditekan, dengan kontrol di dalamnya. */
export type PageHost = {
  controls: () => Control[]
  setControl: (id: string, value: string) => void
}
type Place = RowPlace | PageHost
const isRow = (place: Place): place is RowPlace => "table" in place

/** Tempat tombolnya seperti sekarang; langkah sebelumnya bisa mengubahnya. */
const placeNow = (place: Place): ButtonPlace =>
  isRow(place) ? latest(place) : controlPlace(place.controls())
const latest = ({ table, page }: RowPlace): RowPlace => ({
  table,
  page: cachedPages().find((p) => p.id === page.id) ?? page,
})

type StepOf<K extends Step["kind"]> = Extract<Step, { kind: K }>

const currentTables = () => getTables(cachedDatabases(), cachedPages())
const titleOf = (page: Page) => page.title || "Untitled"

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

const formula = (source: string): Content => ({
  kind: "formula",
  value: source,
})

/**
 * Penghitung isian. Dengan `target`, rumusnya berdiri di baris-baris tabel itu;
 * tanpanya, di tempat tombolnya. Semuanya dibaca sebelum ada yang diubah, jadi
 * urutan barisnya tidak berpengaruh.
 */
async function reading(place: Place, contents: Content[], target?: string) {
  const button = placeNow(place)
  const scope = scopeOf(button)
  const spot: FormulaSpot =
    target !== undefined
      ? { table: target, button: scope }
      : typeof scope === "string"
        ? { table: scope }
        : { button: scope }
  const before = currentTables()
  await loadTables([
    ...new Set([
      ...(spot.table === undefined
        ? []
        : [...before.needs(spot.table), ...before.inputNeeds(spot.table)]),
      ...before.contentNeeds(spot, contents),
    ]),
  ])
  const tables = currentTables()
  const reader = tables.reader(cachedValues, today(), cachedVersion)
  /** Hasil sebuah rumus, di baris `page` bila ada targetnya. */
  const evaluate = (
    source: string,
    what: string,
    page?: Page
  ): { formula: Formula; value: Value } => {
    const { formula, error } = tables.placed(spot, source)
    if (!formula)
      throw new Error(`The formula for ${what} has an error. ${error}`)
    const value =
      target !== undefined && page
        ? reader.evaluate({ table: target, page }, formula, button)
        : reader.evaluate(button, formula)
    return { formula, value }
  }
  const calculate =
    (page?: Page): Calculate =>
    (column, source) => {
      const { formula, value } = evaluate(source, `“${column.name}”`, page)
      return resultValue(column, value, formula.type, formula.format)
    }
  const text = (source: string, what: string) => {
    const { formula, value } = evaluate(source, what)
    return resultText(formula, value)
  }
  return { tables, reader, button, calculate, text }
}

/** Baris-baris yang memenuhi syarat sebuah langkah, dan penghitung isiannya. */
async function matching(
  place: Place,
  { table, filters = [], match = "all" }: Picked & { table: string },
  what: string,
  contents: Content[] = []
) {
  const columns = columnsOf(table, what)
  const conditions = allFilters(filters)
  const found = await reading(
    place,
    [
      ...contents,
      ...conditions.flatMap(({ formula: source }) =>
        source === undefined ? [] : [formula(source)]
      ),
    ],
    table
  )
  const { tables, reader, button } = found
  const formulaTest = formulaTester(tables, reader, table, button)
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
  const rows = tables
    .rowPages(table)
    .map((page) => reader.row(table, page))
    .filter((row) => !passes || passes(row))
  return { ...found, columns, rows, title: tables.title(table) }
}

async function fill(row: RowPlace, { values }: StepOf<"fill">) {
  const { tables, calculate } = await reading(row, values)
  const patch = assign(
    values,
    tables.columns(row.table),
    cachedValues(row.table, row.page.id) ?? {},
    today(),
    calculate()
  )
  return { undo: changeRow(row, patch) ?? undefined }
}

/** Baris baru berisi `patch`. Null bila gagal, dan kegagalannya sudah tampil. */
async function createFilled(
  table: string,
  { [TITLE_COLUMN]: title, ...values }: Values,
  template?: string
): Promise<Page | null> {
  if (!template) return createRow(table, values, titleText(title))
  const pages = cachedPages()
  if (!pages.some((p) => p.id === template)) {
    throw new Error("The template this button uses has been deleted.")
  }
  const id = await createRowFromTemplate(table, template, {})
  const page = cachedPages().find((p) => p.id === id) ?? newRow(table, id)
  // Yang diisi tombolnya mendahului isi templatenya.
  changeRow(
    { table, page },
    title === undefined ? values : { ...values, [TITLE_COLUMN]: title }
  )
  return page
}

async function add(
  place: Place,
  { table, values, link, template, open }: StepOf<"add">
): Promise<StepResult | null> {
  const columns = columnsOf(table, "adds to")
  const { tables, calculate } = await reading(place, values)
  const patch = assign(values, columns, {}, today(), calculate())
  const page = await createFilled(table, patch, template)
  if (!page) return null
  if (link && isRow(place)) {
    linkRow(place.table, place.page.id, link, { table, page })
  }
  return {
    message: `Row added to “${tables.title(table)}”.`,
    ...(open ? { open: { row: page.id } } : { added: page.id }),
    undo: () => trashPage(page.id),
  }
}

async function change(
  place: Place,
  step: StepOf<"change">
): Promise<StepResult | null> {
  const { table, filters, match, values, orAdd } = step
  const { columns, rows, title, calculate } = await matching(
    place,
    step,
    "changes",
    values
  )
  if (rows.length === 0 && orAdd) {
    // Syarat biasa ikut diisikan, supaya lain kali barisnya ditemukan.
    const known = valuesFromFilters({ filters, match }, columns, true)
    const blank = newRow(table, "new")
    const patch = {
      ...known,
      ...assign(values, columns, known, today(), calculate(blank)),
    }
    const page = await createFilled(table, patch)
    if (!page) return null
    return {
      message: `Row added to “${title}”.`,
      added: page.id,
      undo: () => trashPage(page.id),
    }
  }
  const changes = rows.flatMap((found) => {
    const patch = assign(
      values,
      columns,
      found.values,
      today(),
      calculate(found.page)
    )
    const changed = columns.some(
      (c) => c.id in patch && !sameValue(getValue(found, c), patch[c.id])
    )
    return changed ? [{ page: found.page, patch }] : []
  })
  const undos: (() => void)[] = []
  await inBatches(changes, ({ page, patch }) => {
    const undo = changeRow(latest({ table, page }), patch)
    if (undo) undos.push(undo)
  })
  if (undos.length === 0) return { message: `Nothing to change in “${title}”.` }
  return {
    message: `${plural(undos.length, "row")} changed in “${title}”.`,
    undo: () => inBatches(undos, (undo) => undo()),
  }
}

/** Baris yang dipilih langkahnya: yang cocok di tabelnya, atau barisnya sendiri. */
async function picked(place: Place, step: Picked, what: string) {
  if (step.table === undefined) {
    if (!isRow(place)) throw new Error("Choose a table for this button first.")
    return { pages: [latest(place).page], where: "" }
  }
  const { rows, title } = await matching(
    place,
    { ...step, table: step.table },
    what
  )
  return { pages: rows.map(({ page }) => page), where: ` in “${title}”` }
}

async function remove(place: Place, step: StepOf<"delete">) {
  const { pages, where } = await picked(place, step, "deletes from")
  if (pages.length === 0) return { message: `No rows match${where}.` }
  const trashed: Page[] = []
  for (let i = 0; i < pages.length; i += 20) {
    const part = pages.slice(i, i + 20)
    const done = await Promise.all(part.map(({ id }) => trashPage(id)))
    trashed.push(...part.filter((_, index) => done[index]))
    if (done.includes(false)) break
  }
  if (trashed.length === 0) return null
  return {
    message: where
      ? `${plural(trashed.length, "row")}${where} moved to Trash.`
      : "Row moved to Trash.",
    undo: () => Promise.all(trashed.map(restorePage)),
  }
}

async function duplicate(place: Place, step: StepOf<"duplicate">) {
  const { pages, where } = await picked(place, step, "duplicates")
  if (pages.length === 0) return { message: `No rows match${where}.` }
  const copies: string[] = []
  const undo = () => Promise.all(copies.map(trashPage))
  try {
    for (const { id } of pages) copies.push(await duplicatePage(id))
  } catch (error) {
    // Salinan yang belum lengkap jumlahnya hanya membingungkan.
    await undo()
    throw error
  }
  return {
    message: where
      ? `${plural(copies.length, "row")} duplicated${where}.`
      : `“${titleOf(pages[0])}” was duplicated.`,
    undo,
  }
}

async function openLink(place: Place, step: StepOf<"open">) {
  let text: unknown = step.url
  if (step.formula) {
    const { text: read } = await reading(place, [formula(step.formula)])
    text = read(step.formula, "the link")
  } else if (step.column) {
    text =
      isRow(place) && cachedValues(place.table, place.page.id)?.[step.column]
  }
  const url = typeof text === "string" ? linkTarget(text) : undefined
  if (!url) {
    throw new Error(
      isRow(place)
        ? "There’s no link to open in this row."
        : "There’s no link to open."
    )
  }
  window.open(url, "_blank", "noopener")
  return {}
}

async function copy(place: Place, { content }: StepOf<"copy">) {
  let text = String(content.value ?? "")
  if (content.kind === "formula") {
    const { text: read } = await reading(place, [content])
    text = read(text, "the copied text")
  }
  if (!text) throw new Error("There’s nothing to copy.")
  await navigator.clipboard.writeText(text)
  return { message: "Copied to clipboard." }
}

async function fillControl(
  place: Place,
  { control: id, content }: StepOf<"control">
) {
  const find = () =>
    isRow(place) ? undefined : place.controls().find((c) => c.id === id)
  const { calculate } = await reading(place, [content])
  const control = find()
  if (isRow(place) || !control) {
    throw new Error("The control this button sets has been deleted.")
  }
  const column: Column = fillableControl(control)
  const patch = assign(
    [{ column: id, ...content }],
    [column],
    { [id]: controlValue(control) },
    today(),
    calculate()
  )
  if (!(id in patch)) return {}
  const before = control.value
  const next = controlSource(control, patch[id])
  if (next === before) return {}
  place.setControl(id, next)
  return {
    undo: () => {
      // Yang sudah diubah lagi setelahnya dibiarkan.
      if (find()?.value === next) place.setControl(id, before)
    },
  }
}

async function page(step: StepOf<"page">): Promise<StepResult | null> {
  const made = await createTemplatePage(step.parent, step.template)
  if (!made) return null
  const { id, created } = made
  const title = cachedPages().find((p) => p.id === id)?.title || "Untitled"
  return {
    message: created ? `“${title}” created.` : `“${title}” already exists.`,
    ...(step.open && { open: { page: id } }),
    ...(created && { undo: () => trashPage(id) }),
  }
}

async function runStep(place: Place, step: Step): Promise<StepResult | null> {
  switch (step.kind) {
    case "fill":
      return isRow(place) ? fill(latest(place), step) : {}
    case "add":
      return add(place, step)
    case "change":
      return change(place, step)
    case "duplicate":
      return duplicate(place, step)
    case "delete":
      return remove(place, step)
    case "show": {
      const { pages, where } = await picked(place, step, "opens a row of")
      if (pages.length === 0) return { message: `No rows match${where}.` }
      return { open: { row: pages[0].id } }
    }
    case "open":
      return openLink(place, step)
    case "copy":
      return copy(place, step)
    case "page":
      return page(step)
    case "control":
      return fillControl(place, step)
  }
}

export type Pressed = Awaited<ReturnType<typeof pressButton>>

/**
 * Jalankan langkah-langkah sebuah tombol. Berhenti di langkah pertama yang
 * gagal; yang sudah dikerjakan tetap dilaporkan supaya bisa diurungkan.
 */
export async function pressButton(place: Place, steps: Step[]) {
  const results: StepResult[] = []
  let error: unknown
  try {
    const current = isRow(place) ? steps : currentTables().currentSteps(steps)
    for (const step of current) {
      const result = await runStep(place, step)
      if (!result) break
      results.push(result)
    }
  } catch (caught) {
    error = caught
  }
  const undos = results.flatMap(({ undo }) => undo ?? []).reverse()
  const messages = results.flatMap(({ message }) => message ?? [])
  // Yang hanya mengisi barisnya sendiri atau kontrol juga harus bisa diurungkan.
  if (messages.length === 0 && undos.length > 0) {
    messages.push(
      isRow(place) ? `“${titleOf(place.page)}” updated.` : "Controls updated."
    )
  }
  const open = results.findLast((result) => result.open)?.open
  // Halaman yang langsung terbuka sudah menunjukkan hasilnya sendiri.
  const silent = steps.length === 1 && open?.page !== undefined
  return {
    message: silent ? "" : messages.join(" "),
    /** Hanya bila tombolnya memang cuma menambah satu baris. */
    added: steps.length === 1 ? results[0]?.added : undefined,
    open: error === undefined ? open : undefined,
    undo:
      undos.length > 0
        ? async () => {
            for (const undo of undos) await undo()
          }
        : undefined,
    error,
  }
}
