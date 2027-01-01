import {
  CHART_DEFAULTS,
  axisColumns,
  chartCalculations,
  chartColumns,
  hasSeries,
} from "../src/lib/chart"
import { groupColumns, nestColumns } from "../src/lib/groups"
import { pivotSettings } from "../src/lib/pivot"
import { calculationsFor } from "../src/lib/summary"
import {
  NEST_PAIR,
  addView,
  alwaysHidden,
  changeView,
  formColumns,
  dataColumns,
  formulaFilter,
  hiddenPair,
  isFilterGroup,
  newId,
  newView,
  retypeView,
  showsColumns,
  isChoice,
  valueType,
  viewColumns,
  type ChartSettings,
  type Column,
  type GroupOrder,
  type GroupSide,
  type DatabaseConfig,
  type Filter,
  type View,
  type ViewPart,
  type ViewType,
} from "../src/lib/table"
import { toFilters } from "./conditions"
import type { Plan } from "./plan"
import { findCalculation } from "./setup"
import type { ViewInput } from "./shapes"
import { NAME_HEIGHTS, PARTS } from "./view-parts"
import { ToolError } from "./workspace"

// Tampilan sebuah tabel dari agen.

const HEIGHTS = { short: 1, medium: 2, tall: 4, fit: 0 }

/** Pengaturan yang hanya berarti untuk jenis tampilan tertentu. */
const ONLY_FOR: Partial<Record<keyof ViewInput, ViewType[]>> = {
  sort: [
    "table",
    "board",
    "calendar",
    "timeline",
    "list",
    "gallery",
    "chart",
    "pivot",
  ],
  columns: ["table", "board", "list", "gallery", "form"],
  by: ["table", "board", "calendar", "timeline", "chart", "pivot"],
  per: ["table", "chart", "pivot"],
  then_by: ["table", "pivot", "chart"],
  then_per: ["table", "pivot", "chart"],
  chart: ["chart"],
  chart_options: ["chart"],
  value: ["chart", "pivot"],
  calculation: ["chart", "pivot"],
  totals: ["table"],
  colors: ["table", "board", "list", "gallery"],
  freeze: ["table"],
  row_height: ["table"],
  limit: ["table", "gallery"],
  cards: ["gallery"],
  open_in: ["gallery"],
  sub_items: ["table"],
  depends_on: ["timeline"],
  scale: ["timeline"],
  color_by: ["timeline"],
  shift_overlaps: ["timeline"],
  name_height: ["table"],
  open_button: ["table"],
  description: ["form"],
  required: ["form"],
}

/** Tambahkan tampilan, atau ubah tampilan `id`. Mengembalikan ID-nya. */
export function buildView(
  plan: Plan,
  table: string,
  given: ViewInput,
  id?: string
): string {
  const config = plan.config(table)
  let view: View
  if (id === undefined) {
    view = newView(given.type ?? "table", config, given.name?.trim())
    // Yang tersembunyi di mana-mana hanya kolom pembantu.
    const hidden = alwaysHidden(config.views)
    if (showsColumns(view) && hidden.length > 0) view.hidden = hidden
  } else {
    view = config.views.find((v) => v.id === id)!
    if (given.type) view = retypeView(view, given.type, config.views)
  }
  const name = given.name?.trim()
  if (name) {
    const twin = config.views.find(
      (v) => v.id !== id && v.name.toLowerCase() === name.toLowerCase()
    )
    if (twin) {
      throw new ToolError(
        `“${twin.name}” is already a view of this table. To change it, give view: ${twin.id}.`
      )
    }
    view = { ...view, name }
  }
  for (const [key, types] of Object.entries(ONLY_FOR)) {
    if (given[key as keyof ViewInput] === undefined) continue
    if (types.includes(view.type)) continue
    throw new ToolError(
      `“${key}” is only for ${types.join(", ")} views, and this is a ${view.type}.`
    )
  }
  let nest: string | undefined
  if (given.sub_items && isAuto(config, given.sub_items)) {
    nest = parentColumn(plan, table)
    if (!nest) {
      const pair = hiddenPair(table, NEST_PAIR)
      plan.change(table, pair.add)
      view = { ...view, hidden: [...(view.hidden ?? []), ...pair.ids] }
      nest = pair.ids[0]
    }
    given = { ...given, sub_items: undefined }
  }
  const next = {
    ...view,
    ...new Settings(plan, table, view, given).patch(),
    ...(nest && { nest }),
  }
  const tidy = Object.fromEntries(
    Object.entries(next).filter(([, value]) => value !== undefined)
  ) as View
  plan.change(
    table,
    id === undefined ? addView(tidy) : changeView(id, () => next)
  )
  return next.id
}

/**
 * Sub-baris tanpa menyebut relasinya, seperti pilihan On di aplikasi. Kolom
 * yang memang bernama "auto" tetap bisa dipilih.
 */
const isAuto = ({ columns }: DatabaseConfig, name: string) =>
  name.trim().toLowerCase() === "auto" &&
  !columns.some((c) => c.name.toLowerCase() === "auto")

/** Relasi yang sudah mencatat induk barisnya di tabel ini. */
function parentColumn(plan: Plan, table: string): string | undefined {
  const fitting = nestColumns(plan.now.tables.columns(table), table)
  const { views } = plan.config(table)
  return (
    fitting.find((c) => views.some((v) => v.nest === c.id)) ??
    fitting.find((c) => c.name === NEST_PAIR[0])
  )?.id
}

class Settings {
  private readonly plan: Plan
  private readonly table: string
  private readonly view: View
  private readonly given: ViewInput
  private readonly columns: Column[]

  constructor(plan: Plan, table: string, view: View, given: ViewInput) {
    this.plan = plan
    this.table = table
    this.view = view
    this.given = given
    this.columns = plan.now.tables.columns(table)
  }

  private column = (name: string) => this.plan.now.column(this.table, name)

  private among(name: string, fitting: Column[], what: string): Column {
    const column = this.column(name)
    if (fitting.includes(column)) return column
    throw new ToolError(
      `[${column.name}] can’t be ${what}. ${
        fitting.length > 0
          ? `Columns that can: ${fitting.map((c) => `[${c.name}]`).join(", ")}`
          : "This table has no column that can."
      }`
    )
  }

  private condition(source: string, what: string): string {
    return this.plan.now.condition(source, this.table, what).stored
  }

  patch(): Partial<View> {
    const { given } = this
    return {
      ...(given.where !== undefined && this.filters(given.where)),
      ...(given.sort && {
        sorts: given.sort.map(({ column, direction = "asc" }) => ({
          column: this.among(column, dataColumns(this.columns), "sorted by").id,
          direction,
        })),
      }),
      ...(given.columns && this.shown(given.columns)),
      ...this.grouping(),
      ...this.measure(),
      ...(given.totals && { calculations: this.totals(given.totals) }),
      ...(given.colors && {
        colors: given.colors.map(({ where, color, column }) => ({
          id: newId(),
          when: this.oneFilter(where),
          color,
          ...(column && { column: this.column(column).id }),
        })),
      }),
      ...(given.freeze !== undefined && {
        frozen: given.freeze.trim() ? this.column(given.freeze).id : undefined,
      }),
      ...(given.row_height && { lines: HEIGHTS[given.row_height] }),
      ...(given.limit && { limit: given.limit }),
      ...(given.cards && { cards: this.cards(given.cards) }),
      ...(given.open_in && { openIn: given.open_in }),
      ...(given.sub_items !== undefined && {
        nest: given.sub_items.trim()
          ? this.among(
              given.sub_items,
              nestColumns(this.columns, this.table),
              "used for sub-items: it has to be a relation to this same table"
            ).id
          : undefined,
      }),
      ...this.dependency(),
      ...(given.scale && { scale: given.scale }),
      ...(given.color_by !== undefined && {
        // Kosong berarti tanpa warna; undefined memakai kolom yang pertama.
        color:
          given.color_by.trim() &&
          this.among(
            given.color_by,
            this.columns.filter((c) => c.type === "select"),
            "used for colors: it has to be a select or status column"
          ).id,
      }),
      ...(given.hide && { without: this.without(given.hide) }),
      ...(given.name_height && {
        nameLines: NAME_HEIGHTS[given.name_height],
      }),
      ...(given.open_button !== undefined && {
        openButton: given.open_button || undefined,
      }),
      ...this.form(),
    }
  }

  private dependency(): Partial<View> {
    const { depends_on: wanted, shift_overlaps: shift } = this.given
    if (wanted === undefined && shift === undefined) return {}
    const column =
      wanted === undefined
        ? this.view.dependency?.column
        : wanted.trim() &&
          this.among(
            wanted,
            nestColumns(this.columns, this.table),
            "used for dependencies: it has to be a relation to this same table"
          ).id
    if (!column) {
      if (shift) throw new ToolError("“shift_overlaps” needs “depends_on”.")
      return { dependency: undefined }
    }
    return {
      dependency: {
        column,
        ...((shift ?? this.view.dependency?.shift) && { shift: true }),
      },
    }
  }

  private without(names: NonNullable<ViewInput["hide"]>) {
    const { type } = this.view
    const parts = names.map((name) => {
      const { part, types }: { part: ViewPart; types?: ViewType[] } =
        PARTS[name]
      if (type === "form" ? part !== "title" : types && !types.includes(type)) {
        throw new ToolError(`A ${type} has no “${name}” to hide.`)
      }
      return part
    })
    return parts.length > 0 ? [...new Set(parts)] : undefined
  }

  private cards(given: NonNullable<ViewInput["cards"]>): View["cards"] {
    const { image, size, fit, icon, wrap, layout } = given
    const wanted = image?.trim()
    const preview =
      wanted === undefined || ["cover", "content", "none"].includes(wanted)
        ? wanted
        : this.among(
            wanted,
            this.columns.filter((c) => c.type === "file"),
            "shown on cards: it needs a file column, or cover, content, or none"
          ).id
    return {
      ...this.view.cards,
      ...(preview && { preview }),
      ...(size && { size }),
      ...(fit !== undefined && { fit }),
      ...(icon !== undefined && { noIcon: !icon }),
      ...(wrap !== undefined && { wrap }),
      ...(layout && { compact: layout === "compact" }),
    }
  }

  private filters(where: string): Partial<View> {
    if (!where.trim()) return { filters: [], match: undefined }
    const { filters, match } = toFilters(
      this.condition(where, "“where”"),
      this.columns
    )
    return { filters, match: match === "any" ? match : undefined }
  }

  private oneFilter(where: string): Filter {
    const stored = this.condition(where, "The condition of a color")
    const { filters } = toFilters(stored, this.columns)
    const [first] = filters
    return filters.length === 1 && !isFilterGroup(first)
      ? first
      : formulaFilter(stored)
  }

  private shown(names: string[]): Partial<View> {
    const chosen = [...new Set(names.map((name) => this.column(name).id))]
    if (this.view.type === "form") {
      const questions = formColumns({ ...this.view, hidden: [] }, this.columns)
      for (const name of names) this.among(name, questions, "a question")
    }
    const others = this.columns
      .map(({ id }) => id)
      .filter((id) => id !== "title" && !chosen.includes(id))
    return {
      hidden: others,
      order: ["title", ...chosen.filter((id) => id !== "title"), ...others],
    }
  }

  // ── Kelompok ───────────────────────────────────────────────────────────────

  private grouping(): Partial<View> {
    const { view, given, columns } = this
    const { by, per, then_by: thenBy, then_per: thenPer } = given
    const { position, then_position: thenPosition } = given
    const { group_order: order, then_group_order: thenOrder } = given
    if (view.type !== "table" && (position ?? thenPosition)) {
      throw new ToolError("Only a table has a “position” for its groups.")
    }
    if (view.type !== "table" && (order ?? thenOrder)) {
      throw new ToolError("Only a table has a “group_order”.")
    }
    const sideOf = (given: typeof position, before?: GroupSide) =>
      given === undefined ? before : given === "inline" ? undefined : given
    const patch: Partial<View> = {}
    const isGroup = view.type === "chart" || view.type === "pivot"
    const fitting =
      view.type === "table"
        ? groupColumns(columns)
        : isGroup
          ? chartColumns(columns)
          : viewColumns(view, columns)
    const isDate = (id?: string) =>
      columns.some((c) => c.id === id && valueType(c) === "date")

    if (by !== undefined) {
      if (by.trim()) {
        const what =
          view.type === "calendar" || view.type === "timeline"
            ? "its date: it needs a date column that is typed in"
            : view.type === "board"
              ? "its groups: a board needs a select column"
              : "grouped by"
        patch.column = this.among(by, fitting, what).id
      } else if (view.type === "table") {
        Object.assign(patch, { column: undefined, subgroup: undefined })
      } else throw new ToolError(`A ${view.type} needs a column in “by”.`)
      if (view.type === "table") {
        patch.collapsed = undefined
        if (patch.column !== view.column) patch.groupOrder = undefined
      }
    } else if (fitting.length === 0 && view.type !== "table") {
      const what = view.type === "board" ? "select" : "date"
      if (!["list", "gallery", "form"].includes(view.type)) {
        throw new ToolError(
          `A ${view.type} needs a ${what} column. Add one with update_table first.`
        )
      }
    }
    const main = "column" in patch ? patch.column : view.column
    if (per && !isDate(main)) {
      throw new ToolError("“per” goes with a date column in “by”.")
    }
    if (view.type === "table" && (per === "weekday" || thenPer === "weekday")) {
      throw new ToolError("“weekday” only works in a chart or pivot.")
    }
    if (view.type === "table") {
      if (per) patch.interval = per
      if (order !== undefined) {
        if (!main) throw new ToolError("“group_order” needs a group in “by”.")
        patch.groupOrder = this.groupOrder(order, main)
      }
      if (position) {
        if (!main) {
          throw new ToolError("“position” needs a group in “by”.")
        }
        Object.assign(patch, { side: sideOf(position), collapsed: undefined })
      }
      if (thenBy !== undefined || thenPer || thenPosition || thenOrder) {
        const column = thenBy?.trim()
          ? this.among(thenBy, fitting, "grouped by").id
          : thenBy === undefined
            ? view.subgroup?.column
            : undefined
        if (column && !main) {
          throw new ToolError("“then_by” needs a first group in “by”.")
        }
        if (column === main && !isDate(column)) {
          throw new ToolError("“by” and “then_by” are the same column.")
        }
        if (thenPer && !isDate(column)) {
          throw new ToolError("“then_per” goes with a date in “then_by”.")
        }
        if (thenPosition && !column) {
          throw new ToolError("“then_position” needs a group in “then_by”.")
        }
        if (thenOrder && !column) {
          throw new ToolError("“then_group_order” needs a group in “then_by”.")
        }
        const placed = thenOrder
          ? this.groupOrder(thenOrder, column!)
          : column === view.subgroup?.column
            ? view.subgroup?.order
            : undefined
        const side = sideOf(thenPosition, view.subgroup?.side)
        if (thenPosition) patch.collapsed = undefined
        patch.subgroup = column
          ? {
              column,
              ...(side && { side }),
              ...(placed && { order: placed }),
              ...(isDate(column) && {
                interval: thenPer ?? view.subgroup?.interval ?? "month",
              }),
            }
          : undefined
      }
    }
    if (view.type === "chart") {
      const chart = { ...CHART_DEFAULTS, ...view.chart }
      const kind = given.chart ?? chart.kind
      if (per) chart.interval = per
      if (thenBy !== undefined) {
        if (thenBy.trim() && !hasSeries(kind) && kind !== "scatter") {
          throw new ToolError(`A ${kind} chart can’t be split with “then_by”.`)
        }
        chart.split = thenBy.trim()
          ? this.among(thenBy, fitting, "grouped by").id
          : undefined
      }
      if (thenPer) {
        if (!isDate(chart.split)) {
          throw new ToolError("“then_per” goes with a date in “then_by”.")
        }
        chart.splitInterval = thenPer
      }
      // Yang disembunyikan adalah kelompok dari kolom yang lama.
      if (per || (by !== undefined && patch.column !== view.column)) {
        chart.hidden = undefined
      }
      if (per || thenBy !== undefined || thenPer || by !== undefined) {
        patch.chart = chart
      }
    }
    if (view.type === "pivot" && (per || thenBy !== undefined || thenPer)) {
      const settings = pivotSettings(view)
      const across =
        thenBy === undefined
          ? settings.across
          : thenBy.trim() && this.among(thenBy, fitting, "grouped by").id
      if (thenPer && !isDate(across)) {
        throw new ToolError("“then_per” goes with a date in “then_by”.")
      }
      patch.pivot = {
        ...settings,
        across,
        interval: per ?? settings.interval,
        acrossInterval: thenPer ?? settings.acrossInterval,
      }
    }
    return patch
  }

  /** Nama kelompok menjadi kunci yang dipakai tabelnya; lihat bucketsOf. */
  private groupOrder(order: "asc" | "desc" | string[], id: string): GroupOrder {
    if (typeof order === "string") return order
    const column = this.columns.find((c) => c.id === id)!
    const type = valueType(column)
    if (type === "date" || column.type === "relation") {
      throw new ToolError(
        `The groups of [${column.name}] can only be ordered asc or desc.`
      )
    }
    return this.groupKeys(order, column)
  }

  private groupKeys(names: string[], column: Column): string[] {
    const type = valueType(column)
    return names.map((name) => {
      const wanted = name.trim()
      if (!wanted) return ""
      if (!isChoice(type)) return `=${wanted}`
      const option = column.options?.find(
        (o) => o.name.toLowerCase() === wanted.toLowerCase()
      )
      if (option) return option.id
      const names = column.options?.map((o) => `“${o.name}”`).join(", ")
      throw new ToolError(
        `[${column.name}] has no option “${wanted}”. Options: ${names || "none"}`
      )
    })
  }

  // ── Yang dihitung ──────────────────────────────────────────────────────────

  private measure(): Partial<View> {
    const { view, given } = this
    const { chart: kind, value, calculation, chart_options: options } = given
    if (!kind && !options && value === undefined && calculation === undefined) {
      return {}
    }
    const isChart = view.type === "chart"
    // Yang sudah diatur bersama kelompoknya ikut dibawa.
    const grouped = this.grouping()
    const settings = isChart
      ? { ...CHART_DEFAULTS, ...view.chart, ...grouped.chart }
      : { ...pivotSettings(view), ...grouped.pivot }
    const type = isChart ? (kind ?? (settings as ChartSettings).kind) : "bar"
    const measured =
      value === undefined
        ? this.columns.find((c) => c.id === settings.measure)
        : value.trim()
          ? this.among(value, dataColumns(this.columns), "calculated")
          : undefined
    let chosen = "count"
    if (measured) {
      const choices = chartCalculations(type, measured)
      const wanted =
        calculation ??
        (value === undefined ? settings.calculation : choices[0]?.[0])
      if (!wanted) {
        throw new ToolError(`[${measured.name}] can’t be calculated here.`)
      }
      chosen = findCalculation(choices, wanted, measured)
    } else if (
      calculation !== undefined &&
      calculation.toLowerCase() !== "count"
    ) {
      throw new ToolError("“calculation” needs a column in “value”.")
    }
    const result = {
      ...settings,
      measure: measured?.id,
      calculation: chosen,
    }
    return isChart
      ? {
          chart: {
            ...(result as ChartSettings),
            kind: type,
            ...(options &&
              this.chartOptions(options, type, grouped.column ?? view.column, {
                ...(result as ChartSettings),
              })),
          },
        }
      : { pivot: { ...pivotSettings(view), ...result } }
  }

  private chartOptions(
    given: NonNullable<ViewInput["chart_options"]>,
    kind: ChartSettings["kind"],
    by: string | undefined,
    { split, second, measure }: ChartSettings
  ): Partial<ChartSettings> {
    const columns = dataColumns(this.columns)
    const patch: Partial<ChartSettings> = {}
    const { second_value: value, second_calculation: calculation } = given
    if (value !== undefined || calculation !== undefined) {
      if (value?.trim() && !hasSeries(kind)) {
        throw new ToolError(`A ${kind} chart has no “second_value”.`)
      }
      if (value?.trim() && split) {
        throw new ToolError(
          "“second_value” doesn’t go together with “then_by”. Empty one of them."
        )
      }
      const isCount = value?.trim().toLowerCase() === "rows"
      const column =
        value === undefined
          ? this.columns.find((c) => c.id === second?.measure)
          : value.trim() && !isCount
            ? this.among(value, columns, "calculated")
            : undefined
      const choices = column ? chartCalculations(kind, column) : []
      const wanted = calculation ?? choices[0]?.[0]
      if (column && !wanted) {
        throw new ToolError(`[${column.name}] can’t be calculated here.`)
      }
      if (column) {
        patch.second = {
          measure: column.id,
          calculation: findCalculation(choices, wanted!, column),
        }
      } else if (calculation !== undefined) {
        throw new ToolError(
          "“second_calculation” needs a column in “second_value”."
        )
      } else patch.second = isCount ? { calculation: "count" } : undefined
    }
    if (given.x !== undefined) {
      if (kind !== "scatter") {
        throw new ToolError("“x” is only for a scatter chart.")
      }
      patch.x = this.among(
        given.x,
        axisColumns(columns, true).filter((c) => c.id !== measure),
        "the horizontal axis: it needs a number or date column"
      ).id
    }
    if (given.order) {
      patch.order = given.order === "usual" ? undefined : given.order
    }
    if (given.hide) {
      const column = this.columns.find((c) => c.id === by)
      if (!column) throw new ToolError("“hide” needs a column in “by”.")
      if (valueType(column) === "date" || column.type === "relation") {
        throw new ToolError(
          `Groups of [${column.name}] can’t be hidden by name. Use “where”.`
        )
      }
      patch.hidden = given.hide.length
        ? this.groupKeys(given.hide, column)
        : undefined
    }
    if (given.target !== undefined) patch.target = given.target ?? undefined
    if (given.running !== undefined) patch.running = given.running || undefined
    if (given.compare !== undefined) {
      if (given.compare && kind !== "number") {
        throw new ToolError("“compare” is only for a number chart.")
      }
      patch.compare = given.compare
        ? {
            column: this.among(
              given.compare.date,
              columns.filter((c) => valueType(c) === "date"),
              "compared by: it needs a date column"
            ).id,
            interval: given.compare.per,
            whole: given.compare.whole || undefined,
          }
        : undefined
    }
    if (given.stacked !== undefined) patch.beside = !given.stacked || undefined
    if (given.color) {
      patch.color = given.color === "per_group" ? "group" : given.color
    }
    if (given.direction) {
      patch.direction = given.direction === "vertical" ? "up" : "across"
    }
    if (given.size) {
      patch.size = given.size === "medium" ? undefined : given.size
    }
    if (given.show_values !== undefined) {
      patch.labels = given.show_values || undefined
    }
    return patch
  }

  private totals(given: NonNullable<ViewInput["totals"]>) {
    const calculations = { ...this.view.calculations }
    for (const [name, wanted] of Object.entries(given)) {
      const column = this.column(name)
      if (wanted === null || !wanted.trim()) delete calculations[column.id]
      else {
        calculations[column.id] = findCalculation(
          calculationsFor(column),
          wanted,
          column
        )
      }
    }
    return calculations
  }

  private form(): Partial<View> {
    const { description, required } = this.given
    if (description === undefined && !required) return {}
    const questions = formColumns(this.view, this.columns)
    return {
      form: {
        ...this.view.form,
        ...(description !== undefined && { description }),
        ...(required && {
          required: required.map(
            (name) => this.among(name, questions, "required").id
          ),
        }),
      },
    }
  }
}
