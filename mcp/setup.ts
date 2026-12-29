import type { DateFormat } from "../src/lib/calendar"
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  MAX_RATING,
  type NumberFormat,
} from "../src/lib/number-format"
import { calculationsFor, showCalculation } from "../src/lib/summary"
import {
  addColumn,
  allFilters,
  arrangeOptions,
  assignableColumns,
  changeColumn,
  changeRules,
  createOption,
  newId,
  orderedColumns,
  placeColumn,
  setDisplayColumn,
  showsColumns,
  statusOf,
  valueType,
  type Appearance,
  type Calculation,
  type Column,
  type ColumnType,
  type DatabaseConfig,
  type FilterItem,
  type Rule,
  type SelectOption,
} from "../src/lib/table"
import { toFilters, toSingle } from "./conditions"
import { Describer } from "./describe"
import type { Plan } from "./plan"
import type {
  ColumnChange,
  DisplayInput,
  NewColumn,
  OptionInput,
  RuleInput,
  Settings,
} from "./shapes"
import { reverseColumns } from "../src/lib/tables"
import { StepBuilder, within } from "./steps"
import { ToolError } from "./workspace"

// Kolom, tombol, dan aturan dari agen. Semuanya disebut dengan nama, dan yang
// tidak dikenal ditolak dengan penjelasan.

const MAX_OPTIONS = 200

const lower = (text: string) => text.trim().toLowerCase()
/** Status adalah kolom pilihan yang bertahap. */
export const storedType = (type: NewColumn["type"]): ColumnType =>
  type === "status" ? "select" : type
/** Pengaturan yang hanya berarti untuk jenis kolom tertentu. */
const ONLY_FOR: Partial<Record<keyof Settings | "add_options", ColumnType[]>> =
  {
    options: ["select", "multi"],
    add_options: ["select", "multi"],
    sort_options: ["select", "multi"],
    format: ["number", "formula", "rollup"],
    currency: ["number", "formula", "rollup"],
    max: ["number", "formula", "rollup"],
    min: ["number"],
    step: ["number"],
    initial: [
      "text",
      "number",
      "select",
      "multi",
      "date",
      "checkbox",
      "url",
      "email",
      "phone",
    ],
    relation: ["relation"],
    one_row: ["relation"],
    rollup: ["rollup"],
    formula: ["formula"],
    steps: ["button"],
    look: ["button", "checkbox"],
    remind: ["date"],
    prefix: ["serial"],
  }
const NEEDED: Partial<Record<ColumnType, keyof Settings>> = {
  relation: "relation",
  rollup: "rollup",
  formula: "formula",
  button: "steps",
}

function refuseMisplaced(type: ColumnType, given: object) {
  for (const [key, types] of Object.entries(ONLY_FOR)) {
    if ((given as Record<string, unknown>)[key] === undefined) continue
    if (types.includes(type)) continue
    throw new ToolError(
      `“${key}” is only for ${types.join(", ")} columns, not ${type}.`
    )
  }
}

/** Hitungan menurut namanya: "sum", "percent filled", atau "count Paid". */
export function findCalculation(
  choices: [Calculation, string][],
  wanted: string,
  column: Column
): Calculation {
  const plain = (text: string) => lower(text).replace(/[\s_]+/g, "")
  const found = choices.find(
    ([id, label]) =>
      plain(id) === plain(wanted) || plain(label) === plain(wanted)
  )
  if (found) return found[0]
  throw new ToolError(
    `“${wanted}” doesn’t work for [${column.name}]. Calculations: ${choices.map(([, label]) => label.toLowerCase()).join(", ") || "none"}`
  )
}

/** Pilihan baru; yang namanya sama tetap pilihan yang sama. */
export function readOptions(
  given: OptionInput[],
  existing: SelectOption[] = []
): SelectOption[] {
  const result: SelectOption[] = []
  for (const input of given) {
    const { name, color, group, was } =
      typeof input === "string" ? { name: input } : input
    const wanted = name.trim().slice(0, 100)
    if (!wanted) throw new ToolError("An option needs a name.")
    if (result.some((o) => lower(o.name) === lower(wanted))) {
      throw new ToolError(`The option “${wanted}” is listed twice.`)
    }
    const old = existing.find((o) => lower(o.name) === lower(was ?? wanted))
    if (was !== undefined && !old) {
      throw new ToolError(
        `There’s no option “${was}” to rename. Options: ${existing.map((o) => o.name).join(" | ") || "none"}`
      )
    }
    const option = old ?? createOption(wanted, result)
    if (result.some((o) => o.id === option.id)) {
      throw new ToolError(`The option “${option.name}” is used twice.`)
    }
    result.push({
      ...option,
      name: wanted,
      color: color ?? option.color,
      ...(group && { group }),
    })
  }
  if (result.length > MAX_OPTIONS) {
    throw new ToolError(`A column holds at most ${MAX_OPTIONS} options.`)
  }
  return result
}

/** Bagian `display` yang hanya berarti untuk format angka tertentu. */
const STYLES: Partial<Record<keyof DisplayInput, NumberFormat["style"][]>> = {
  decimals: ["plain", "currency", "percent"],
  thousands_separator: ["plain", "currency", "percent"],
  symbol: ["currency"],
  look: ["progress"],
  color: ["progress", "slider"],
  show_number: ["progress", "slider"],
  icon: ["rating"],
  units: ["duration"],
  round: ["duration"],
}
const isNumeric = ({ display = {}, ...given }: Settings) =>
  given.format !== undefined ||
  given.currency !== undefined ||
  given.max !== undefined ||
  given.min !== undefined ||
  given.step !== undefined ||
  Object.keys(STYLES).some(
    (key) => display[key as keyof DisplayInput] !== undefined
  )

/** Yang tidak disebut tetap seperti sebelumnya, selama formatnya sama. */
function readFormat(
  given: Settings,
  before?: NumberFormat
): NumberFormat | undefined {
  const { currency, max, min, step, display = {} } = given
  const style = given.format ?? before?.style ?? "plain"
  const only = (name: string, value: unknown, styles: string[]) => {
    if (value !== undefined && !styles.includes(style)) {
      throw new ToolError(`“${name}” goes with format: ${styles.join(", ")}.`)
    }
  }
  only("currency", currency, ["currency"])
  only("max", max, ["rating", "progress", "slider"])
  only("min", min, ["slider"])
  only("step", step, ["slider"])
  for (const [key, styles] of Object.entries(STYLES)) {
    only(`display.${key}`, display[key as keyof DisplayInput], styles)
  }
  const next: NumberFormat = {
    ...(before?.style === style && before),
    style,
  }
  if (style === "currency") {
    const code = (currency ?? next.currency ?? DEFAULT_CURRENCY).toUpperCase()
    if (!CURRENCIES.some(([known]) => known === code)) {
      throw new ToolError(
        `“${code}” isn’t available. Currencies: ${CURRENCIES.map(([c]) => c).join(", ")}`
      )
    }
    next.currency = code
  }
  if (max !== undefined) {
    if (
      style === "rating" &&
      !(Number.isInteger(max) && max >= 1 && max <= MAX_RATING)
    ) {
      throw new ToolError(`A rating has 1 to ${MAX_RATING} icons.`)
    }
    if (style === "progress" && max <= 0) {
      throw new ToolError("“max” needs to be above 0.")
    }
    next.max = max
  }
  if (min !== undefined) next.min = min
  if (step !== undefined) next.step = step
  if (style === "slider" && (next.max ?? 100) <= (next.min ?? 0)) {
    throw new ToolError("A slider’s max needs to be above its min.")
  }
  const { decimals, thousands_separator: grouped, symbol, look } = display
  const { color, show_number: number, icon, units, round } = display
  if (decimals !== undefined) next.decimals = decimals ?? undefined
  if (grouped !== undefined) next.ungrouped = grouped ? undefined : true
  if (symbol) next.symbol = symbol === "before" ? undefined : symbol
  if (look) next.look = look === "ring" ? look : undefined
  if (color !== undefined) next.color = color ?? undefined
  if (number !== undefined) next.hideNumber = number ? undefined : true
  if (icon) next.icon = icon
  if (units) next.units = units === "hours_minutes" ? undefined : units
  if (round) next.round = round === "second" ? undefined : round
  const isBare =
    style === "plain" && next.decimals === undefined && !next.ungrouped
  return isBare ? undefined : next
}

function readDates(
  { date, time }: DisplayInput,
  before: DateFormat = {}
): DateFormat | undefined {
  const next = { ...before }
  if (date) next.date = date === "medium" ? undefined : date
  if (time) {
    next.time = time === "12" ? undefined : time === "24" ? time : "none"
  }
  return next.date || next.time ? next : undefined
}

/** Wujud selnya, dan jenis isi yang harus dimilikinya. */
function readAppearance(display: DisplayInput) {
  const given = (["checkbox", "url", "images"] as const).filter(
    (key) => display[key] !== undefined
  )
  if (given.length === 0) return undefined
  if (given.length > 1) {
    throw new ToolError(`Give either ${given.join(" or ")}, not both.`)
  }
  const [key] = given
  const wanted = display[key]!
  const usual = ["checkbox", "full", "small"].includes(wanted)
  return {
    holds: key === "images" ? ("file" as const) : key,
    appearance: usual ? undefined : (wanted as Appearance),
  }
}

/** Yang diatur untuk satu kolom, baru maupun yang sudah ada. */
export type Entry = {
  id: string
  name: string
  type: ColumnType
  given: NewColumn | ColumnChange
}

export class Setup {
  private readonly plan: Plan
  private readonly table: string
  private readonly builder: StepBuilder

  constructor(plan: Plan, table: string) {
    this.plan = plan
    this.table = table
    this.builder = new StepBuilder(() => plan.now, { at: "row", table })
  }

  private get space() {
    return this.plan.now
  }
  private columnsOf = (table = this.table) => this.space.tables.columns(table)
  private find = (id: string) => this.columnsOf().find((c) => c.id === id)!
  private set = (id: string, patch: Partial<Column>) =>
    this.plan.change(
      this.table,
      changeColumn(id, () => patch)
    )

  private refuseTwin(table: string, name: string, except?: string) {
    const twin = this.plan
      .config(table)
      .columns.find((c) => c.id !== except && lower(c.name) === lower(name))
    if (twin) {
      throw new ToolError(
        `“${this.space.title(table)}” already has a [${twin.name}] column.`
      )
    }
  }

  // ── Bentuk kolom ───────────────────────────────────────────────────────────

  /** Tambahkan kolomnya, tanpa yang membaca kolom lain. */
  add(given: NewColumn): Promise<Entry> {
    return within(`[${given.name}]`, () => {
      const { relation } = given
      const type = storedType(given.type)
      const name = given.name.trim()
      if (!name) throw new ToolError("A column needs a name.")
      if (type === "title") {
        throw new ToolError(
          "A table has one title column. Rename it with change instead."
        )
      }
      this.refuseTwin(this.table, name)
      refuseMisplaced(type, given)
      const needed = NEEDED[type]
      if (needed && !given[needed]) {
        throw new ToolError(`A ${type} column needs “${needed}”.`)
      }
      const id = newId()
      const { sort_options: sort } = given
      let column: Column = {
        id,
        name,
        type,
        ...(given.options && { options: readOptions(given.options) }),
        ...(sort && sort !== "manual" && { sorted: sort }),
        ...(relation && {
          relation: {
            table: this.builder.tableNamed(relation.table),
            ...(given.one_row && { single: true }),
          },
        }),
        ...(given.prefix && { prefix: given.prefix.trim().slice(0, 20) }),
        ...(given.on_page && { onPage: given.on_page }),
        ...(given.note?.trim() && { description: given.note.trim() }),
      }
      const format = readFormat(given)
      if (format) column.format = format
      if (given.type === "status") {
        // Tahapnya boleh disebut hanya di sebagian pilihannya.
        column = { ...column, ...statusOf(column, true) }
      } else if (column.options) {
        column.options = arrangeOptions(column, column.options)
      }
      this.plan.change(this.table, addColumn(column))
      if (relation?.reverse) this.addReverse(column, relation.reverse)
      this.nameRows(id, given.names_rows)
      return { id, name, type, given }
    })
  }

  /** Kolom yang menamai barisnya; hanya ada satu di tiap tabel. */
  private nameRows(id: string, given?: boolean) {
    if (given === undefined) return
    const { type, display } = this.find(id)
    if (given && type === "button") {
      throw new ToolError("A button can’t name the rows.")
    }
    if (given || display) {
      this.plan.change(this.table, setDisplayColumn(given ? id : "title"))
    }
  }

  private addReverse({ id, relation }: Column, wanted: string) {
    const name = wanted.trim().slice(0, 100)
    this.refuseTwin(relation!.table, name)
    this.plan.change(
      relation!.table,
      addColumn({
        id: newId(),
        name,
        type: "relation",
        relation: { table: this.table, column: id },
      })
    )
  }

  /** Ubah kolom yang ada, tanpa yang membaca kolom lain. */
  change(id: string, given: ColumnChange): Promise<Entry> {
    return within(`[${given.column}]`, () => {
      const column = this.find(id)
      const { type, relation } = column
      refuseMisplaced(type, given)
      if (given.relation) {
        const { table, reverse } = given.relation
        if (
          !reverse ||
          !relation ||
          relation.column ||
          this.builder.tableNamed(table) !== relation.table
        ) {
          throw new ToolError(
            "A relation can’t be pointed somewhere else. Remove the column and add a new one."
          )
        }
        const [known] = reverseColumns(this.space.databases, this.table, id)
        if (known) {
          throw new ToolError(
            `That table already shows it as [${known.column.name}].`
          )
        }
        this.addReverse(column, reverse)
      }
      if (given.options && given.add_options) {
        throw new ToolError("Give either options or add_options.")
      }
      const patch: Partial<Column> = {}
      if (given.name !== undefined) {
        patch.name = given.name.trim()
        this.refuseTwin(this.table, patch.name, id)
      }
      if (given.options) {
        patch.options = readOptions(given.options, column.options)
      }
      if (given.add_options) {
        const { options = [] } = column
        patch.options = readOptions([...options, ...given.add_options], options)
      }
      if (isNumeric(given)) patch.format = readFormat(given, column.format)
      const { sort_options: sort } = given
      if (sort) patch.sorted = sort === "manual" ? undefined : sort
      if (given.one_row !== undefined && relation) {
        patch.relation = { ...relation, single: given.one_row || undefined }
      }
      if (type === "select" && given.type) {
        Object.assign(
          patch,
          statusOf({ ...column, ...patch }, given.type === "status")
        )
      }
      if (patch.options ?? sort) {
        const next = { ...column, ...patch }
        patch.options = arrangeOptions(next, next.options ?? [])
      }
      if (given.prefix !== undefined) {
        patch.prefix = given.prefix.trim().slice(0, 20) || undefined
      }
      if (given.on_page) patch.onPage = given.on_page
      if (given.note !== undefined) {
        patch.description = given.note.trim() || undefined
      }
      this.set(id, patch)
      this.nameRows(id, given.names_rows)
      return { id, name: patch.name ?? column.name, type, given }
    })
  }

  // ── Yang membaca kolom lain ────────────────────────────────────────────────

  /** Rumus lebih dulu, karena ringkasan dan tombol bisa membacanya. */
  async connect(entries: Entry[]) {
    for (const { id, name, given } of entries) {
      const { formula } = given
      if (formula === undefined) continue
      await within(`[${name}]`, () =>
        this.set(id, {
          formula: this.space.store(formula, { table: this.table }),
        })
      )
    }
    for (const { id, name, given } of entries) {
      if (!given.rollup) continue
      await within(`[${name}]`, () => this.connectRollup(id, given.rollup!))
    }
    /** Tanpa yang diikutinya dari kolom lain. */
    const stored = (id: string) =>
      this.plan.config(this.table).columns.find((c) => c.id === id)!
    for (const { id, name, type, given } of entries) {
      const { error } = this.find(id)
      if (error && (type === "formula" || type === "rollup")) {
        throw new ToolError(`[${name}]: ${error}`)
      }
      const column = this.find(id)
      const holds = valueType(column)
      if (isNumeric(given) && given.format !== "plain" && holds !== "number") {
        throw new ToolError(
          `[${name}]: only a number has a format, and this gives a ${holds}.`
        )
      }
      if (given.format === "slider" && type !== "number") {
        throw new ToolError(
          `[${name}]: a slider is for numbers that are filled in by hand.`
        )
      }
      const { display } = given
      if (!display) continue
      if (display.date || display.time) {
        if (holds !== "date") {
          throw new ToolError(
            `[${name}]: “display.date” and “display.time” are for dates, and this gives a ${holds}.`
          )
        }
        this.set(id, { dates: readDates(display, stored(id).dates) })
      }
      const shown = await within(`[${name}]`, () => readAppearance(display))
      if (!shown) continue
      if (shown.holds !== holds) {
        throw new ToolError(
          `[${name}]: “display.${shown.holds === "file" ? "images" : shown.holds}” is for ${shown.holds} columns, and this gives a ${holds}.`
        )
      }
      this.set(id, { appearance: shown.appearance })
    }
    for (const { id, name, type, given } of entries) {
      await within(`[${name}]`, () => {
        if (given.initial !== undefined) {
          const { initial } = given
          this.set(id, {
            initial:
              initial === null
                ? undefined
                : this.builder.content(this.find(id), initial),
          })
        }
        if (given.remind !== undefined) {
          this.set(id, { reminder: this.reminder(given.remind) })
        }
        if (given.look) {
          const other = Object.keys(given.look).find((k) => k !== "disable_if")
          if (type === "checkbox" && other) {
            throw new ToolError(
              `A checkbox only takes “disable_if” in look, not “${other}”.`
            )
          }
          const look = this.builder.look(given.look, this.find(id).look)
          this.set(id, {
            look: Object.keys(look).length > 0 ? look : undefined,
          })
        }
        if (type === "button" && given.steps?.length === 0) {
          throw new ToolError("A button needs at least one step.")
        }
      })
    }
    // Tombol bisa menekan tombol lain, jadi langkahnya paling akhir.
    for (const { id, name, given } of entries) {
      if (!given.steps) continue
      await within(`[${name}]`, async () =>
        this.set(id, { steps: await this.builder.steps(given.steps!, id) })
      )
    }
  }

  private connectRollup(
    id: string,
    { through, column, calculation }: NonNullable<Settings["rollup"]>
  ) {
    const relation = this.space.column(this.table, through)
    const target = relation.relation?.table
    if (!target) {
      throw new ToolError(`[${relation.name}] isn’t a relation column.`)
    }
    if (relation.error) throw new ToolError(relation.error)
    const source = this.space.column(target, column)
    const choices = [showCalculation, ...calculationsFor(source)]
    this.set(id, {
      rollup: {
        relation: relation.id,
        column: source.id,
        calculation: findCalculation(choices, calculation, source),
      },
    })
  }

  private reminder(given: Settings["remind"]): Column["reminder"] {
    if (!given) return undefined
    if (given.until === undefined) return { days: given.days }
    const filter = this.single(given.until, "“until”")
    const { operator, value } = filter
    // Beberapa pilihan atau rentang bukan satu isi yang bisa ditunggu.
    const watched = this.find(filter.column)
    if (
      operator !== "is" ||
      value === null ||
      Array.isArray(value) ||
      valueType(watched) === "date"
    ) {
      throw new ToolError(
        "“until” needs a column and the value that stops it, such as [Done] = true."
      )
    }
    return {
      days: given.days,
      unless: { column: filter.column, value },
    }
  }

  /** Yang ditunggu sebuah aturan: hanya kolom yang isinya diketik. */
  private trigger(source: string | undefined, isAdded: boolean): FilterItem {
    if (!source) return { id: newId(), match: "all", filters: [] }
    const { stored } = this.space.condition(source, this.table, "“when”")
    const { match, filters } = toFilters(stored, this.columnsOf())
    const watched = assignableColumns(this.columnsOf())
    for (const filter of allFilters(filters)) {
      if (filter.formula !== undefined) {
        throw new ToolError(
          `“when” has to compare columns of this table with fixed values, such as [Status] = "Done" and [Amount] > 100.`
        )
      }
      if (!watched.some((c) => c.id === filter.column)) {
        const { name } = this.find(filter.column)
        throw new ToolError(
          `“when” can’t watch [${name}], because its value is not typed in this table.`
        )
      }
    }
    return !isAdded && filters.length === 1
      ? filters[0]
      : { id: newId(), match, filters }
  }

  /** Syarat atas satu kolom biasa di tabel ini. */
  private single(source: string, what: string) {
    const { stored } = this.space.condition(source, this.table, what)
    const filter = toSingle(stored, this.columnsOf())
    const watched = assignableColumns(this.columnsOf())
    if (!watched.some((c) => c.id === filter.column)) {
      const { name } = this.find(filter.column)
      throw new ToolError(
        `${what} can’t watch [${name}], because its value is not typed in this table.`
      )
    }
    return filter
  }

  // ── Aturan dan susunan ─────────────────────────────────────────────────────

  async rules(given: RuleInput[]) {
    const rules: Rule[] = []
    const builder = new StepBuilder(() => this.plan.now, {
      at: "rule",
      table: this.table,
    })
    const describe = new Describer(this.plan.now, this.table)
    const known = new Map(
      this.plan
        .config(this.table)
        .automations?.rules?.map((r) => [describe.rule(r), r.id])
    )
    for (const [index, input] of given.entries()) {
      await within(`Rule ${index + 1}`, async () => {
        const { when, set, steps, again } = input
        const isAdded = input.on === "add"
        const then = builder.assignments(this.table, set)
        if (then.length === 0 && !steps?.length) {
          throw new ToolError("It needs “set” or “steps”.")
        }
        if (then.some(({ column }) => column === "title")) {
          throw new ToolError(
            "“set” can’t change the name of a row. Use a fill step."
          )
        }
        if (!when && !isAdded) throw new ToolError("It needs “when”.")
        const made: Rule = {
          id: "",
          ...(isAdded && { on: "add" }),
          when: this.trigger(when, isAdded),
          then,
          ...(steps?.length && { steps: await builder.steps(steps) }),
          ...(again && steps?.length && !isAdded && { again }),
        }
        // Yang tidak berubah tetap ingat di baris mana ia sudah berjalan.
        const text = describe.rule(made)
        rules.push({ ...made, id: known.get(text) ?? newId() })
        known.delete(text)
      })
    }
    this.plan.change(
      this.table,
      changeRules(() => rules)
    )
  }

  /**
   * Letakkan kolom-kolomnya, dan sembunyikan yang diminta kecuali di tampilan
   * `decided`.
   */
  arrange(entries: Entry[], decided: ReadonlySet<string> = new Set()) {
    for (const { id, given } of entries) {
      if (given.after !== undefined) this.place(id, given.after)
      const { hidden } = given
      if (hidden === undefined) continue
      this.plan.change(this.table, (config) => ({
        ...config,
        views: config.views.map((view) =>
          showsColumns(view) && !decided.has(view.id)
            ? {
                ...view,
                hidden: [
                  ...(view.hidden ?? []).filter((h) => h !== id),
                  ...(hidden ? [id] : []),
                ],
              }
            : view
        ),
      }))
    }
  }

  private place(id: string, after: string) {
    // Tanpa nama kolom: paling kiri.
    const beside = after.trim()
      ? this.space.column(this.table, after).id
      : undefined
    if (beside === id) return
    const next = (ids: string[]) => {
      const others = ids.filter((other) => other !== id)
      return others[beside ? others.indexOf(beside) + 1 : 0] ?? null
    }
    this.plan.change(this.table, (config) => {
      const before = next(config.columns.map((c) => c.id))
      const moved = config.columns.find((c) => c.id === id)!
      const columns = config.columns.filter((c) => c.id !== id)
      const at = columns.findIndex((c) => c.id === before)
      columns.splice(at < 0 ? columns.length : at, 0, moved)
      // Tampilan yang urutannya sudah diatur sendiri digeser satu per satu.
      return config.views
        .filter((view) => view.order)
        .reduce(
          (result: DatabaseConfig, view) =>
            placeColumn(
              view.id,
              id,
              next(orderedColumns(config.columns, view.order).map((c) => c.id))
            )(result),
          { ...config, columns }
        )
    })
  }
}
