import { controlPlace } from "../src/lib/controls"
import { planConversion } from "../src/lib/databases"
import { loadContent } from "../src/lib/documents"
import { functionNamed } from "../src/lib/formula-typing"
import { controlsIn } from "../src/lib/page-formulas"
import type { Page } from "../src/lib/page-tree"
import {
  TITLE_COLUMN,
  dataColumns,
  getValue,
  isStored,
  orderInRows,
  placeView,
  removeColumn,
  removeView,
  replaceColumn,
  retargetColumn,
  type Column,
  type Value,
  type Values,
  type View,
} from "../src/lib/table"
import { resultText, reverseColumns } from "../src/lib/tables"
import { plural } from "../src/lib/utils"
import { buildView } from "./build-view"
import type { Change } from "./changes"
import { Describer } from "./describe"
import { readPageIcon } from "./look"
import { Plan, refuseLockedSetup } from "./plan"
import { FUNCTION_LIST, findView, lines, section, titleOf } from "./read"
import { Setup, readOptions, storedType, type Entry } from "./setup"
import type { ColumnChange, NewColumn, RuleInput, ViewInput } from "./shapes"
import { ToolError, Workspace, bare } from "./workspace"

// Alat yang membangun tabel: kolom, tombol, aturan, dan tampilannya.

/** Mengubah isi lebih banyak baris dari ini hanya lewat aplikasinya. */
const MAX_CONVERTED = 200

const onPage = (table: string) =>
  `To show it on a page, put <database table="${table}"/> there with edit_page; add view="…" for one view.`

/** Kolom, tampilan, dan aturan yang baru, seperti yang dibaca read_table. */
function described(
  space: Workspace,
  table: string,
  wanted?: { columns: Set<string>; views: Set<string>; rules: boolean }
) {
  const describe = new Describer(space, table)
  const { views } = space.config(table)
  return [
    section(
      "Columns:",
      describe.columns
        .filter((c) => !wanted || wanted.columns.has(c.id))
        .map((c) => describe.column(c))
    ),
    section(
      "Views:",
      views
        .filter((v) => !wanted || wanted.views.has(v.id))
        .map((v) => describe.view(v))
    ),
    (!wanted || wanted.rules) && section("Rules:", describe.automations()),
  ]
}

/** Kolom yang ikut ditambahkan atau berubah di tabel lain. */
const alsoChanged = (plan: Plan, table: string) => {
  const others = plan.others(table)
  return (
    others.length > 0 &&
    `Also changed: ${others.map((id) => `“${plan.now.title(id)}” (${id})`).join(", ")}.`
  )
}

// ── Membuat ──────────────────────────────────────────────────────────────────

export async function createNewTable(
  {
    title,
    parent: wantedParent,
    icon,
    columns,
    views = [],
    rules = [],
  }: {
    title: string
    parent?: string
    icon?: string
    columns: NewColumn[]
    views?: ViewInput[]
    rules?: RuleInput[]
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const name = title.trim().slice(0, 500)
  if (!name) throw new ToolError("Give the table a title.")
  const parent = wantedParent ? space.page(wantedParent) : null
  if (parent && (space.isTable(parent.id) || parent.synced)) {
    throw new ToolError(
      `“${titleOf(parent)}” is a ${parent.synced ? "synced block" : "table"}. Choose a page to put the table in.`
    )
  }
  const titles = columns.filter(({ type }) => type === "title")
  if (titles.length > 1) {
    throw new ToolError("A table has only one title column.")
  }
  const now = new Date().toISOString()
  const page: Page = {
    id: crypto.randomUUID(),
    title: name,
    icon: icon === undefined ? null : await readPageIcon(icon),
    parent: parent?.id ?? null,
    position: "",
    trashedAt: null,
    created: now,
    updated: now,
  }
  const plan = new Plan(space)
  plan.start(page, {
    columns: [
      {
        id: TITLE_COLUMN,
        name: titles[0]?.name.trim() || "Name",
        type: "title",
      },
    ],
    views: [],
  })
  const setup = new Setup(plan, page.id)
  const entries: Entry[] = []
  for (const column of columns) {
    if (column.type !== "title") entries.push(await setup.add(column))
  }
  await setup.connect(entries)
  await setup.rules(rules)
  /** Yang menyebut kolomnya sendiri sudah memutuskan mana yang tampil. */
  const decided = new Set<string>()
  for (const view of views.length > 0 ? views : [{}]) {
    const id = buildView(plan, page.id, view)
    if (view.columns) decided.add(id)
  }
  setup.arrange(entries, decided)
  plan.check()
  await plan.save(change)
  return lines(
    `Created the table “${name}” (${page.id})${parent ? ` in “${titleOf(parent)}”` : ""}.`,
    ...described(plan.now, page.id),
    alsoChanged(plan, page.id),
    onPage(page.id)
  )
}

/** Tampilan yang kehilangan filter, urutan, atau warna karena kolomnya dibuang. */
function loosened(before: View[], after: View[]): string | false {
  const parts = [
    ["filters", "filter"],
    ["sorts", "sorting"],
    ["colors", "colors"],
  ] as const
  const changed = before.flatMap((view) => {
    const now = after.find((v) => v.id === view.id)
    const lost = parts.flatMap(([key, name]) =>
      now && JSON.stringify(view[key] ?? []) !== JSON.stringify(now[key] ?? [])
        ? name
        : []
    )
    return lost.length > 0 ? `“${view.name}” (${lost.join(", ")})` : []
  })
  return (
    changed.length > 0 &&
    `These views used a removed column and lost part of their setup: ${changed.join("; ")}. Check them with read_table.`
  )
}

// ── Mengubah ─────────────────────────────────────────────────────────────────

/** Isi yang tidak akan terlihat lagi setelah kolomnya diubah. */
type Loss = { what: string; cells: number }

const isFilled = (value: Value) => value !== null && value !== false

export async function updateTable(
  {
    table: reference,
    add = [],
    change: changes = [],
    remove = [],
    rules,
    row_page_order: rowOrder,
    confirm_cells: confirmed,
  }: {
    table: string
    add?: NewColumn[]
    change?: ColumnChange[]
    remove?: string[]
    rules?: RuleInput[]
    row_page_order?: string[]
    confirm_cells?: number
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const { id: table } = space.table(reference)
  refuseLockedSetup(space, table)
  if (
    add.length + changes.length + remove.length === 0 &&
    !rules &&
    !rowOrder
  ) {
    throw new ToolError(
      "Say what to do: add, change, remove, rules, or row_page_order."
    )
  }
  const removed = remove.map((name) => space.column(table, name))
  const changed = changes.map((given) => ({
    given,
    column: space.column(table, given.column),
  }))
  const named = [...removed, ...changed.map(({ column }) => column)]
  const twice = named.find((column, i) => named.indexOf(column) !== i)
  if (twice) {
    throw new ToolError(
      `[${twice.name}] is listed twice. Put everything about it in one item.`
    )
  }
  const reader = await space.reader(space.tables.needs(table))
  const rows = space.pages.filter((p) => p.parent === table && !p.trashedAt)
  const count = (column: Column, test: (value: Value) => boolean) =>
    rows.filter((page) => test(getValue(reader.row(table, page), column)))
      .length
  const losses: Loss[] = []
  const lose = (what: string, cells: number) => {
    if (cells > 0) losses.push({ what, cells })
  }

  const plan = new Plan(space)
  const setup = new Setup(plan, table)
  for (const column of removed) {
    if (column.type === "title") {
      throw new ToolError(
        `[${column.name}] is the name of each row, so it can’t be removed.`
      )
    }
    if (isStored(column)) {
      lose(`[${column.name}] is removed`, count(column, isFilled))
    }
    const reverses = reverseColumns(space.databases, table, column.id)
    plan.change(table, removeColumn(column.id))
    for (const reverse of reverses) {
      plan.change(reverse.table, removeColumn(reverse.column.id))
    }
  }
  const lostSetup =
    removed.length > 0 &&
    loosened(space.config(table).views, plan.config(table).views)

  const entries: Entry[] = []
  for (const { given, column } of changed) {
    let id = column.id
    const type = given.type && storedType(given.type)
    if (type && type !== column.type) {
      const { options } = given
      const converted = await convert(plan, table, column, type)
      lose(
        `[${column.name}] becomes ${given.type}, and this can’t be converted`,
        converted.lost
      )
      id = converted.column.id
      if (options) {
        // Pilihan dari isinya yang tidak disebut ikut hilang.
        const kept = new Set(
          readOptions(options, converted.column.options).map((o) => o.id)
        )
        const gone = Object.values(converted.values).filter(
          (value) => ![value].flat().every((v) => kept.has(String(v)))
        )
        lose(`[${column.name}] has values that aren’t in options`, gone.length)
      }
    } else if (given.options) {
      const kept = new Set(
        readOptions(given.options, column.options).map((o) => o.id)
      )
      const gone = (column.options ?? []).filter((o) => !kept.has(o.id))
      const uses = (value: Value) =>
        gone.some((o) => [value].flat().includes(o.id))
      lose(
        `[${column.name}] loses ${gone.map((o) => `“${o.name}”`).join(", ")}`,
        count(column, uses)
      )
    }
    entries.push(await setup.change(id, given))
  }
  const added: Entry[] = []
  for (const column of add) added.push(await setup.add(column))
  entries.push(...added)
  await setup.connect(entries)
  if (rules) await setup.rules(rules)
  setup.arrange(entries)
  if (rowOrder) {
    const chosen = rowOrder.map((name) => plan.now.column(table, name).id)
    plan.change(table, orderInRows(chosen))
  }
  plan.check()

  const cells = losses.reduce((sum, loss) => sum + loss.cells, 0)
  if (cells > 0 && confirmed !== cells) {
    return lines(
      `Nothing has been saved. This would clear ${plural(cells, "filled cell")}:`,
      losses.map((loss) => `- ${loss.what}: ${plural(loss.cells, "cell")}`),
      `To save this, call update_table again with confirm_cells: ${cells}. If the user hasn’t asked for exactly this, check with them first.`
    )
  }
  await plan.save(change)
  return lines(
    `Changed the table “${space.title(table)}” (${table}).`,
    ...described(plan.now, table, {
      columns: new Set(entries.map(({ id }) => id)),
      views: new Set(),
      rules: rules !== undefined,
    }),
    rowOrder && new Describer(plan.now, table).rowOrder(),
    removed.length > 0 &&
      `Removed: ${removed.map((c) => `[${c.name}]`).join(", ")}.`,
    lostSetup,
    alsoChanged(plan, table)
  )
}

/** Ganti jenis kolomnya, beserta isi tiap baris. */
async function convert(
  plan: Plan,
  table: string,
  column: Column,
  type: Column["type"]
) {
  const simple = [
    "text",
    "number",
    "select",
    "multi",
    "date",
    "checkbox",
    "url",
    "email",
    "phone",
  ]
  if (!simple.includes(column.type)) {
    throw new ToolError(
      `[${column.name}] is a ${column.type} column, so its type can’t be changed. Remove it and add a new one.`
    )
  }
  const stored = plan.config(table).columns.find((c) => c.id === column.id)!
  const conversion = await planConversion(table, stored, type)
  const cells = Object.keys(conversion.values).length
  if (cells > MAX_CONVERTED) {
    throw new ToolError(
      `[${column.name}] has ${cells} filled cells, and at most ${MAX_CONVERTED} can be converted here. The user can change its type in the app.`
    )
  }
  plan.change(table, replaceColumn(column.id, conversion.column))
  plan.retarget(retargetColumn(table, column.id, conversion.column.id))
  plan.fill(table, conversion.column.id, conversion.values as Values)
  return conversion
}

// ── Tampilan ─────────────────────────────────────────────────────────────────

export async function setView(
  {
    table: reference,
    view: wanted,
    remove = false,
    first = false,
    after: wantedSibling,
    ...given
  }: ViewInput & {
    table: string
    view?: string
    remove?: boolean
    first?: boolean
    after?: string
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const { id: table } = space.table(reference)
  refuseLockedSetup(space, table)
  const { views } = space.config(table)
  const known = wanted === undefined ? undefined : findView(views, wanted)
  const title = `“${space.title(table)}” (${table})`
  const plan = new Plan(space)
  if (remove) {
    if (!known) throw new ToolError("Say which view to remove.")
    if (views.length === 1) {
      throw new ToolError(
        `“${known.name}” is the only view of ${title}, so it has to stay.`
      )
    }
    plan.change(table, removeView(known.id))
    await plan.save(change)
    return `Removed the view “${known.name}” of ${title}. Its rows are still in the table.`
  }
  const sibling =
    wantedSibling === undefined ? undefined : findView(views, wantedSibling)
  if (sibling && first) throw new ToolError("Give either first or after.")
  if (sibling && sibling === known) {
    throw new ToolError("A view can’t be placed after itself.")
  }
  const isEmpty = Object.values(given).every((value) => value === undefined)
  if (known && isEmpty && !first && !sibling) {
    throw new ToolError("Say what to change about this view.")
  }
  if (!known && !given.type) {
    throw new ToolError(
      `A new view needs a type. To change one, give view: ${views.map((v) => `${v.name} (${v.id})`).join(", ")}`
    )
  }
  const id = buildView(plan, table, given, known?.id)
  if (first || sibling) {
    const others = plan.config(table).views.filter((v) => v.id !== id)
    const next = sibling
      ? others[others.findIndex((v) => v.id === sibling.id) + 1]
      : others[0]
    plan.change(table, placeView(id, next?.id ?? null))
  }
  plan.check()
  await plan.save(change)
  const { columns: after, views: arranged } = plan.config(table)
  const view = arranged.find((v) => v.id === id)!
  const before = new Set(space.config(table).columns.map((c) => c.id))
  const added = after.filter((c) => !before.has(c.id))
  return lines(
    `${known ? "Changed" : "Added"} a view of ${title}:`,
    [new Describer(plan.now, table).view(view)],
    added.length > 0 &&
      `Added the hidden columns ${added.map((c) => `[${c.name}]`).join(" and ")}. To put a row under another, set its [${added[0].name}].`,
    !known &&
      `To show it on a page, put <database table="${table}" view="${id}"/> there with edit_page.`
  )
}

// ── Memeriksa rumus ──────────────────────────────────────────────────────────

const MAX_EXAMPLES = 5
const MAX_FUNCTIONS = 20

/** Penjelasan dan contoh yang sama dengan di aplikasinya. */
const explain = (names: string[]) =>
  [...new Set(names.flatMap((name) => functionNamed(name) ?? []))].map(
    ({ names: [name], usage, help, example }) =>
      `- ${name}(${usage}): ${help}. Example: ${example}`
  )
const usedIn = (source: string) =>
  [...source.replace(/"[^"]*"/g, "").matchAll(/([a-z]\w*)\s*\(/gi)].map(
    ([, name]) => name
  )

export async function checkFormula({
  formula: source,
  table: reference,
  page: host,
  functions = [],
}: {
  formula?: string
  table?: string
  page?: string
  functions?: string[]
}): Promise<string> {
  const names = functions.map((name) => name.trim().replace(/\(.*$/s, ""))
  const unknown = names.filter((name) => !functionNamed(name))
  if (unknown.length > 0) {
    throw new ToolError(
      `There’s no ${unknown.join(", ")} function. Functions: ${FUNCTION_LIST}`
    )
  }
  const explained = explain(names)
  if (source === undefined) {
    if (explained.length > 0) return lines(explained)
    throw new ToolError("Give a formula to check, or functions to explain.")
  }
  const space = await Workspace.open()
  const table = reference === undefined ? undefined : space.table(reference).id
  const controls =
    host === undefined
      ? []
      : controlsIn((await loadContent(space.page(host).id)).value)
  const place = controlPlace(controls)
  let compiled: ReturnType<Workspace["compile"]>
  try {
    compiled = space.compile(source, {
      table,
      ...(host !== undefined && { button: place.controls }),
    })
  } catch (error) {
    if (!(error instanceof ToolError)) throw error
    const labels = table && space.labels(table)
    return lines(
      `Not valid. ${error.message}`,
      labels &&
        `Columns of “${space.title(table)}”: ${dataColumns(
          space.tables.columns(table)
        )
          .map((c) => `[${labels.get(c.id)}]`)
          .join(", ")}`,
      host !== undefined &&
        `Controls on the page: ${
          place.controls
            .map((c) => `[${table ? "Button page." : ""}${c.name}]`)
            .join(", ") || "none"
        }`,
      section(
        "Functions:",
        explain([...names, ...usedIn(source)]).slice(0, MAX_FUNCTIONS)
      )
    )
  }
  const { formula, needs } = compiled
  const kind =
    formula.type === "checkbox" ? "true or false" : `a ${formula.type}`
  const reader = await space.reader([
    ...needs,
    ...(table ? space.tables.needs(table) : []),
  ])
  const valid = [`Valid: ${bare(source)}`]
  const help = section("Functions:", explained)
  if (table === undefined) {
    const value = resultText(formula, reader.evaluate(place, formula))
    return lines(valid, `It gives ${kind}, now: ${value || "(empty)"}`, help)
  }
  const rows = space.tables.rowPages(table)
  const results = rows.map((page) =>
    reader.evaluate({ table, page }, formula, place)
  )
  return lines(
    valid,
    `It gives ${kind} for each row of “${space.title(table)}”.`,
    formula.type === "checkbox"
      ? `True for ${results.filter((value) => value === true).length} of ${plural(rows.length, "row")}.`
      : `Empty for ${results.filter((value) => value === null).length} of ${plural(rows.length, "row")}.`,
    section(
      "Examples:",
      rows
        .slice(0, MAX_EXAMPLES)
        .map(
          (page, i) =>
            `- ${titleOf(page)}: ${resultText(formula, results[i]) || "(empty)"}`
        )
    ),
    help
  )
}
