import { assign, resultValue, type Calculate } from "./automation"
import { today } from "./calendar"
import {
  canFill,
  controlPlace,
  currentSource,
  controlSource,
  controlValue,
  fillableControl,
  initialSource,
  type Control,
} from "./controls"
import { isStepReady, type PageButton } from "./button-steps"
import { device } from "./device"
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
  rowCreated,
  sameValue,
  setValues,
  trashRow,
} from "./databases"
import type { Formula } from "./formula"
import { cachedPages, renamePage, restorePage, trashPage } from "./pages"
import { nameOf, isInTrash, type Page } from "./page-tree"
import {
  TITLE_COLUMN,
  allFilters,
  columnOrder,
  filterTest,
  getValue,
  isComplete,
  cellLink,
  orderedColumns,
  valuesFromFilters,
  type ButtonLook,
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
  /** Ternyata tidak ada yang perlu dikerjakan. */
  idle?: boolean
  /** Gagal di tengah jalan; `undo` tetap berisi yang sempat dikerjakan. */
  error?: unknown
}

/** Halaman yang tombolnya ditekan, dengan kontrol dan tombol di dalamnya. */
export type PageHost = {
  buttons: () => { id: string; button: PageButton }[]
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
const titleOf = nameOf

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
  patch: Values,
  chain: Chain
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
    undos.push(setValues(table, page.id, values, { chain }))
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
  const test = (source: string, what: string) =>
    evaluate(source, what).value === true
  return { tables, reader, button, calculate, text, test }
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

async function fill(row: RowPlace, { values }: StepOf<"fill">, chain: Chain) {
  const { tables, calculate } = await reading(row, values)
  const patch = assign(
    values,
    tables.columns(row.table),
    cachedValues(row.table, row.page.id) ?? {},
    today(),
    calculate()
  )
  return { undo: changeRow(row, patch, chain) ?? undefined }
}

/** Baris baru berisi `patch`. Null bila gagal, dan kegagalannya sudah tampil. */
async function createFilled(
  table: string,
  { [TITLE_COLUMN]: title, ...values }: Values,
  chain: Chain,
  template?: string
): Promise<Page | null> {
  if (!template) return createRow(table, values, titleText(title), chain)
  const pages = cachedPages()
  if (!pages.some((p) => p.id === template)) {
    throw new Error("The template this button uses has been deleted.")
  }
  const id = await createRowFromTemplate(table, template, {}, { chain })
  rowCreated(id)
  const page = cachedPages().find((p) => p.id === id) ?? newRow(table, id)
  // Yang diisi tombolnya mendahului isi templatenya.
  changeRow(
    { table, page },
    title === undefined ? values : { ...values, [TITLE_COLUMN]: title },
    chain
  )
  return page
}

async function add(
  place: Place,
  { table, values, link, template, open }: StepOf<"add">,
  chain: Chain
): Promise<StepResult | null> {
  const columns = columnsOf(table, "adds to")
  const { tables, calculate } = await reading(place, values)
  const patch = assign(values, columns, {}, today(), calculate())
  const page = await createFilled(table, patch, chain, template)
  if (!page) return null
  if (link && isRow(place)) {
    linkRow(place.table, place.page.id, link, { table, page }, chain)
  }
  return {
    message: `Row added to “${tables.title(table)}”.`,
    ...(open ? { open: { row: page.id } } : { added: page.id }),
    undo: () => trashPage(page.id),
  }
}

async function change(
  place: Place,
  step: StepOf<"change">,
  chain: Chain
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
    const page = await createFilled(table, patch, chain)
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
    const undo = changeRow(latest({ table, page }), patch, chain)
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
  if (pages.length === 0)
    return { idle: true, message: `No rows match${where}.` }
  const trashed: Page[] = []
  for (let i = 0; i < pages.length; i += 20) {
    const part = pages.slice(i, i + 20)
    const done = await Promise.all(part.map(({ id }) => trashRow(id)))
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
  if (pages.length === 0)
    return { idle: true, message: `No rows match${where}.` }
  const copies: string[] = []
  const undo = () => Promise.all(copies.map(trashPage))
  try {
    for (const { id } of pages) {
      const copy = await duplicatePage(id)
      rowCreated(copy)
      copies.push(copy)
    }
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
  const column =
    step.column && isRow(place)
      ? columnsOf(place.table, "opens a link of").find(
          (c) => c.id === step.column
        )
      : undefined
  const url =
    typeof text === "string"
      ? cellLink(column ?? { type: "url" }, text)
      : undefined
  if (!url) {
    throw new Error(
      isRow(place)
        ? "There’s no link to open in this row."
        : "There’s no link to open."
    )
  }
  device.openLink(url)
  return {}
}

async function copy(place: Place, { content }: StepOf<"copy">) {
  let text = String(content.value ?? "")
  if (content.kind === "formula") {
    const { text: read } = await reading(place, [content])
    text = read(text, "the copied text")
  }
  if (!text) throw new Error("There’s nothing to copy.")
  await device.copyText(text)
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
  if (!canFill(control)) {
    throw new Error("A button can’t choose rows in a relation control.")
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

/** Isi awal tiap kontrol, dihitung dulu bila berupa rumus. */
async function startingSources(place: Place, controls: Control[]) {
  const written = controls.flatMap((control) =>
    control.formula && canFill(control)
      ? [{ control, content: formula(control.formula) }]
      : []
  )
  const { calculate } = await reading(
    place,
    written.map(({ content }) => content)
  )
  const starts = new Map(controls.map((c) => [c.id, initialSource(c)]))
  for (const { control, content } of written) {
    const { id } = control
    const patch = assign(
      [{ column: id, ...content }],
      [fillableControl(control)],
      {},
      today(),
      calculate()
    )
    starts.set(id, controlSource(control, patch[id] ?? null))
  }
  return starts
}

async function resetControls(
  place: Place,
  { control: id }: Omit<StepOf<"reset">, "kind">
) {
  const controls = isRow(place)
    ? []
    : place.controls().filter((c) => id === undefined || c.id === id)
  if (isRow(place) || (id !== undefined && controls.length === 0)) {
    throw new Error("The control this button resets has been deleted.")
  }
  // Yang belum pernah diisi tersimpan kosong, padahal isinya sudah nilai awal.
  const starts = await startingSources(place, controls)
  const changed = controls.filter((c) => currentSource(c) !== starts.get(c.id))
  for (const { id } of changed) place.setControl(id, starts.get(id)!)
  if (changed.length === 0) return { idle: true, message: "Nothing to reset." }
  return {
    undo: () => {
      const now = new Map(place.controls().map((c) => [c.id, c.value]))
      for (const control of changed) {
        // Yang sudah diubah lagi setelahnya dibiarkan.
        if (now.get(control.id) !== starts.get(control.id)) continue
        place.setControl(control.id, control.value)
      }
    },
  }
}

/** Kembalikan satu kontrol ke isi awalnya, tanpa tombol. */
export const resetControl = (host: PageHost, control: string) =>
  resetControls(host, { control })

async function exportStep(place: Place, step: StepOf<"export">) {
  const { table } = step
  if (!table) throw new Error("Choose a table for this button first.")
  const { rows, columns, title } = await matching(
    place,
    { ...step, table },
    "exports"
  )
  if (rows.length === 0)
    return { idle: true, message: `No rows match in “${title}”.` }
  // Pengekspornya besar dan jarang dipakai.
  const { exportRows } = await import("./export")
  const views = cachedDatabases().find((d) => d.id === table)?.views ?? []
  const name = exportRows(
    title,
    orderedColumns(columns, columnOrder(views)),
    rows
  )
  return { message: `${plural(rows.length, "row")} exported to ${name}.` }
}

async function copyPage(step: StepOf<"copyPage">): Promise<StepResult> {
  const pages = cachedPages()
  const source = pages.find((p) => p.id === step.page)
  if (!source || isInTrash(pages, source.id)) {
    throw new Error("The page this button duplicates has been deleted.")
  }
  const id = await duplicatePage(source.id)
  rowCreated(id)
  return {
    message: `“${titleOf(source)}” was duplicated.`,
    ...(step.open && { open: { page: id } }),
    undo: () => trashPage(id),
  }
}

/** Tombol-tombol yang sedang berjalan, dari yang ditekan pengguna. */
type Chain = readonly string[]
export const columnButton = (table: string, column: string) =>
  `${table}/${column}`

type Target = { id: string; name: string; steps: Step[]; look?: ButtonLook }

/** Jalankan tombol lain, sebagai bagian dari langkah tombol ini. */
async function pressOther(
  place: Place,
  { id, name, steps }: Target,
  chain: Chain
) {
  if (chain.includes(id)) {
    throw new Error(`“${name}” ends up pressing itself.`)
  }
  const ready =
    steps.length > 0 && steps.every((step) => isStepReady(step, !isRow(place)))
  if (!ready) throw new Error(`“${name}” isn’t set up yet.`)
  return runSteps(place, steps, [...chain, id])
}

async function push(
  place: Place,
  step: StepOf<"push">,
  chain: Chain
): Promise<StepResult> {
  const deleted = "The button this button presses has been deleted."
  /** Satu tombol: hasilnya sama seperti ditekan sendiri. */
  const single = async (at: Place, target: Target): Promise<StepResult> => {
    const disabled = target.look?.disabled
    if (disabled) {
      const { test } = await reading(at, [formula(disabled)])
      if (test(disabled, "“Disable if”")) {
        return {
          idle: true,
          message: `“${target.name}” is disabled right now.`,
        }
      }
    }
    const run = await pressOther(at, target, chain)
    const { messages, idle, undo, open, error } = run
    return {
      message:
        (await ownMessage(at, target.look, run)) ??
        (messages.join(" ") || `“${target.name}” pressed.`),
      idle,
      undo,
      open,
      error,
    }
  }
  if (step.table === undefined && !isRow(place)) {
    const found = place.buttons().find(({ id }) => id === step.button)
    if (!found) throw new Error(deleted)
    const { label, steps, look } = found.button
    const name = label || "New button"
    return single(place, { id: found.id, name, steps, look })
  }

  const table = step.table ?? (place as RowPlace).table
  const column = columnsOf(table, "presses buttons in").find(
    (c) => c.id === step.button && c.type === "button"
  )
  if (!column) throw new Error(deleted)
  const { name, steps = [], look, error: broken } = column
  if (broken) throw new Error(`“${name}” can’t be pressed. ${broken}`)
  const target = { id: columnButton(table, column.id), name, steps, look }
  if (step.table === undefined) {
    return single(latest(place as RowPlace), target)
  }

  const { rows, title } = await matching(place, { ...step, table }, "presses")
  if (rows.length === 0)
    return { idle: true, message: `No rows match in “${title}”.` }
  const undos: (() => unknown)[] = []
  let pressed = 0
  let skipped = 0
  let error: unknown
  for (const { page } of rows) {
    // Tekanan sebelumnya bisa membuang baris ini, atau mematikan tombolnya.
    if (
      !currentTables()
        .rowPages(table)
        .some((p) => p.id === page.id)
    )
      continue
    const at = latest({ table, page })
    if (look?.disabled) {
      const { test } = await reading(at, [formula(look.disabled)])
      if (test(look.disabled, "“Disable if”")) {
        skipped++
        continue
      }
    }
    const result = await pressOther(at, target, chain)
    if (result.undo) undos.unshift(result.undo)
    error = result.error
    if (error !== undefined) break
    pressed++
  }
  return {
    message:
      `“${name}” pressed in ${plural(pressed, "row")} of “${title}”.` +
      (skipped > 0 ? ` ${skipped} skipped because it’s disabled there.` : ""),
    idle: pressed === 0,
    undo: undos.length > 0 ? () => inTurn(undos) : undefined,
    error,
  }
}

async function inTurn(undos: (() => unknown)[]) {
  for (const undo of undos) await undo()
}

async function page(step: StepOf<"page">): Promise<StepResult | null> {
  const made = await createTemplatePage(step.parent, step.template)
  if (!made) return null
  const { id, created } = made
  if (created) rowCreated(id)
  const title = cachedPages().find((p) => p.id === id)?.title || "Untitled"
  return {
    message: created ? `“${title}” created.` : `“${title}” already exists.`,
    ...(step.open && { open: { page: id } }),
    ...(created && { undo: () => trashPage(id) }),
  }
}

async function runStep(
  place: Place,
  step: Step,
  chain: Chain
): Promise<StepResult | null> {
  switch (step.kind) {
    case "fill":
      return isRow(place) ? fill(latest(place), step, chain) : {}
    case "add":
      return add(place, step, chain)
    case "change":
      return change(place, step, chain)
    case "duplicate":
      return duplicate(place, step)
    case "delete":
      return remove(place, step)
    case "show": {
      const { pages, where } = await picked(place, step, "opens a row of")
      if (pages.length === 0)
        return { idle: true, message: `No rows match${where}.` }
      return { open: { row: pages[0].id } }
    }
    case "open":
      return openLink(place, step)
    case "copy":
      return copy(place, step)
    case "page":
      return page(step)
    case "copyPage":
      return copyPage(step)
    case "control":
      return fillControl(place, step)
    case "reset":
      return resetControls(place, step)
    case "export":
      return exportStep(place, step)
    case "push":
      return push(place, step, chain)
  }
}

/**
 * Jalankan langkah-langkah sebuah tombol. Berhenti di langkah pertama yang
 * gagal; yang sudah dikerjakan tetap dilaporkan supaya bisa diurungkan.
 */
export async function runSteps(place: Place, steps: Step[], chain: Chain) {
  const results: StepResult[] = []
  let error: unknown
  let complete = false
  try {
    const current = isRow(place) ? steps : currentTables().currentSteps(steps)
    for (const step of current) {
      const result = await runStep(place, step, chain)
      if (!result) break
      results.push(result)
      error = result.error
      if (error !== undefined) break
    }
    complete = error === undefined && results.length === current.length
  } catch (caught) {
    error = caught
  }
  const undos = results.flatMap(({ undo }) => undo ?? []).reverse()
  return {
    results,
    /** Semua langkahnya berhasil. */
    complete,
    idle: results.length > 0 && results.every((result) => result.idle),
    messages: results.flatMap(({ message }) => message ?? []),
    undo: undos.length > 0 ? () => inTurn(undos) : undefined,
    open: results.findLast((result) => result.open)?.open,
    error,
  }
}

/**
 * Pesan yang ditulis pengguna untuk tombolnya. Hanya bila tombolnya memang
 * mengerjakan sesuatu; selebihnya laporan yang biasa lebih jujur.
 */
async function ownMessage(
  place: Place,
  look: ButtonLook | undefined,
  { complete, idle }: { complete: boolean; idle: boolean }
): Promise<string | undefined> {
  const message = look?.message
  if (!message || !complete || idle) return undefined
  let result = String(message.value ?? "")
  if (message.kind === "formula") {
    try {
      const { text } = await reading(place, [message])
      result = text(result, "the message")
    } catch {
      // Langkahnya sudah berhasil; rumus yang rusak tidak membatalkannya.
      return undefined
    }
  }
  return result.trim().slice(0, 300) || undefined
}

/** Tombol yang sedang berjalan. */
const pressing = new Set<Promise<unknown>>()
/** Aturan yang dipicu tombol menunggu semua langkah tombolnya selesai. */
export async function buttonsDone() {
  while (pressing.size > 0) await Promise.all(pressing)
}

export type Pressed = Awaited<ReturnType<typeof pressButton>>

/** `id` mengenali tombolnya, supaya ia tidak menekan dirinya sendiri. */
export function pressButton(place: Place, target: Omit<Target, "name">) {
  const run = press(place, target)
  const settled: Promise<unknown> = run
    .catch(() => {})
    .then(() => pressing.delete(settled))
  pressing.add(settled)
  return run
}

async function press(place: Place, { id, steps, look }: Omit<Target, "name">) {
  const run = await runSteps(place, steps, [id])
  const { results, messages, undo, open, error } = run
  // Yang hanya mengisi barisnya sendiri atau kontrol juga harus bisa diurungkan.
  if (messages.length === 0 && undo) {
    messages.push(
      isRow(place) ? `“${titleOf(place.page)}” updated.` : "Controls updated."
    )
  }
  // Halaman yang langsung terbuka sudah menunjukkan hasilnya sendiri.
  const silent = steps.length === 1 && open?.page !== undefined
  return {
    message:
      (await ownMessage(place, look, run)) ??
      (silent ? "" : messages.join(" ")),
    /** Hanya bila tombolnya memang cuma menambah satu baris. */
    added: steps.length === 1 ? results[0]?.added : undefined,
    open: error === undefined ? open : undefined,
    undo,
    error,
  }
}
