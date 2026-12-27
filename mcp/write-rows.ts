import { pressButton, type PageHost } from "../src/lib/buttons"
import {
  cachedValues,
  createRows,
  loadTables,
  numberNewRows,
  setCell,
  setValues,
} from "../src/lib/databases"
import { loadContent } from "../src/lib/documents"
import { controlsIn } from "../src/lib/page-formulas"
import type { Page } from "../src/lib/page-tree"
import {
  cachedPages,
  fetchAllPages,
  renamePage,
  trashPage,
} from "../src/lib/pages"
import {
  dataColumns,
  getValue,
  isStored,
  sameValue,
  type ButtonLook,
  type Column,
  type Step,
  type Value,
  type Values,
  isOff,
} from "../src/lib/table"
import { createRowFromTemplate } from "../src/lib/templates"
import { plural } from "../src/lib/utils"
import { inParts, settle, takeNotes, type Change } from "./changes"
import { cellText, exactText, lines, titleOf } from "./read"
import { buttonsIn } from "./describe"
import { findRowTemplate } from "./templates"
import {
  keepFiles,
  readInputs,
  shownLinks,
  type Cell,
  type Inputs,
} from "./values"
import { ToolError, Workspace } from "./workspace"
import {
  refuseLocked,
  refuseLockedRows,
  saveBlocks,
  withControl,
} from "./write-pages"

// Alat yang mengubah baris tabel dan menekan tombol.

/** Selebihnya hanya dihitung, supaya jawabannya tetap ringkas. */
const MAX_SHOWN = 20
/** Server menerima 300 permintaan semenit, dan tiap baris satu permintaan. */
const MAX_CHANGED = 200

// ── Isi baris sebelum dan sesudah ────────────────────────────────────────────

type Shown = Map<string, string>
const NOTHING: Shown = new Map()

/** Isi semua kolom baris-baris ini seperti yang dibaca agen, dari server. */
async function readRows(table: string, rows: string[]) {
  const space = await Workspace.open()
  const reader = await space.reader(space.tables.needs(table))
  const labels = space.labels(table)
  const columns = dataColumns(space.tables.columns(table)).filter(
    (c) => c.type !== "updated" && !c.error
  )
  const wanted = new Set(rows)
  return new Map(
    space.pages
      .filter((page) => wanted.has(page.id))
      .map((page): [string, Shown] => {
        const row = reader.row(table, page)
        return [
          page.id,
          new Map(columns.map((c) => [labels.get(c.id)!, cellText(c, row)])),
        ]
      })
  )
}

const quoted = (text = "") => text || "(empty)"
/** "[Status]: Unpaid → Paid", juga untuk kolom yang ikut berubah. */
const differences = (before: Shown = NOTHING, after: Shown = NOTHING) =>
  [...after]
    .filter(([name, text]) => (before.get(name) ?? "") !== text)
    .map(
      ([name, text]) =>
        `[${name}]: ${quoted(before.get(name))} → ${quoted(text)}`
    )
    .join("; ")

const listed = (items: string[]) => [
  ...items.slice(0, MAX_SHOWN),
  ...(items.length > MAX_SHOWN
    ? [`… and ${items.length - MAX_SHOWN} more.`]
    : []),
]

// ── Mengubah sel ─────────────────────────────────────────────────────────────

/** Tabel yang isinya ikut dibaca atau diubah saat kolom-kolom ini diisi. */
export const linkedTables = (columns: Column[]) =>
  columns.flatMap(({ relation }) => relation?.table ?? [])

export function refuseLockedLinks(space: Workspace, cells: Cell[]) {
  for (const { column } of cells) {
    // Sisi balik sebuah relasi disimpan di baris-baris tabel seberang.
    if (column.relation?.column) refuseLockedRows(space, column.relation.table)
  }
}

/** Isi sel-sel sebuah baris; aturan tabelnya ikut berjalan. */
export function changeRow(
  table: string,
  row: Page,
  cells: Cell[],
  change: Change
) {
  const values: Values = {}
  for (const { column, value } of cells) {
    if (column.type === "title") {
      const before = row.title ?? ""
      const title = String(value ?? "")
      renamePage(row.id, title)
      change.undoWith(() => {
        const now = cachedPages().find((p) => p.id === row.id)?.title
        // Yang sudah diganti lagi setelahnya dibiarkan.
        if (now === title) renamePage(row.id, before)
      })
    } else if (column.type !== "relation") {
      values[column.id] = value
    } else {
      changeLinks(table, row, column, value, change)
    }
  }
  if (Object.keys(values).length > 0) {
    change.undoWith(setValues(table, row.id, values))
  }
}

function changeLinks(
  table: string,
  row: Page,
  column: Column,
  value: Value,
  change: Change
) {
  const { relation } = column
  if (!relation?.column) {
    change.undoWith(setCell(table, row.id, column, value) ?? (() => {}))
    return
  }
  const links = (id: string) => {
    const linked = cachedValues(relation.table, id)?.[relation.column!]
    return Array.isArray(linked) && linked.includes(row.id)
  }
  const before = (column.options ?? [])
    .map(({ id }) => id)
    .filter((id) => links(id))
  setCell(table, row.id, column, value)
  change.undoWith(async () => {
    await loadTables([relation.table])
    setCell(table, row.id, column, before)
  })
}

// ── Menambah ─────────────────────────────────────────────────────────────────

export async function addRows(
  {
    table: reference,
    rows,
    template: wantedTemplate,
  }: { table: string; rows: Inputs[]; template?: string },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const { id: table } = space.table(reference)
  refuseLockedRows(space, table)
  const added = rows.map((inputs) => readInputs(space, table, inputs))
  added.forEach((cells) => refuseLockedLinks(space, cells))
  const template =
    wantedTemplate === undefined
      ? undefined
      : findRowTemplate(space, table, wantedTemplate).id
  const columns = space.tables.columns(table)
  await loadTables([...new Set([table, ...linkedTables(columns)])])

  let ids: string[] = []
  const track = (id: string) => change.undoWith(() => trashPage(id))
  if (template) {
    for (let i = 0; i < rows.length; i++) {
      const id = await createRowFromTemplate(table, template, {})
      ids.push(id)
      track(id)
    }
  } else {
    const isOwn = ({ column }: Cell) =>
      column.type !== "title" && isStored(column)
    ids = await createRows(
      table,
      added.map((cells) => ({
        title: String(
          cells.find(({ column }) => column.type === "title")?.value ?? ""
        ),
        values: Object.fromEntries(
          cells.filter(isOwn).map(({ column, value }) => [column.id, value])
        ),
      }))
    )
    ids.forEach(track)
  }
  // Yang baru dibuat belum ada di ingatan.
  await Promise.all([fetchAllPages(), loadTables([table])])
  const pages = new Map(cachedPages().map((page) => [page.id, page]))
  await inParts(
    ids.map((id, i) => [pages.get(id)!, added[i]] as const),
    ([page, cells]) =>
      changeRow(
        table,
        page,
        template
          ? cells
          : cells.filter(
              ({ column }) => column.type !== "title" && !isStored(column)
            ),
        // Membuang barisnya sudah mengurungkan semuanya.
        { undos: [], changed: false, undoWith: () => {} }
      )
  )
  if (columns.some(({ type }) => type === "serial")) {
    await numberNewRows(table)
    await settle()
  }

  const after = await readRows(table, ids)
  return lines(
    `Added ${plural(ids.length, "row")} to “${space.title(table)}”:`,
    listed(
      ids.map((id) => {
        const [name, ...cells] = [...(after.get(id) ?? NOTHING)]
        const filled = cells
          .filter(([, text]) => text !== "")
          .map(([label, text]) => `[${label}]: ${text}`)
        return `- ${name?.[1] || "Untitled"} (${id})${filled.length > 0 ? ` — ${filled.join("; ")}` : ""}`
      })
    )
  )
}

// ── Mengubah ─────────────────────────────────────────────────────────────────

export async function updateRows(
  {
    table: reference,
    rows: named,
    where,
    values,
    confirm_rows: confirmed,
  }: {
    table: string
    rows?: { row: string; values: Inputs }[]
    where?: string
    values?: Inputs
    confirm_rows?: number
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const { id: table } = space.table(reference)
  refuseLockedRows(space, table)
  if ((named === undefined) === (where === undefined)) {
    throw new ToolError(
      "Give either rows, or where with values to change every matching row."
    )
  }
  if (where !== undefined && !values) {
    throw new ToolError("“where” also needs values.")
  }
  if (named && (values || confirmed !== undefined)) {
    throw new ToolError("values and confirm_rows only go with where.")
  }
  const condition =
    where === undefined ? undefined : space.condition(where, table)
  const { tables } = space
  const reader = await space.reader([
    ...tables.needs(table),
    ...linkedTables(tables.columns(table)),
    ...(condition?.needs ?? []),
  ])

  let wanted: { page: Page; cells: Cell[] }[]
  if (condition) {
    const cells = readInputs(space, table, values!, true)
    wanted = tables
      .rowPages(table)
      .filter(
        (page) => reader.evaluate({ table, page }, condition.formula) === true
      )
      .map((page) => ({ page, cells }))
  } else {
    wanted = named!.map(({ row, values }) => ({
      page: space.row(table, row),
      cells: readInputs(space, table, values, true),
    }))
    const twice = wanted.find(
      ({ page }, i) => wanted.findIndex((w) => w.page === page) !== i
    )
    if (twice) {
      throw new ToolError(`“${titleOf(twice.page)}” is listed twice.`)
    }
  }
  if (wanted.length === 0) return "No rows match, so nothing was changed."

  const changes = wanted.flatMap(({ page, cells }) => {
    const row = reader.row(table, page)
    const different = cells
      .map((cell) =>
        cell.column.type === "file"
          ? {
              ...cell,
              value: keepFiles(
                cell.column,
                getValue(row, cell.column),
                cell.value
              ),
            }
          : cell
      )
      .filter(
        ({ column, value }) =>
          !sameValue(shownLinks(column, getValue(row, column)), value)
      )
    return different.length > 0 ? [{ page, cells: different, row }] : []
  })
  if (changes.length === 0) {
    return `${plural(wanted.length, "row")} already ${wanted.length === 1 ? "has" : "have"} these values, so nothing was changed.`
  }
  for (const { page, cells } of changes) {
    // Kolomnya boleh diisi bila hanya tulisannya yang dikunci; judulnya tidak.
    const titled = cells.some(({ column }) => column.type === "title")
    refuseLocked(space, page, !titled)
    refuseLockedLinks(space, cells)
  }
  for (const { page, cells, row } of changes) {
    const off = cells.find(({ column }) => isOff(row, column))
    if (!off) continue
    const labels = space.labels(table)
    throw new ToolError(
      `[${labels.get(off.column.id)}] is disabled for “${titleOf(page)}” (${page.id}) right now, so nothing was changed. read_table shows when that is.`
    )
  }

  // Banyak baris sekaligus: hitung dulu, simpan setelah jumlahnya disetujui.
  if (condition && confirmed !== changes.length) {
    const labels = space.labels(table)
    const matching = `${plural(wanted.length, "row")} match${wanted.length === 1 ? "es" : ""}, and ${changes.length} would change`
    return lines(
      `Nothing has been saved. ${confirmed === undefined ? `${matching}:` : `You confirmed ${confirmed}, but now ${matching}:`}`,
      listed(
        changes.map(
          ({ page, cells, row }) =>
            `- ${titleOf(page)} (${page.id}) — ${cells
              .map(
                ({ column, value }) =>
                  `[${labels.get(column.id)}]: ${quoted(cellText(column, row))} → ${quoted(exactText(column, value))}`
              )
              .join("; ")}`
        )
      ),
      changes.length > MAX_CHANGED
        ? `At most ${MAX_CHANGED} rows can be changed at once. Narrow “where” down first.`
        : `To save this, call update_rows again with confirm_rows: ${changes.length}. If the user hasn’t asked for exactly this, check with them first.`
    )
  }

  const ids = changes.map(({ page }) => page.id)
  const before = await readRows(table, ids)
  await inParts(changes, ({ page, cells }) =>
    changeRow(table, page, cells, change)
  )
  const after = await readRows(table, ids)
  return lines(
    `Changed ${plural(ids.length, "row")} of “${space.title(table)}”:`,
    listed(
      changes.map(
        ({ page }) =>
          `- ${titleOf(page)} (${page.id}) — ${differences(before.get(page.id), after.get(page.id)) || "no visible change"}`
      )
    )
  )
}

// ── Menekan tombol ───────────────────────────────────────────────────────────

type Button = { id: string; name: string; steps: Step[]; look?: ButtonLook }

export function choose(buttons: Button[], wanted: string, page: Page): Button {
  const name = wanted
    .trim()
    .replace(/^\[(.*)\]$/, "$1")
    .toLowerCase()
  const found = buttons.filter(
    (b) => b.id === wanted.trim() || b.name.trim().toLowerCase() === name
  )
  if (found.length === 1) return found[0]
  const list = buttons.map((b) => `${b.name || "Untitled"} (${b.id})`)
  throw new ToolError(
    found.length > 1
      ? `${found.length} buttons on “${titleOf(page)}” are called “${wanted}”. Use an ID: ${list.join(", ")}`
      : `“${titleOf(page)}” has no “${wanted}” button. Buttons: ${list.join(", ") || "none"}`
  )
}

/** Yang ditanyakan aplikasinya sebelum tombolnya berjalan. */
function question({ name, look }: Button) {
  if (look?.confirm === undefined) return undefined
  return `Nothing has happened yet. “${name}” asks first: “${look.confirm || "Do you want to run this button?"}” Ask the user, then call press_button again with confirmed: true.`
}

export async function pressNamed(
  {
    button: wanted,
    page: reference,
    table: home,
    confirmed = false,
  }: { button: string; page: string; table?: string; confirmed?: boolean },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const page =
    home === undefined
      ? space.page(reference)
      : space.row(space.table(home).id, reference)
  const table =
    space.isTable(page.parent) && !page.template ? page.parent! : undefined
  const columns = (table ? space.tables.columns(table) : [])
    .filter((c) => c.type === "button")
    .map(({ id, name, steps = [], look }): Button => ({
      id,
      name,
      steps,
      look,
    }))
  const current = await loadContent(page.id)
  const blocks = buttonsIn(current.value).map(({ id, button }): Button => ({
    id,
    name: button.label,
    steps: button.steps,
    look: button.look,
  }))
  const button = choose([...columns, ...blocks], wanted, page)
  if (button.steps.some(({ kind }) => kind === "export")) {
    throw new ToolError(
      `“${button.name}” downloads a file, so it only works in the app.`
    )
  }
  const inRow = columns.includes(button)
  // Tombol di kolom tabel tetap berjalan di tabel yang dikunci, seperti di
  // aplikasi; yang di halaman tidak.
  if (!inRow) refuseLocked(space, page, true)
  const ask = confirmed ? undefined : question(button)
  if (ask) return ask

  // Ditekan seperti oleh tombol lain, supaya yang mati atau rusak ditolak.
  const step: Step = { kind: "push", button: button.id }
  const press = { id: "mcp", steps: [step] }
  if (inRow) {
    const before = await readRows(table!, [page.id])
    const result = await pressButton({ table: table!, page }, press)
    if (result.undo) change.undoWith(result.undo)
    await settle()
    const after = await readRows(table!, [page.id])
    if (result.error !== undefined) throw result.error
    const changed = differences(before.get(page.id), after.get(page.id))
    return lines(
      result.message || `“${button.name}” pressed.`,
      changed && `“${titleOf(page)}” — ${changed}`,
      ...outcome(result.open)
    )
  }

  // Kontrol yang diisi tombolnya tersimpan di isi halamannya.
  let content = current.value
  const host: PageHost = {
    buttons: () => buttonsIn(content),
    controls: () => controlsIn(content),
    setControl: (id, value) => {
      content = withControl(content, id, value)
    },
  }
  const result = await pressButton(host, press)
  const { undo } = result
  if (undo) {
    change.undoWith(async () => {
      const latest = await loadContent(page.id)
      content = latest.value
      await undo()
      if (content !== latest.value) {
        await saveBlocks(space, page, latest, content)
      }
    })
  }
  if (content !== current.value) {
    await saveBlocks(space, page, current, content)
  }
  if (result.error !== undefined) throw result.error
  return lines(
    result.message || `“${button.name}” pressed.`,
    ...outcome(result.open)
  )
}

/** Yang di aplikasi terlihat di layar setelah tombolnya ditekan. */
function outcome(open?: { row?: string; page?: string }): string[] {
  const id = open?.row ?? open?.page
  const page = cachedPages().find((p) => p.id === id)
  return [
    ...takeNotes(),
    ...(id ? [`It opens “${page ? titleOf(page) : "Untitled"}” (${id}).`] : []),
  ]
}
