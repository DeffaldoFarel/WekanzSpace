import { describeRepeat, REMINDER_DAYS, ruleSteps } from "../src/lib/automation"
import { describeSchedule } from "../src/lib/schedule"
import { BUTTON, visitNodes } from "../src/lib/blocks"
import { readPageButton, type PageButton } from "../src/lib/button-steps"
import { chartOf } from "../src/lib/chart"
import { controlColumn } from "../src/lib/controls"
import type { Blocks } from "../src/lib/documents"
import { groupings, INTERVALS } from "../src/lib/groups"
import type { NumberFormat } from "../src/lib/number-format"
import { controlsIn } from "../src/lib/page-formulas"
import { pivotOf } from "../src/lib/pivot"
import { calculationsFor, showCalculation } from "../src/lib/summary"
import { builtInTemplates } from "../src/lib/templates"
import {
  boardKey,
  colorColumn,
  formatValue,
  groupOf,
  isFilterGroup,
  orderedColumns,
  showsColumns,
  showsPart,
  valueType,
  viewColumn,
  visibleColumns,
  type Assignment,
  type Column,
  type Content,
  type FilterItem,
  type Picked,
  type Rule,
  type Schedule,
  type Step,
  type View,
} from "../src/lib/table"
import { filterFormula } from "./conditions"
import { NAME_HEIGHTS, PARTS } from "./view-parts"
import type { Spot, Workspace } from "./workspace"

// Susunan sebuah tabel sebagai kalimat pendek yang dibaca agen. Syarat dan
// isiannya ditulis seperti yang diterima alat yang membangun tabel.

/** Pilihan sebanyak ini cukup untuk mengenali polanya. */
const MAX_OPTIONS = 60

/** Cara sebuah angka ditulis, dengan nama pengaturan yang diterima alatnya. */
function formatParts({ style, currency = "USD", ...rest }: NumberFormat) {
  const { decimals, ungrouped, symbol, max, min, step } = rest
  const { look, color, hideNumber, icon, units, round } = rest
  return [
    style === "currency"
      ? `in ${currency}`
      : style !== "plain" && `shown as ${style}`,
    decimals !== undefined && `${decimals} decimals`,
    ungrouped && "no thousands separator",
    symbol && `symbol ${symbol}`,
    min !== undefined && `min ${min}`,
    max !== undefined && `max ${max}`,
    step !== undefined && `step ${step}`,
    look,
    color,
    hideNumber && "number hidden",
    icon && `icon ${icon}`,
    units && `units ${units}`,
    round && `rounded to the ${round}`,
  ].filter((part): part is string => Boolean(part))
}

/** Hitungan menurut nama yang diterima alatnya. */
const calculationName = (column: Column, id: string) =>
  [showCalculation, ...calculationsFor(column)]
    .find(([known]) => known === id)?.[1]
    .toLowerCase()

/** Tombol-tombol di isi sebuah halaman. */
export const buttonsIn = (blocks: Blocks) => {
  const found: { id: string; button: PageButton }[] = []
  visitNodes(blocks, ({ id, type, props }) => {
    if (type === BUTTON) {
      found.push({ id: String(id), button: readPageButton(props) })
    }
  })
  return found
}

/** Kontrol dan tombol lain di tempat tombolnya. */
export type PageScope = {
  controls: Column[]
  buttons?: { id: string; name: string }[]
}

export class Describer {
  private readonly space: Workspace
  private readonly table: string
  private readonly labels: Map<string, string>
  readonly columns: Column[]
  private readonly onPage?: PageScope

  /** Dengan `onPage`, langkahnya tidak berdiri di sebuah baris. */
  constructor(space: Workspace, table: string, onPage?: PageScope) {
    this.space = space
    this.table = table
    this.onPage = onPage
    this.labels = onPage
      ? space.labels(undefined, onPage.controls)
      : space.labels(table)
    this.columns = onPage ? [] : space.tables.columns(table)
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

  /** Tempat rumus di baris `table`, yang bisa membaca tempat tombolnya. */
  private rowOf = (table: string): Spot => ({
    table,
    button: this.onPage?.controls ?? this.table,
  })

  steps = (steps: Step[]) => steps.map(this.step).join(", then ")

  private step = (step: Step): string => {
    const rows = ({ table, filters = [], match }: Picked) => {
      if (!table) return "this row"
      const place = table === this.table ? "this table" : this.tableName(table)
      const which =
        filters.length > 0
          ? ` where ${this.filters({ filters, match }, this.rowOf(table))}`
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
        return `change ${rows(step)}: set ${this.fill(step.values, this.rowOf(step.table))}${step.orAdd ? ", or add a row when none matches" : ""}`
      case "duplicate":
        return `duplicate ${rows(step)}`
      case "delete":
        return `move ${rows(step)} to the Trash`
      case "push": {
        if (this.onPage && !step.table) {
          const found = this.onPage.buttons?.find((b) => b.id === step.button)
          return `press “${found?.name ?? "deleted button"}” on this page`
        }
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
      case "page": {
        const source = builtInTemplates.find((t) => t.id === step.template)
        const template =
          step.template &&
          (source?.name ?? this.space.title(step.template) ?? "deleted")
        return `create a page${template ? ` from the template “${template}”` : ""}${step.parent ? ` in “${this.space.title(step.parent) ?? "deleted page"}”` : ""}`
      }
      case "copyPage":
        return `duplicate the page “${this.space.title(step.page) ?? "deleted page"}”`
      case "control": {
        const control = this.control(step.control)
        return `set “${control?.name ?? "deleted control"}” to ${this.content(control, step.content)}`
      }
      case "reset":
        return step.control === undefined
          ? "reset all controls on this page"
          : `reset “${this.control(step.control)?.name ?? "deleted control"}”`
    }
  }
  private control = (id: string) =>
    this.onPage?.controls.find((c) => c.id === id)

  /** Langkah tombol dan kontrol di sebuah halaman. */
  static ofPage(space: Workspace, blocks: Blocks) {
    const buttons = buttonsIn(blocks)
    return new Describer(space, "", {
      controls: controlsIn(blocks).map(controlColumn),
      buttons: buttons.map(({ id, button }) => ({ id, name: button.label })),
    })
  }
  button = (id: string, { label, steps, look }: PageButton) =>
    `- “${label || "Untitled"}” (${id}): ${[this.steps(steps) || "not set up yet", ...this.look({ look })].join("; ")}`
  buttons = (list: { id: string; button: PageButton }[]) =>
    list.map(({ id, button }) => this.button(id, button))

  look({ look }: Pick<Column, "look">): string[] {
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
    if (format) parts.push(...formatParts(format))
    const { dates, appearance, sorted, relation } = column
    if (dates) {
      const { date, time } = dates
      parts.push(
        `dates shown as ${[date ?? "medium", time && `time ${time === "24" ? time : "hidden"}`].filter(Boolean).join(", ")}`
      )
    }
    if (appearance) parts.push(`display ${appearance}`)
    if (sorted) parts.push(`options sorted ${sorted}`)
    if (relation?.single) parts.push("at most one row")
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
    if (column.description) parts.push(`note: “${column.description}”`)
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
          .map(
            (o) =>
              (o.name || "Untitled") + (column.status ? ` (${groupOf(o)})` : "")
          )
        const more = options.length - names.length
        return `${column.status ? "status, " : ""}${type === "multi" ? "one or more" : "one"} of ${names.join(" | ") || "no options yet"}${more > 0 ? ` | … ${more} more` : ""}`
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
        return `button: ${this.steps(column.steps ?? []) || "no actions"}`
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

  private chart(view: View): string[] {
    const chart = chartOf(view, this.columns)
    const { kind, order, target, hidden, compare } = chart
    return [
      `${kind} chart, ${chart.title}`,
      order && `${order} first`.replace("name first", "by name"),
      target !== undefined && `target ${chart.format(target)}`,
      compare && `compared with the previous ${compare.interval}`,
      hidden.length > 0 && `${hidden.length} groups hidden`,
    ].filter((part) => typeof part === "string")
  }

  view(view: View): string {
    const parts: string[] = []
    const { columns } = this
    if (view.type === "chart") parts.push(...this.chart(view))
    else if (view.type === "pivot") parts.push(pivotOf(view, columns).title)
    else if (view.type === "table") {
      const by = groupings(view, columns).map(
        ({ column, interval, side, order }) =>
          [
            this.name(column.id),
            valueType(column) === "date" && `per ${INTERVALS[interval]}`,
            side && `(${side})`,
            order &&
              `(groups ${typeof order === "string" ? order : "in their own order"})`,
          ]
            .filter(Boolean)
            .join(" ")
      )
      if (by.length > 0) parts.push(`grouped by ${by.join(", then ")}`)
    } else {
      const by = viewColumn(view, columns)
      if (by) parts.push(`by ${this.name(by.id)}`)
      const { hiddenGroups = [] } = view
      if (by && view.type === "board" && hiddenGroups.length > 0) {
        const names = [null, ...(by.options ?? [])].flatMap((option) =>
          hiddenGroups.includes(boardKey(by.id, option?.id ?? null))
            ? (option?.name ?? "no option")
            : []
        )
        if (names.length > 0) parts.push(`hides groups ${names.join(" | ")}`)
      }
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
    if (dependency) {
      parts.push(
        `depends on ${this.name(dependency.column)}${dependency.shift ? ", moving later rows when dates overlap" : ""}`
      )
    }
    const colored = view.type === "timeline" && colorColumn(view, columns)
    if (colored) parts.push(`colored by ${this.name(colored.id)}`)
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
    if (view.type === "gallery") {
      const { preview, size, fit, noIcon, wrap, compact } = view.cards ?? {}
      const file = this.find(preview)
      parts.push(
        [
          `cards with ${file ? this.name(file.id) : (preview ?? "cover")}`,
          size,
          fit && "whole image",
          noIcon && "no icon",
          wrap && "wrapped text",
          compact === false && "list layout",
        ]
          .filter(Boolean)
          .join(", ")
      )
      if (view.openIn) parts.push(`opens rows in ${view.openIn}`)
    }
    if (view.limit) parts.push(`loads ${view.limit} at a time`)
    const without = Object.entries(PARTS).flatMap(([name, { part }]) =>
      showsPart(view, part) ? [] : name
    )
    if (without.length > 0) parts.push(`without ${without.join(", ")}`)
    if (view.type === "table") {
      const height = Object.entries(NAME_HEIGHTS).find(
        ([, lines]) => lines === view.nameLines
      )?.[0]
      if (view.nameLines !== 1 && height) parts.push(`name_height ${height}`)
      if (view.openButton) parts.push("open button always in sight")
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

  rule = (rule: Rule) => {
    const { on, when, steps, again } = rule
    const isOpen = isFilterGroup(when) && when.filters.length === 0
    const condition = isOpen
      ? ""
      : isFilterGroup(when)
        ? this.filters(when)
        : this.filter(when)
    const start =
      on === "add"
        ? `When a row is added${condition && ` where ${condition}`}`
        : `When ${condition}`
    const often =
      on === "add" || !steps?.length
        ? ""
        : again
          ? " (every time)"
          : " (once per row)"
    return `- ${start}, ${this.steps(ruleSteps(rule))}${often}`
  }

  /** Langkahnya tidak berdiri di baris mana pun, walau milik tabel ini. */
  schedule = ({ name, off, steps, ...timing }: Schedule) =>
    `- Schedule “${name}”${off ? " (off)" : ""}, ${describeSchedule(timing)}: ${new Describer(this.space, this.table, { controls: [] }).steps(steps)}`

  /** Urutan kolom di halaman barisnya, bila berbeda dari tabelnya. */
  rowOrder(): string | undefined {
    const order = this.space.config(this.table).automations?.rowOrder
    if (!order) return undefined
    const names = orderedColumns(this.columns, order)
      .filter((c) => c.type !== "title")
      .map((c) => this.name(c.id))
    return `On the page of a row, the columns are in this order: ${names.join(", ")}`
  }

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
      ...schedules.map(this.schedule),
      ...(lock === "rows" ? ["- Locked: nothing can be changed"] : []),
      ...(lock === "setup" ? ["- Its columns and views are locked"] : []),
    ]
  }
}
