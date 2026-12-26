import { describeRepeat, REMINDER_DAYS } from "../src/lib/automation"
import { describeSchedule } from "../src/lib/schedule"
import { chartOf } from "../src/lib/chart"
import { groupings, INTERVALS } from "../src/lib/groups"
import { pivotOf } from "../src/lib/pivot"
import { calculationsFor, showCalculation } from "../src/lib/summary"
import {
  formatValue,
  isFilterGroup,
  orderedColumns,
  showsColumns,
  valueType,
  viewColumn,
  visibleColumns,
  type Assignment,
  type Column,
  type Content,
  type FilterItem,
  type Picked,
  type Rule,
  type Step,
  type View,
} from "../src/lib/table"
import { filterFormula } from "./conditions"
import type { Spot, Workspace } from "./workspace"

// Susunan sebuah tabel sebagai kalimat pendek yang dibaca agen. Syarat dan
// isiannya ditulis seperti yang diterima alat yang membangun tabel.

/** Pilihan sebanyak ini cukup untuk mengenali polanya. */
const MAX_OPTIONS = 60

/** Hitungan menurut nama yang diterima alatnya. */
const calculationName = (column: Column, id: string) =>
  [showCalculation, ...calculationsFor(column)]
    .find(([known]) => known === id)?.[1]
    .toLowerCase()

export class Describer {
  private readonly space: Workspace
  private readonly table: string
  private readonly labels: Map<string, string>
  readonly columns: Column[]

  constructor(space: Workspace, table: string) {
    this.space = space
    this.table = table
    this.labels = space.labels(table)
    this.columns = space.tables.columns(table)
  }

  name = (id: string) => `[${this.labels.get(id) ?? "deleted column"}]`
  private formula = (source: unknown, spot?: Spot) =>
    this.space.editable(
      String(source),
      spot ? this.space.labelsAt(spot) : this.labels
    )
  private find = (id?: string) => this.columns.find((c) => c.id === id)
  /** Nama kolom di tabel yang dibaca atau diisi tombol. */
  private place = (spot?: Spot) =>
    spot?.table
      ? {
          columns: this.space.tables.columns(spot.table),
          labels: this.space.labels(spot.table),
        }
      : { columns: this.columns, labels: this.labels }
  private tableName = (id: string) =>
    `“${this.space.title(id) ?? "deleted table"}” (${id})`

  filter = (item: FilterItem, spot?: Spot): string => {
    if (isFilterGroup(item)) return `(${this.filters(item, spot)})`
    if (item.formula !== undefined) {
      const text = this.formula(item.formula, spot)
      return / or | atau /i.test(text) ? `(${text})` : text
    }
    const { columns, labels } = this.place(spot)
    const column = columns.find((c) => c.id === item.column)
    if (!column) return "a deleted column"
    return filterFormula(column, `[${labels.get(column.id)}]`, item)
  }

  private filters = (
    { filters, match }: Pick<View, "filters" | "match">,
    spot?: Spot
  ): string =>
    filters
      .map((item) => this.filter(item, spot))
      .join(match === "any" ? " or " : " and ")

  private content(
    column: Column | undefined,
    { kind, value }: Content,
    spot?: Spot
  ) {
    if (kind === "formula") return `= ${this.formula(value, spot)}`
    if (kind === "today") {
      const days = Number(value) || 0
      return days === 0 ? "= today()" : `= adddays(today(), ${days})`
    }
    const text = column ? formatValue(column, value) : String(value ?? "")
    if (kind === "add") return `= [${column?.name}] + ${String(value)}`
    return text || "empty"
  }

  private fill = (values: Assignment[], spot?: Spot) => {
    const { columns, labels } = this.place(spot)
    return values
      .map((v) => {
        const column = columns.find((c) => c.id === v.column)
        return `[${labels.get(v.column) ?? "deleted column"}] to ${this.content(column, v, spot)}`
      })
      .join(", ")
  }

  private step = (step: Step): string => {
    const rows = ({ table, filters = [], match }: Picked) => {
      if (!table) return "this row"
      const place = table === this.table ? "this table" : this.tableName(table)
      const which =
        filters.length > 0
          ? ` where ${this.filters({ filters, match }, { table, button: this.table })}`
          : ""
      return `${which ? "rows" : "all rows"} of ${place}${which}`
    }
    switch (step.kind) {
      case "fill":
        return `set ${this.fill(step.values)}`
      case "add": {
        const { table, values, link, template, open } = step
        // Isiannya milik tabel tujuan, tetapi rumusnya membaca baris tombolnya.
        const { columns, labels } = this.place({ table })
        const filled = values.map((v) => {
          const column = columns.find((c) => c.id === v.column)
          return `[${labels.get(v.column) ?? "deleted column"}] = ${this.content(column, v).replace(/^= /, "")}`
        })
        return [
          `add a row ${table === this.table ? "to this table" : `in ${this.tableName(table)}`}`,
          link && `linked through ${this.name(link)}`,
          template &&
            `from the template “${this.space.title(template) ?? "deleted"}”`,
          filled.length > 0 && `with ${filled.join(", ")}`,
          open && "and open it",
        ]
          .filter(Boolean)
          .join(" ")
      }
      case "change":
        return `change ${rows(step)}: set ${this.fill(step.values, { table: step.table, button: this.table })}${step.orAdd ? ", or add a row when none matches" : ""}`
      case "duplicate":
        return `duplicate ${rows(step)}`
      case "delete":
        return `move ${rows(step)} to the Trash`
      case "push": {
        const button = this.space.tables
          .columns(step.table ?? this.table)
          .find((c) => c.id === step.button)
        return `press [${button?.name ?? "deleted button"}] in ${rows(step)}`
      }
      case "show":
        return `open ${step.table ? `the first of ${rows(step)}` : "this row"}`
      case "export":
        return `download ${rows(step)}`
      case "open":
        return `open the link ${step.column ? `in ${this.name(step.column)}` : step.formula ? `= ${this.formula(step.formula)}` : step.url}`
      case "copy":
        return `copy ${this.content(undefined, step.content)}`
      default:
        return step.kind
    }
  }

  private look({ look }: Column): string[] {
    if (!look) return []
    const { icon, color, size, label, confirm, disabled, message } = look
    return [
      [icon, color, size].filter(Boolean).join(" "),
      label && `labeled = ${this.formula(label)}`,
      disabled && `off when ${this.formula(disabled)}`,
      confirm !== undefined && `asks first${confirm ? `: “${confirm}”` : ""}`,
      message && `then says ${this.content(undefined, message)}`,
    ].filter((part): part is string => Boolean(part))
  }

  /** Jenis kolom beserta yang perlu diketahui untuk membacanya. */
  column(column: Column): string {
    const { type, format, error, reminder } = column
    const parts = [this.kind(column)]
    if (format?.style === "currency")
      parts.push(`in ${format.currency ?? "USD"}`)
    else if (format?.style) parts.push(`shown as ${format.style}`)
    if (column.initial) {
      parts.push(`starts as ${this.content(column, column.initial)}`)
    }
    if (reminder && type === "date") {
      const when = REMINDER_DAYS.find(([days]) => days === reminder.days)?.[1]
      const { unless } = reminder
      const stop = unless
        ? `, until ${this.filter({ id: "", operator: "is", ...unless })}`
        : ""
      parts.push(
        `reminds ${when?.toLowerCase() ?? `${reminder.days} days before`}${stop}`
      )
    }
    parts.push(...this.look(column))
    if (column.display) parts.push("names the rows everywhere they’re shown")
    if (error) parts.push(`broken: ${error}`)
    return `- ${this.name(column.id)}: ${parts.join("; ")}`
  }

  private kind(column: Column): string {
    const { type, options = [], relation, rollup } = column
    switch (type) {
      case "title":
        return "row name"
      case "select":
      case "multi": {
        const names = options
          .slice(0, MAX_OPTIONS)
          .map((o) => o.name || "Untitled")
        const more = options.length - names.length
        return `${type === "multi" ? "one or more" : "one"} of ${names.join(" | ") || "no options yet"}${more > 0 ? ` | … ${more} more` : ""}`
      }
      case "relation": {
        if (!relation) return "relation"
        const source = relation.column
          ? ` that link here through ${this.space.labels(relation.table).get(relation.column) ?? "a deleted column"}`
          : ""
        return `rows of ${this.tableName(relation.table)}${source}`
      }
      case "rollup": {
        const target = this.find(rollup?.relation)?.relation?.table
        const source =
          target &&
          this.space.tables.columns(target).find((c) => c.id === rollup?.column)
        if (!source) return "rollup"
        const label = calculationName(source, rollup!.calculation)
        return `rollup: ${label ?? "calculation"} of ${source.name} over ${this.name(rollup!.relation)}`
      }
      case "formula":
        return `${valueType(column)} formula = ${this.formula(column.formula ?? "")}`
      case "button":
        return `button: ${column.steps?.map(this.step).join(", then ") || "no actions"}`
      case "created":
        return "date the row was created"
      case "updated":
        return "date the row was last edited"
      case "serial":
        return `automatic number${column.prefix ? `, written ${column.prefix}-1` : ""}`
      default:
        return type
    }
  }

  view(view: View): string {
    const parts: string[] = []
    const { columns } = this
    if (view.type === "chart") parts.push(chartOf(view, columns).title)
    else if (view.type === "pivot") parts.push(pivotOf(view, columns).title)
    else if (view.type === "table") {
      const by = groupings(view, columns).map(({ column, interval }) =>
        valueType(column) === "date"
          ? `${this.name(column.id)} per ${INTERVALS[interval]}`
          : this.name(column.id)
      )
      if (by.length > 0) parts.push(`grouped by ${by.join(", then ")}`)
    } else {
      const by = viewColumn(view, columns)
      if (by) parts.push(`by ${this.name(by.id)}`)
    }
    if (view.filters.length > 0) parts.push(`where ${this.filters(view)}`)
    if (view.sorts.length > 0) {
      const sorts = view.sorts.map(
        (s) => `${this.name(s.column)} ${s.direction}`
      )
      parts.push(`sorted by ${sorts.join(", ")}`)
    }
    parts.push(...this.display(view))
    return `- “${view.name || "Untitled"}” (${view.id}): ${[view.type, ...parts].join("; ")}`
  }

  /** Yang tidak memengaruhi baris mana yang tampil. */
  private display(view: View): string[] {
    const { columns } = this
    const parts: string[] = []
    const { nest, dependency, calculations = {}, colors = [], form } = view
    if (nest) parts.push(`sub-items through ${this.name(nest)}`)
    if (dependency) parts.push(`depends on ${this.name(dependency.column)}`)
    const totals = Object.entries(calculations).flatMap(([id, wanted]) => {
      const column = this.find(id)
      const name = column && calculationName(column, wanted)
      return name && view.type === "table" ? `${this.name(id)} ${name}` : []
    })
    if (totals.length > 0) parts.push(`totals: ${totals.join(", ")}`)
    for (const { when, color, column } of colors) {
      parts.push(
        `${color}${column ? ` ${this.name(column)}` : ""} when ${this.filter(when)}`
      )
    }
    if (form?.required?.length) {
      parts.push(`required: ${form.required.map(this.name).join(", ")}`)
    }
    if (showsColumns(view) && view.hidden?.length) {
      const ordered = orderedColumns(columns, view.order)
      const shown = visibleColumns(ordered, view.hidden)
      const hidden = ordered.filter((c) => !shown.includes(c))
      const names = (list: Column[]) =>
        list.map((c) => this.name(c.id)).join(", ")
      if (hidden.length > 0) {
        parts.push(
          hidden.length < shown.length
            ? `hides ${names(hidden)}`
            : `shows ${names(shown)}`
        )
      }
    }
    return parts
  }

  rule = ({ when, then }: Rule) =>
    `- When ${this.filter(when)}, set ${this.fill(then)}`

  /** Jadwal, aturan, dan kunci tabel ini. */
  automations(): string[] {
    const { automations } = this.space.config(this.table)
    const { rules = [], repeats = [], schedules = [], lock } = automations ?? {}
    return [
      ...rules.map(this.rule),
      ...repeats.map(
        (repeat) =>
          `- ${describeRepeat(repeat)}, a row is added from the template “${this.space.title(repeat.template) ?? "deleted"}”`
      ),
      ...schedules.map(
        (schedule) =>
          `- Schedule “${schedule.name}”${schedule.off ? " (off)" : ""}, ${describeSchedule(schedule)}: ${schedule.steps.map(this.step).join(", then ")}`
      ),
      ...(lock === "rows" ? ["- Locked: nothing can be changed"] : []),
      ...(lock === "setup" ? ["- Its columns and views are locked"] : []),
    ]
  }
}
