import { describeRepeat, REMINDER_DAYS } from "../src/lib/automation"
import { chartOf } from "../src/lib/chart"
import { groupings, INTERVALS } from "../src/lib/groups"
import { pivotOf } from "../src/lib/pivot"
import { calculationsFor, showCalculation } from "../src/lib/summary"
import {
  formatValue,
  isFilterGroup,
  needsValue,
  operatorsFor,
  valueType,
  viewColumn,
  type Assignment,
  type Column,
  type Content,
  type FilterItem,
  type Rule,
  type Step,
  type View,
} from "../src/lib/table"
import { plural } from "../src/lib/utils"
import type { Workspace } from "./workspace"

// Susunan sebuah tabel sebagai kalimat pendek yang dibaca agen.

/** Pilihan sebanyak ini cukup untuk mengenali polanya. */
const MAX_OPTIONS = 60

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
  private formula = (source: unknown) =>
    this.space.editable(String(source), this.labels)
  private find = (id?: string) => this.columns.find((c) => c.id === id)
  private tableName = (id: string) =>
    `“${this.space.title(id) ?? "deleted table"}” (${id})`

  filter = (item: FilterItem): string => {
    if (isFilterGroup(item)) {
      const word = item.match === "any" ? " or " : " and "
      return `(${item.filters.map(this.filter).join(word)})`
    }
    if (item.formula !== undefined) return this.formula(item.formula)
    const column = this.find(item.column)
    if (!column) return "a deleted column"
    const operator = operatorsFor(column).find(([id]) => id === item.operator)
    const value = needsValue(item.operator)
      ? ` ${formatValue(column, item.value) || "(not set)"}`
      : ""
    return `${this.name(column.id)} ${operator?.[1] ?? item.operator}${value}`
  }

  private filters = ({ filters, match }: Pick<View, "filters" | "match">) =>
    filters.map(this.filter).join(match === "any" ? " or " : " and ")

  private content(column: Column | undefined, { kind, value }: Content) {
    if (kind === "formula") return `= ${this.formula(value)}`
    if (kind === "today") {
      const days = Number(value) || 0
      return days === 0
        ? "today"
        : `today ${days > 0 ? "+" : "−"} ${plural(Math.abs(days), "day")}`
    }
    const text = column ? formatValue(column, value) : String(value ?? "")
    return kind === "add" ? `its value + ${text}` : text || "empty"
  }

  private fill = (values: Assignment[]) =>
    values
      .map(
        (v) =>
          `${this.name(v.column)} to ${this.content(this.find(v.column), v)}`
      )
      .join(", ")

  private step = (step: Step): string => {
    const at = (table?: string) =>
      table && table !== this.table ? ` in ${this.tableName(table)}` : ""
    switch (step.kind) {
      case "fill":
        return `set ${this.fill(step.values)}`
      case "add":
        return `add a row${at(step.table) || " to this table"}`
      case "change":
        return `change matching rows${at(step.table)}`
      case "duplicate":
        return `duplicate rows${at(step.table)}`
      case "delete":
        return `move rows to the Trash${at(step.table)}`
      case "push":
        return `press another button${at(step.table)}`
      case "show":
        return `open a row${at(step.table)}`
      case "export":
        return `download rows${at(step.table)}`
      case "open":
        return "open a link"
      case "copy":
        return "copy text"
      default:
        return step.kind
    }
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
        ? `, until ${this.name(unless.column)} is ${this.content(this.find(unless.column), { kind: "set", value: unless.value })}`
        : ""
      parts.push(
        `reminds ${when?.toLowerCase() ?? `${reminder.days} days before`}${stop}`
      )
    }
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
        const label = [showCalculation, ...calculationsFor(source)].find(
          ([id]) => id === rollup!.calculation
        )?.[1]
        return `${label ?? "calculation"} of ${source.name} over ${this.name(rollup!.relation)}`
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
    return `- “${view.name || "Untitled"}” (${view.id}): ${[view.type, ...parts].join("; ")}`
  }

  rule = ({ when, then }: Rule) =>
    `- When ${this.filter(when)}, set ${this.fill(then)}`

  /** Jadwal, aturan, dan kunci tabel ini. */
  automations(): string[] {
    const { automations } = this.space.config(this.table)
    const { rules = [], repeats = [], lock } = automations ?? {}
    return [
      ...rules.map(this.rule),
      ...repeats.map(
        (repeat) =>
          `- ${describeRepeat(repeat)}, a row is added from the template “${this.space.title(repeat.template) ?? "deleted"}”`
      ),
      ...(lock === "rows" ? ["- Locked: nothing can be changed"] : []),
      ...(lock === "setup" ? ["- Its columns and views are locked"] : []),
    ]
  }
}
