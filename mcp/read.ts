import { iconText } from "../src/lib/icons"
import { hasCome } from "../src/lib/automation"
import { searchContents } from "../src/lib/backlinks"
import { snippet } from "../src/lib/block-text"
import {
  DASHBOARD,
  DATABASE,
  FORMULA,
  syncedRefs,
  visitNodes,
} from "../src/lib/blocks"
import { formatRange, shiftRange, thisMinute } from "../src/lib/calendar"
import { axisText, chartData, chartOf, scatterData } from "../src/lib/chart"
import { controlColumn } from "../src/lib/controls"
import { parseCards } from "../src/lib/dashboard"
import { formulaTester } from "../src/lib/databases"
import { loadContent, type Blocks } from "../src/lib/documents"
import { fetchFavorites } from "../src/lib/favorites"
import { fileName } from "../src/lib/file-ref"
import { FUNCTIONS, type Formula } from "../src/lib/formula"
import { blocksToMarkdown } from "../src/lib/markdown-page"
import { controlsIn, formulaText, readFormat } from "../src/lib/page-formulas"
import { layoutOf, lockOf } from "../src/lib/page-layout"
import {
  nameOf,
  buildTree,
  isInTrash,
  type Page,
  type PageNode,
} from "../src/lib/page-tree"
import { pivotData, pivotOf } from "../src/lib/pivot"
import { footerText } from "../src/lib/summary"
import {
  displayColumn,
  applyView,
  columnOrder,
  dataColumns,
  getValue,
  orderedColumns,
  plainValue,
  searchRows,
  visibleColumns,
  type Column,
  type Row,
  type Sort,
  type Value,
  type View,
} from "../src/lib/table"
import { resultText, type PageFormula } from "../src/lib/tables"
import { plural } from "../src/lib/utils"
import { Describer, buttonsIn } from "./describe"
import { lookOf } from "./look"
import { openReminders } from "./reminders-due"
import { ToolError, Workspace } from "./workspace"

// Alat yang hanya membaca. Hasilnya tulisan yang ringkas, karena semuanya masuk
// ke ingatan agen.

/** Kira-kira 12.000 token; Claude Code memotong jawaban di 25.000. */
const MAX_TEXT = 40_000
const MAX_CELL = 500

export const titleOf = nameOf
const iconOf = ({ icon }: Page) => iconText(icon) && `${iconText(icon)} `
export const lines = (...parts: (string | false | undefined | string[])[]) =>
  parts
    .flat()
    .filter((part): part is string => typeof part === "string")
    .join("\n")

// ── Halaman ──────────────────────────────────────────────────────────────────

export async function search({
  query,
  limit = 20,
}: {
  query: string
  limit?: number
}): Promise<string> {
  const text = query.trim()
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) throw new ToolError("Write what to look for.")
  const [space, contents] = await Promise.all([
    Workspace.open(),
    text.length >= 2 ? searchContents(text) : [],
  ])
  const active = space.pages.filter((p) => !isInTrash(space.pages, p.id))
  const byTitle = active
    .filter((page) => {
      const title = titleOf(page).toLowerCase()
      return words.every((word) => title.includes(word))
    })
    .sort((a, b) => b.updated.localeCompare(a.updated))
  const found = [
    ...byTitle.map((page) => ({ page, text: "" })),
    ...contents.flatMap(({ page: id, text }) => {
      const page = active.find((p) => p.id === id)
      return page && !byTitle.includes(page) ? [{ page, text }] : []
    }),
  ]
  if (found.length === 0) {
    return `Nothing found for “${text}”. Titles and page text are searched; for table cells, use query_rows with search.`
  }
  return lines(
    `${plural(found.length, "result")}${found.length > limit ? `, the first ${limit} shown` : ""}`,
    found
      .slice(0, limit)
      .map(
        ({ page, text: body }) =>
          `- ${kindOf(space, page)}: ${space.place(page)}` +
          (body && ` — ${snippet(body, text, 160)}`)
      )
  )
}

export function kindOf(space: Workspace, page: Page) {
  if (page.template) return "template"
  if (space.isTable(page.id)) return "table"
  return space.isTable(page.parent) ? "row" : "page"
}

export async function listPages({
  show = "all",
  under,
  limit = 200,
}: {
  show?: "all" | "favorites" | "recent" | "trash"
  under?: string
  limit?: number
}): Promise<string> {
  const [space, favorites] = await Promise.all([
    Workspace.open(),
    show === "favorites" ? fetchFavorites() : [],
  ])
  if (show !== "all") {
    if (under) throw new ToolError("“under” only works with show: all.")
    if (show === "trash") return listTrash(space, limit)
    const active = space.pages.filter(
      (page) => !isInTrash(space.pages, page.id)
    )
    const chosen =
      show === "favorites"
        ? favorites.flatMap((id) => active.find((p) => p.id === id) ?? [])
        : active.toSorted((a, b) => b.updated.localeCompare(a.updated))
    if (chosen.length === 0) return "No pages."
    return lines(
      chosen
        .slice(0, limit)
        .map((page) => `- ${kindOf(space, page)}: ${space.place(page)}`)
    )
  }

  const tree = buildTree(space.pages)
  let roots: PageNode[] = tree
  if (under) {
    const page = space.page(under)
    if (space.isTable(page.id)) {
      throw new ToolError(`“${titleOf(page)}” is a table. Use query_rows.`)
    }
    const find = (nodes: PageNode[]): PageNode | undefined => {
      for (const node of nodes) {
        const found = node.id === page.id ? node : find(node.children)
        if (found) return found
      }
    }
    roots = find(tree)?.children ?? []
  }
  const list: string[] = []
  const visit = (nodes: PageNode[], depth: number) => {
    for (const node of nodes) {
      const table = space.isTable(node.id)
      const rows =
        table && `, ${plural(space.tables.rowPages(node.id).length, "row")}`
      list.push(
        `${"  ".repeat(depth)}- ${kindOf(space, node)}: ${titleOf(node)} (${node.id})${rows || ""}`
      )
      // Baris tabel bisa ribuan; dibaca lewat query_rows.
      if (!table) visit(node.children, depth + 1)
    }
  }
  visit(roots, 0)
  if (list.length === 0) return "No pages."
  return lines(
    list.slice(0, limit),
    list.length > limit &&
      `… ${list.length - limit} more. Use “under” to list part of the tree.`
  )
}

/** Yang dibuang sendiri; isinya ikut kembali bersamanya. */
function listTrash(space: Workspace, limit: number) {
  const trashed = space.pages
    .filter((page) => page.trashedAt)
    .sort((a, b) => b.trashedAt!.localeCompare(a.trashedAt!))
  if (trashed.length === 0) return "The Trash is empty."
  return lines(
    trashed
      .slice(0, limit)
      .map(
        (page) =>
          `- ${kindOf(space, page)}: ${space.place(page)}, deleted ${formatRange(thisMinute(new Date(page.trashedAt!)))}`
      ),
    trashed.length > limit && `… ${trashed.length - limit} more.`
  )
}

/** Bagian dari tulisan panjang, mulai baris `offset`. */
export function partOf(body: string[], offset: number) {
  const start = Math.min(Math.max(1, offset), body.length)
  let end = start - 1
  for (let size = 0; end < body.length; end++) {
    size += body[end].length + 1
    if (size > MAX_TEXT && end >= start) break
  }
  const isLast = end === body.length
  return {
    isLast,
    lines: [
      ...(start === 1 && isLast
        ? []
        : [`Lines ${start}–${end} of ${body.length}:`]),
      ...body.slice(start - 1, end),
      ...(isLast ? [] : [`… Continue with offset ${end + 1}.`]),
    ],
  }
}

export async function readPage({
  page: reference,
  offset = 1,
}: {
  page: string
  offset?: number
}): Promise<string> {
  const space = await Workspace.open()
  const page = space.page(reference)
  const path = space.path(page)
  const { width, font, small, hideOutline } = layoutOf(page)
  const lock = lockOf(page)
  const head = lines(
    `# ${iconOf(page)}${page.synced ? "Synced block" : titleOf(page)}`,
    [
      `ID ${page.id}`,
      path && `in ${path}`,
      `edited ${formatRange(thisMinute(new Date(page.updated)))}`,
      lock && (lock === "text" ? "text and layout locked" : "locked"),
      page.template && "template",
      width && `${width} width`,
      font && `${font} font`,
      small && "small text",
      hideOutline && "no outline on the side",
      ...lookOf(page),
    ]
      .filter(Boolean)
      .join(" · ")
  )
  if (space.isTable(page.id)) {
    return lines(
      head,
      "This page is a table. Use read_table for its columns and views, and query_rows for its rows."
    )
  }
  const [{ value }, properties] = await Promise.all([
    loadContent(page.id),
    space.isTable(page.parent) ? rowProperties(space, page) : [],
  ])
  const blocks = value ?? []
  const body = (await pageMarkdown(space, blocks)).split("\n")
  const children = space.pages.filter(
    (p) => p.parent === page.id && !isInTrash(space.pages, p.id)
  )

  const part = partOf(body, offset)
  return lines(
    head,
    properties,
    "",
    body.join("") === "" ? "(The page is empty.)" : part.lines,
    part.isLast && [
      ...shownTables(space, blocks),
      ...section(
        "Buttons on this page (press_button, or set_button to change them):",
        Describer.ofPage(space, blocks).buttons(buttonsIn(blocks))
      ),
      ...section(
        "Synced blocks on this page (read them with read_page):",
        syncedRefs(blocks).map((id) => `- ${id}`)
      ),
      ...section(
        "Pages inside this page:",
        children.map((p) => `- ${kindOf(space, p)}: ${titleOf(p)} (${p.id})`)
      ),
    ]
  )
}

/** Isi halaman seperti yang dibaca agen, dengan hasil rumusnya. */
export const pageMarkdown = async (space: Workspace, blocks: Blocks) =>
  blocksToMarkdown(blocks, {
    title: space.title,
    formula: await formulas(space, blocks),
  })

export const section = (title: string, items: string[]) =>
  items.length > 0 ? ["", title, ...items] : []

/** Kolom sebuah baris beserta isinya. */
async function rowProperties(space: Workspace, page: Page): Promise<string[]> {
  const table = page.parent!
  const reader = await space.reader(space.tables.needs(table))
  const row = reader.row(table, page)
  const labels = space.labels(table)
  const columns = orderedColumns(
    space.tables.columns(table),
    columnOrder(space.config(table).views)
  )
  // Nama barisnya sudah disebut, kecuali bila diambil dari kolom lain.
  const named = displayColumn(columns)?.type === "title"
  return [
    `${page.template ? "Template" : "Row"} of the table “${space.title(table)}” (${table}):`,
    ...dataColumns(columns)
      .filter((column) => !named || column.type !== "title")
      .map((column) => {
        const value = getValue(row, column)
        const list = Array.isArray(value) ? value : []
        // ID-nya dibutuhkan untuk membuka baris atau file yang terhubung.
        const shown =
          column.type === "relation"
            ? list.map((id) => `${space.title(id)} (${id})`).join(", ")
            : column.type === "file"
              ? list.map((url) => `${fileName(url)} (${url})`).join(", ")
              : cellText(column, row)
        return `- [${labels.get(column.id)}]: ${column.error ? `broken: ${column.error}` : shown}`
      }),
  ]
}

/** Rumus di tengah tulisan dengan nama kolom dan hasilnya. */
async function formulas(space: Workspace, blocks: Blocks) {
  const controls = controlsIn(blocks)
  const columns = controls.map(controlColumn)
  const compiled = new Map<string, PageFormula>()
  visitNodes(blocks, ({ type, props }) => {
    if (type !== FORMULA) return
    const source = String((props as { formula?: string }).formula ?? "")
    compiled.set(source, space.tables.pageFormula(source, columns))
  })
  if (compiled.size === 0) return undefined
  const labels = space.labels(undefined, columns)
  const reader = await space.reader(
    [...compiled.values()].flatMap(({ needs }) => needs)
  )
  return (props: Record<string, unknown>) => {
    const source = String(props.formula ?? "")
    const found = compiled.get(source)!
    return {
      source: space.editable(source, labels),
      result: found.error
        ? `Error: ${found.error}`
        : formulaText(found, reader, controls, readFormat(props.format)),
    }
  }
}

/** Tabel dan tampilan di halaman, juga yang ada di blok ringkasan. */
function shownTables(space: Workspace, blocks: Blocks): string[] {
  const shown = new Set<string>()
  const add = (table: string, id: string) => {
    const views = space.config(table)?.views ?? []
    const view = views.find((v) => v.id === id) ?? views[0]
    const name = space.title(table)
    if (!name) return
    shown.add(
      `- ${name}${view ? `, view “${view.name || "Untitled"}” (${view.type})` : ""}: table ${table}${view ? `, view ${view.id}` : ""}`
    )
  }
  visitNodes(blocks, ({ type, props }) => {
    const { databaseId, viewId, cards } = (props ?? {}) as Record<
      string,
      unknown
    >
    if (type === DATABASE) add(String(databaseId), String(viewId ?? ""))
    if (type === DASHBOARD) {
      parseCards(cards).forEach((card) => add(card.table, card.view))
    }
  })
  return section("Tables shown on this page (read them with query_rows):", [
    ...shown,
  ])
}

// ── Tabel ────────────────────────────────────────────────────────────────────

export async function readTable({ table }: { table: string }): Promise<string> {
  const space = await Workspace.open()
  const page = space.table(table)
  const describe = new Describer(space, page.id)
  const { views } = space.config(page.id)
  const path = space.path(page)
  const templates = space.pages.filter(
    (p) => p.parent === page.id && p.template && !p.trashedAt
  )
  return lines(
    `# ${iconOf(page)}${titleOf(page)}`,
    `Table ${page.id}${path && ` in ${path}`} · ${plural(space.tables.rowPages(page.id).length, "row")}`,
    section(
      "Columns:",
      describe.columns.map((c) => describe.column(c))
    ),
    describe.rowOrder(),
    section(
      "Views, the first is the default:",
      views.map((v) => describe.view(v))
    ),
    section("Rules:", describe.automations()),
    section(
      "Row templates:",
      templates.map((p) => `- ${titleOf(p)} (${p.id})`)
    )
  )
}

const NO_VIEW: View = {
  id: "",
  name: "",
  type: "table",
  filters: [],
  sorts: [],
}

export function findView(views: View[], wanted: string): View {
  const id = views.find((view) => view.id === wanted)
  const name = wanted.trim().toLowerCase()
  const named = views.filter((view) => view.name.toLowerCase() === name)
  if (id ?? named[0]) return id ?? named[0]
  throw new ToolError(
    `There’s no “${wanted}” view. Views: ${views.map((v) => `${v.name} (${v.id})`).join(", ")}`
  )
}

/** Tanpa sisa hitungan seperti 388500.00000000006. */
export const exactText = (column: Column, value: Value) =>
  plainValue(
    column,
    typeof value === "number" && !Number.isInteger(value)
      ? Number(value.toPrecision(15))
      : value
  )

export function cellText(column: Column, row: Row): string {
  const text = exactText(column, getValue(row, column))
  return text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text
}

const csv = (cells: string[]) =>
  cells
    .map((text) =>
      /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
    )
    .join(",")

export async function queryRows({
  table,
  view: wantedView,
  where,
  search: words,
  sort,
  columns: wantedColumns,
  limit = 50,
  offset = 0,
}: {
  table: string
  view?: string
  where?: string
  search?: string
  sort?: { column: string; direction?: "asc" | "desc" }[]
  columns?: string[]
  limit?: number
  offset?: number
}): Promise<string> {
  const space = await Workspace.open()
  const { id } = space.table(table)
  const { tables } = space
  const { views } = space.config(id)
  const chosen = wantedView ? findView(views, wantedView) : NO_VIEW
  const sorts = sort?.map(({ column, direction = "asc" }): Sort => ({
    column: space.column(id, column).id,
    direction,
  }))
  const view = sorts ? { ...chosen, sorts } : chosen
  const condition = where?.trim() ? space.condition(where, id) : undefined

  const all = tables.columns(id)
  const reader = await space.reader([
    ...tables.needs(id),
    ...tables.viewNeeds(id, view),
    ...(condition?.needs ?? []),
  ])
  let rows = applyView(
    tables.rowPages(id).map((page) => reader.row(id, page)),
    view,
    all,
    undefined,
    formulaTester(tables, reader, id)
  )
  if (words) rows = searchRows(rows, words, all)
  if (condition) {
    rows = rows.filter(
      ({ page }) =>
        reader.evaluate({ table: id, page }, condition.formula) === true
    )
  }

  const labels = space.labels(id)
  const columns = wantedColumns
    ? wantedColumns.map((name) => space.column(id, name))
    : dataColumns(
        visibleColumns(
          orderedColumns(all, columnOrder(views, view)),
          view.hidden
        )
      )
  const list: string[] = []
  let size = 0
  for (const row of rows.slice(offset, offset + limit)) {
    const line = csv([row.page.id, ...columns.map((c) => cellText(c, row))])
    size += line.length + 1
    if (size > MAX_TEXT && list.length > 0) break
    list.push(line)
  }
  const last = offset + list.length
  return lines(
    rows.length === 0
      ? "No matching rows."
      : list.length === 0
        ? `Only ${plural(rows.length, "row")}, so nothing from ${offset} on.`
        : list.length === rows.length
          ? plural(rows.length, "row")
          : `Rows ${offset + 1}–${last} of ${rows.length}`,
    list.length > 0 && [
      csv(["id", ...columns.map((c) => labels.get(c.id)!)]),
      ...list,
    ],
    last < rows.length && list.length > 0 && `… Continue with offset ${last}.`,
    ...(offset === 0 && rows.length > 0 ? [totals(view, columns, rows)] : []),
    ...(offset === 0 && rows.length > 0 ? [drawn(view, all, rows)] : [])
  )
}

/** Hitungan di bawah tabelnya, atas semua baris yang cocok. */
function totals(view: View, columns: Column[], rows: Row[]): string[] {
  if (view.type !== "table") return []
  return section(
    "Totals shown under this view:",
    columns.flatMap((column) => {
      const calculation = view.calculations?.[column.id]
      const found =
        !column.error &&
        footerText(
          calculation,
          column,
          rows.map((row) => getValue(row, column))
        )
      return found ? [`- ${column.name}, ${found.label}: ${found.text}`] : []
    })
  )
}

/** Yang digambar tampilan grafik atau pivot. */
function drawn(view: View, columns: Column[], rows: Row[]): string[] {
  if (view.type === "chart") {
    const chart = chartOf(view, columns)
    const title = `Chart “${chart.title}”:`
    if (chart.kind === "scatter") {
      // Barisnya sudah tertulis di atas; di sini cukup sumbunya.
      const { dots, notes } = scatterData(rows, chart)
      const { axes } = chart
      const range = (column: Column, values: number[]) =>
        `- ${column.name}: ${axisText(column, Math.min(...values))} to ${axisText(column, Math.max(...values))}`
      return section(title, [
        plural(dots.length, "dot"),
        ...(axes && dots.length > 0
          ? [
              range(
                axes.x,
                dots.map((d) => d.x)
              ),
              range(
                axes.y,
                dots.map((d) => d.y)
              ),
            ]
          : []),
        ...notes,
      ])
    }
    const { points, series, stacked, comparison, notes } = chartData(
      rows,
      chart
    )
    const { target } = chart
    const lines =
      series.length > 1
        ? [
            csv([
              "",
              ...series.map((s) => s.label),
              ...(stacked ? ["Total"] : []),
            ]),
            ...points.map((p, index) =>
              csv([
                p.label,
                ...series.map((s) => s.format(s.values[index])),
                ...(stacked ? [chart.format(p.value)] : []),
              ])
            ),
          ]
        : points.map((p) => `- ${p.label}: ${chart.format(p.value)}`)
    return section(title, [
      ...lines,
      ...(comparison
        ? [
            `- ${comparison.label}, compared with ${chart.format(comparison.previous)} in ${comparison.previousLabel}${
              comparison.change === null
                ? ""
                : `: ${comparison.change > 0 ? "+" : ""}${Number(comparison.change.toFixed(1))}%`
            }`,
          ]
        : []),
      ...(target === undefined ? [] : [`- Target: ${chart.format(target)}`]),
      ...notes,
    ])
  }
  if (view.type === "pivot") {
    const pivot = pivotOf(view, columns)
    const data = pivotData(rows, pivot, view.sorts)
    const { format } = pivot
    return section(`Pivot “${pivot.title}”:`, [
      csv([
        pivot.down.column.name,
        ...data.columns.map((c) => c.label),
        "Total",
      ]),
      ...data.rows.map((row) =>
        csv([
          row.label,
          ...row.cells.map((cell) => (cell === undefined ? "" : format(cell))),
          format(row.total),
        ])
      ),
      ...(pivot.across
        ? [csv(["Total", ...data.totals.map(format), format(data.total)])]
        : [csv(["Total", format(data.total)])]),
      ...data.notes,
    ])
  }
  return []
}

// ── Hitungan dan pengingat ───────────────────────────────────────────────────

/** "sumif(number, condition)", untuk keterangan alatnya. */
export const FUNCTION_LIST = FUNCTIONS.map(
  ({ names, usage }) => `${names[0]}(${usage})`
).join(", ")

/** Hasilnya persis, supaya bisa dihitung lagi oleh agen. */
const exact = ({ type, format }: Formula, value: Value) =>
  exactText(
    { id: "", name: "", type: "formula", result: type, format } as Column,
    value
  )

export async function calculate({
  formula: source,
}: {
  formula: string
}): Promise<string> {
  const space = await Workspace.open()
  const { formula, needs } = space.compile(source)
  const reader = await space.reader(needs)
  const value = reader.run(formula, () => null)
  const shown = resultText(formula, value)
  if (value === null || shown === "") return "(empty)"
  const raw = exact(formula, value)
  const text = shown === raw ? shown : `${shown}\nExact value: ${raw}`
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text
}

export async function listReminders({
  days = 7,
}: {
  days?: number
}): Promise<string> {
  const space = await Workspace.open()
  const at = await openReminders(space)
  const now = thisMinute()
  const due = at(now)
  const later = at(shiftRange(now, days)).filter(
    (item) => !hasCome(item.from, now)
  )
  const line = ({ page, value, note, late }: (typeof due)[number]) =>
    `- ${late ? "Overdue, " : ""}${formatRange(value)}: ${titleOf(page)} (${page.id})${note && ` — ${note}`}`
  return lines(
    `It is ${formatRange(now)}.`,
    section("Due now:", due.length > 0 ? due.map(line) : ["None."]),
    days > 0 && [
      "",
      `Reminding within ${plural(days, "day")}:`,
      ...(later.length > 0
        ? later.map((item) => line({ ...item, late: false }))
        : ["None."]),
    ]
  )
}
