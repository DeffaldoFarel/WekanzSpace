import { acceptsResult, fillableColumns } from "../src/lib/automation"
import { isStepReady } from "../src/lib/button-steps"
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  RATINGS,
  type NumberFormat,
} from "../src/lib/number-format"
import { calculationsFor, showCalculation } from "../src/lib/summary"
import {
  addColumn,
  assignableColumns,
  changeColumn,
  changeRules,
  createOption,
  linkTarget,
  newId,
  orderedColumns,
  placeColumn,
  showsColumns,
  valueType,
  type Assignment,
  type ButtonLook,
  type Calculation,
  type Column,
  type ColumnType,
  type Content,
  type DatabaseConfig,
  type FilterItem,
  type Picked,
  type Rule,
  type SelectOption,
  type Step,
} from "../src/lib/table"
import { toFilters, toSingle } from "./conditions"
import type { Plan } from "./plan"
import type {
  ColumnChange,
  LookInput,
  NewColumn,
  OptionInput,
  RuleInput,
  Settings,
  StepInput,
} from "./shapes"
import { readValue, whyFixed, type Input } from "./values"
import { ToolError, bare, type Spot } from "./workspace"
import { readIcon } from "./write-pages"
import { findRowTemplate } from "./write-rows"

// Kolom, tombol, dan aturan dari agen. Semuanya disebut dengan nama, dan yang
// tidak dikenal ditolak dengan penjelasan.

const MAX_OPTIONS = 200
const MAX_STEPS = 10

const lower = (text: string) => text.trim().toLowerCase()
/** Pesan yang salah diawali kolom atau bagian yang sedang dibuat. */
async function within<T>(what: string, run: () => T | Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (!(error instanceof ToolError)) throw error
    throw new ToolError(`${what}: ${error.message}`)
  }
}

/** Pengaturan yang hanya berarti untuk jenis kolom tertentu. */
const ONLY_FOR: Partial<Record<keyof Settings | "add_options", ColumnType[]>> =
  {
    options: ["select", "multi"],
    add_options: ["select", "multi"],
    format: ["number", "formula", "rollup"],
    currency: ["number", "formula", "rollup"],
    max: ["number", "formula", "rollup"],
    initial: ["text", "number", "select", "multi", "date", "checkbox", "url"],
    relation: ["relation"],
    rollup: ["rollup"],
    formula: ["formula"],
    steps: ["button"],
    look: ["button"],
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
    const { name, color, was } =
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
    result.push({ ...option, name: wanted, color: color ?? option.color })
  }
  if (result.length > MAX_OPTIONS) {
    throw new ToolError(`A column holds at most ${MAX_OPTIONS} options.`)
  }
  return result
}

function readFormat(
  { format, currency, max }: Settings,
  before?: NumberFormat
): NumberFormat | undefined {
  const style = format ?? before?.style
  if (style === "plain") return undefined
  if (currency !== undefined && style !== "currency") {
    throw new ToolError("“currency” goes with format: currency.")
  }
  if (max !== undefined && style !== "rating") {
    throw new ToolError("“max” goes with format: rating.")
  }
  if (style === "currency") {
    const code = (
      currency ??
      before?.currency ??
      DEFAULT_CURRENCY
    ).toUpperCase()
    if (!CURRENCIES.some(([known]) => known === code)) {
      throw new ToolError(
        `“${code}” isn’t available. Currencies: ${CURRENCIES.map(([c]) => c).join(", ")}`
      )
    }
    return { style, currency: code }
  }
  if (style === "rating") {
    const stars = max ?? before?.max ?? 5
    if (!RATINGS.includes(stars)) {
      throw new ToolError(`A rating has ${RATINGS.join(", ")} stars.`)
    }
    return { style, max: stars }
  }
  return style && { style }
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

  constructor(plan: Plan, table: string) {
    this.plan = plan
    this.table = table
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

  tableNamed = (name: string) =>
    lower(name) === "this table" ? this.table : this.space.table(name).id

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
      const { type, relation } = given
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
      const column: Column = {
        id,
        name,
        type,
        ...(given.options && { options: readOptions(given.options) }),
        ...(relation && {
          relation: { table: this.tableNamed(relation.table) },
        }),
        ...(given.prefix && { prefix: given.prefix.trim().slice(0, 20) }),
        ...(given.on_page && { onPage: given.on_page }),
      }
      const format = readFormat(given)
      if (format) column.format = format
      this.plan.change(this.table, addColumn(column))
      if (relation?.reverse) this.addReverse(column, relation.reverse)
      return { id, name, type, given }
    })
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
      const { type } = column
      refuseMisplaced(type, given)
      if (given.relation) {
        throw new ToolError(
          "A relation can’t be pointed somewhere else. Remove the column and add a new one."
        )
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
      if (given.format || given.currency || given.max) {
        patch.format = readFormat(given, column.format)
      }
      if (given.prefix !== undefined) {
        patch.prefix = given.prefix.trim().slice(0, 20) || undefined
      }
      if (given.on_page) patch.onPage = given.on_page
      this.set(id, patch)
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
    for (const { id, name, type, given } of entries) {
      const { error } = this.find(id)
      if (error && (type === "formula" || type === "rollup")) {
        throw new ToolError(`[${name}]: ${error}`)
      }
      if (
        given.format &&
        given.format !== "plain" &&
        valueType(this.find(id)) !== "number"
      ) {
        throw new ToolError(
          `[${name}]: only a number has a format, and this gives a ${valueType(this.find(id))}.`
        )
      }
    }
    for (const { id, name, type, given } of entries) {
      await within(`[${name}]`, () => {
        if (given.initial !== undefined) {
          const { initial } = given
          this.set(id, {
            initial:
              initial === null
                ? undefined
                : this.content(this.find(id), initial, { table: this.table }),
          })
        }
        if (given.remind !== undefined) {
          this.set(id, { reminder: this.reminder(given.remind) })
        }
        if (given.look) {
          this.set(id, { look: this.look(given.look, this.find(id).look) })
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
        this.set(id, { steps: await this.steps(given.steps!, id) })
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
    if (filter.operator !== "is" || filter.value === null) {
      throw new ToolError(
        "“until” needs a column and the value that stops it, such as [Done] = true."
      )
    }
    return {
      days: given.days,
      unless: { column: filter.column, value: filter.value },
    }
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

  // ── Isian ──────────────────────────────────────────────────────────────────

  /** Rumus untuk mengisi `column`, dihitung di `spot`. */
  private formula(source: string, spot: Spot, column?: Column): Content {
    const { formula, stored } = this.space.compile(source, spot)
    if (column && !acceptsResult(column, formula.type)) {
      throw new ToolError(
        `[${column.name}] is a ${column.type} column, but “${source}” gives a ${formula.type}.`
      )
    }
    return { kind: "formula", value: stored }
  }

  private content(column: Column, input: Input, spot: Spot): Content {
    if (typeof input === "string" && /^\s*=/.test(input)) {
      const source = bare(input)
      // Ditulis seperti pilihan di aplikasinya, supaya mudah dibaca di sana.
      const days = source.match(
        /^today\(\)$|^today\(\)\s*([+-]\s*\d+)$|^adddays\(\s*today\(\)\s*,\s*(-?\d+)\s*\)$/i
      )
      if (days && column.type === "date") {
        const shift = (days[1] ?? days[2] ?? "0").replace(/\s/g, "")
        return { kind: "today", value: Number(shift) }
      }
      return this.formula(source, spot, column)
    }
    return { kind: "set", value: readValue(column, `[${column.name}]`, input) }
  }

  private assignments(
    table: string,
    values: Record<string, Input> | undefined,
    spot: Spot
  ): Assignment[] {
    const fillable = fillableColumns(this.columnsOf(table))
    return Object.entries(values ?? {}).map(([name, input]) => {
      const column = this.space.column(table, name)
      if (!fillable.includes(column)) {
        throw new ToolError(
          `[${column.name}] ${
            column.type === "relation"
              ? "is a relation, which can’t be filled here. An add step connects the new row with link."
              : whyFixed(column)
          }`
        )
      }
      return { column: column.id, ...this.content(column, input, spot) }
    })
  }

  private text = (input: string): Content =>
    /^\s*=/.test(input)
      ? this.formula(bare(input), { table: this.table })
      : { kind: "set", value: input }

  // ── Tombol ─────────────────────────────────────────────────────────────────

  private look(given: LookInput, before: ButtonLook = {}): ButtonLook {
    const spot = { table: this.table }
    const { icon, label, disable_if: disabled, message, size, ...rest } = given
    const merged = {
      ...before,
      ...rest,
      ...(icon !== undefined && { icon: icon && readIcon(icon) }),
      ...(size && { size: size === "medium" ? null : size }),
      ...(label !== undefined && {
        label: label && this.space.compile(label, spot).stored,
      }),
      ...(disabled !== undefined && {
        disabled:
          disabled &&
          this.space.condition(disabled, this.table, "“disable_if”").stored,
      }),
      ...(message !== undefined && { message: message && this.text(message) }),
    }
    return Object.fromEntries(
      Object.entries(merged).filter(
        ([key, value]) =>
          value !== null &&
          value !== undefined &&
          (value !== "" || key === "confirm")
      )
    )
  }

  private async steps(given: StepInput[], self: string): Promise<Step[]> {
    if (given.length > MAX_STEPS) {
      throw new ToolError(`A button has at most ${MAX_STEPS} steps.`)
    }
    const steps: Step[] = []
    for (const [index, input] of given.entries()) {
      const step = await within(`step ${index + 1} (${input.do})`, () => {
        const made = this.step(input, self)
        if (isStepReady(made)) return made
        throw new ToolError("Something is missing in this step.")
      })
      steps.push(step)
    }
    return steps
  }

  private filters(
    table: string,
    where: string
  ): { filters: FilterItem[]; match: "all" | "any" } {
    const { stored } = this.space.condition(where, table, "“where”", this.table)
    return toFilters(stored, this.columnsOf(table))
  }

  /** Baris di sebuah tabel, atau baris tombolnya sendiri. */
  private picked({ table: name, where }: StepInput): Picked {
    if (name === undefined) {
      if (where === undefined) return {}
      throw new ToolError("“where” also needs table.")
    }
    const table = this.tableNamed(name)
    if (where === undefined) {
      throw new ToolError(
        "“table” also needs where, so it’s clear which rows are meant. Use true for all of them."
      )
    }
    return { table, ...this.filters(table, where) }
  }

  private step(input: StepInput, self: string): Step {
    const need = (key: "table" | "where" | "values" | "button" | "text") => {
      if (input[key] === undefined) throw new ToolError(`It needs “${key}”.`)
      return input[key] as never
    }
    const own = { table: this.table }
    switch (input.do) {
      case "fill":
        return {
          kind: "fill",
          values: this.assignments(this.table, need("values"), own),
        }
      case "add": {
        const table = this.tableNamed(need("table"))
        return {
          kind: "add",
          table,
          values: this.assignments(table, input.values, own),
          ...(input.link && { link: this.link(input.link, table) }),
          ...(input.template && {
            template: findRowTemplate(this.space, table, input.template),
          }),
          ...(input.open && { open: true }),
        }
      }
      case "change": {
        const table = this.tableNamed(need("table"))
        return {
          kind: "change",
          table,
          ...this.filters(table, need("where")),
          values: this.assignments(table, need("values"), {
            table,
            button: this.table,
          }),
          ...(input.or_add && { orAdd: true }),
        }
      }
      case "duplicate":
      case "delete":
      case "show":
        return { kind: input.do, ...this.picked(input) }
      case "export":
        need("table")
        return { kind: "export", ...this.picked(input) }
      case "press": {
        const picked = this.picked(input)
        const button = this.space.column(
          picked.table ?? this.table,
          need("button")
        )
        if (button.type !== "button" || button.id === self) {
          throw new ToolError(`[${button.name}] isn’t another button.`)
        }
        return { kind: "push", button: button.id, ...picked }
      }
      case "open_link": {
        if (input.column) {
          const column = this.space.column(this.table, input.column)
          if (column.type !== "url" && column.type !== "text") {
            throw new ToolError(`[${column.name}] doesn’t hold links.`)
          }
          return { kind: "open", column: column.id }
        }
        const { url = "" } = input
        if (/^\s*=/.test(url)) {
          return {
            kind: "open",
            formula: this.space.compile(url, own).stored,
          }
        }
        if (!linkTarget(url.trim())) {
          throw new ToolError("It needs a column with a link, or a url.")
        }
        return { kind: "open", url: url.trim() }
      }
      case "copy":
        return { kind: "copy", content: this.text(need("text")) }
    }
  }

  private link(name: string, table: string): string {
    const column = this.space.column(this.table, name)
    if (column.relation?.table === table) return column.id
    const fitting = this.columnsOf().filter((c) => c.relation?.table === table)
    throw new ToolError(
      `[${column.name}] isn’t a relation from this table to “${this.space.title(table)}”. ${
        fitting.length > 0
          ? `Relations: ${fitting.map((c) => `[${c.name}]`).join(", ")}`
          : "Add one first; reverse also makes one on the other side."
      }`
    )
  }

  // ── Aturan dan susunan ─────────────────────────────────────────────────────

  async rules(given: RuleInput[]) {
    const rules: Rule[] = []
    for (const [index, { when, set }] of given.entries()) {
      await within(`Rule ${index + 1}`, () => {
        const then = this.assignments(this.table, set, { table: this.table })
        if (then.length === 0) throw new ToolError("“set” is empty.")
        if (then.some(({ column }) => column === "title")) {
          throw new ToolError("A rule can’t change the name of a row.")
        }
        rules.push({ id: newId(), when: this.single(when, "“when”"), then })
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
    const beside = after.trim()
      ? this.space.column(this.table, after).id
      : "title"
    if (beside === id) return
    const next = (ids: string[]) => {
      const others = ids.filter((other) => other !== id)
      return others[others.indexOf(beside) + 1] ?? null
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
