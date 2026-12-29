import { acceptsResult, fillableColumns } from "../src/lib/automation"
import { isStepReady, type PageButton } from "../src/lib/button-steps"
import { canFill, fillableControl, type Control } from "../src/lib/controls"
import {
  LINK_TYPES,
  linkTarget,
  mapSteps,
  type Assignment,
  type ButtonLook,
  type Column,
  type Content,
  type FilterItem,
  type Picked,
  type Step,
} from "../src/lib/table"
import { toFilters } from "./conditions"
import type { LookInput, StepInput } from "./shapes"
import { findRowTemplate, findTemplate } from "./templates"
import { readIcon, readValue, whyFixed, type Input } from "./values"
import { ToolError, bare, type Spot, type Workspace } from "./workspace"

// Langkah tombol dari agen: di kolom tabel, di halaman, dan yang berjalan
// menurut jadwal.

const MAX_STEPS = 10

/** Pesan yang salah diawali kolom atau bagian yang sedang dibuat. */
export async function within<T>(
  what: string,
  run: () => T | Promise<T>
): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (!(error instanceof ToolError)) throw error
    throw new ToolError(`${what}: ${error.message}`)
  }
}

/**
 * Tempat langkahnya berjalan. Hanya tombol di kolom yang punya baris sendiri;
 * jadwal menyebut tabelnya sebagai "this table", tetapi tidak berdiri di mana
 * pun.
 */
export type Home =
  | { at: "row"; table: string }
  /** Aturan: ada barisnya, tetapi tidak ada orang di depan layarnya. */
  | { at: "rule"; table: string }
  | { at: "schedule"; table: string }
  | {
      at: "page"
      controls: Control[]
      columns: Column[]
      buttons: { id: string; button: PageButton }[]
    }

/** Yang tidak bisa dipakai di mana saja. */
const ONLY_AT: Partial<Record<StepInput["do"], [Home["at"][], string]>> = {
  fill: [
    ["row", "rule"],
    "there is no row of its own here; use change with where",
  ],
  show: [["row", "page"], "nobody is looking when it runs"],
  export: [["row", "page"], "nobody is looking when it runs"],
  open_link: [["row", "page"], "nobody is looking when it runs"],
  copy: [["row", "page"], "nobody is looking when it runs"],
  create_page: [["page", "schedule"], "only buttons on a page can do this"],
  set_control: [["page"], "only buttons on a page can do this"],
  reset_controls: [["page"], "only buttons on a page can do this"],
}

/** Baris tempat langkahnya berjalan, bila ada. */
const rowTable = (home: Home) =>
  home.at === "row" || home.at === "rule" ? home.table : undefined
/** Berjalan dengan akses penuh, juga bila agen pembuatnya dibatasi. */
const runsAlone = ({ at }: Home) => at === "rule" || at === "schedule"

export class StepBuilder {
  private readonly now: () => Workspace
  private readonly home: Home
  /** Tempat rumus yang tidak berdiri di baris tabel lain. */
  private readonly own: Spot

  constructor(now: () => Workspace, home: Home) {
    this.now = now
    this.home = home
    this.own =
      rowTable(home) !== undefined
        ? { table: rowTable(home) }
        : { button: home.at === "page" ? home.columns : [] }
  }

  private get space() {
    return this.now()
  }
  private columnsOf = (table: string) => this.space.tables.columns(table)

  tableNamed = (name: string) => {
    if (name.trim().toLowerCase() !== "this table") {
      return this.space.table(name).id
    }
    if (this.home.at === "page") {
      throw new ToolError("A page has no “this table”. Name the table.")
    }
    return this.home.table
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

  content(column: Column, input: Input, spot = this.own): Content {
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

  assignments(
    table: string,
    values: Record<string, Input> | undefined,
    spot = this.own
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
      ? this.formula(bare(input), this.own)
      : { kind: "set", value: input }

  // ── Tampilan tombol ────────────────────────────────────────────────────────

  look(given: LookInput, before: ButtonLook = {}): ButtonLook {
    const { icon, label, disable_if: disabled, message, size, ...rest } = given
    const merged = {
      ...before,
      ...rest,
      ...(icon !== undefined && { icon: icon && readIcon(icon) }),
      ...(size && { size: size === "medium" ? null : size }),
      ...(label !== undefined && {
        label: label && this.space.compile(label, this.own).stored,
      }),
      ...(disabled !== undefined && {
        disabled:
          disabled &&
          this.space.test(disabled, this.own, "“disable_if”").stored,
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

  // ── Langkah ────────────────────────────────────────────────────────────────

  /** `self` adalah ID tombolnya, yang tidak bisa menekan dirinya sendiri. */
  async steps(given: StepInput[], self = ""): Promise<Step[]> {
    if (given.length === 0) throw new ToolError("It needs at least one step.")
    if (given.length > MAX_STEPS) {
      throw new ToolError(`There can be at most ${MAX_STEPS} steps.`)
    }
    const steps: Step[] = []
    for (const [index, input] of given.entries()) {
      const step = await within(`step ${index + 1} (${input.do})`, () => {
        const [places, reason] = ONLY_AT[input.do] ?? []
        if (places && !places.includes(this.home.at)) {
          throw new ToolError(`This can’t be used here: ${reason}.`)
        }
        const made = this.step(input, self)
        if (!isStepReady(made, rowTable(this.home) === undefined)) {
          throw new ToolError("Something is missing in this step.")
        }
        this.refuseHidden(...this.copiedBy(made, rowTable(this.home) ?? ""))
        if (runsAlone(this.home)) this.refuseOutside(made)
        return made
      })
      steps.push(step)
    }
    return steps
  }

  /** Rumus di baris `table` yang bisa membaca tempat tombolnya. */
  private rowOf = (table: string): Spot => ({
    table,
    button: rowTable(this.home) ?? this.own.button,
  })

  private filters(
    table: string,
    where: string
  ): { filters: FilterItem[]; match: "all" | "any" } {
    const { stored } = this.space.test(where, this.rowOf(table), "“where”")
    return toFilters(stored, this.columnsOf(table))
  }

  /** Salinannya tidak boleh membawa halaman yang tidak boleh dilihat agennya. */
  private refuseHidden(...pages: string[]) {
    const hiding = pages.find(this.space.hidesInside)
    if (hiding === undefined) return
    throw new ToolError(
      `“${this.space.title(hiding)}” contains pages this app has no access to, so it can’t be copied.`
    )
  }
  private rowsOf = (table: string) =>
    this.space.pages.flatMap((p) => (p.parent === table ? [p.id] : []))
  /** Yang disalin sebuah langkah. */
  private copiedBy(step: Step, own: string): string[] {
    switch (step.kind) {
      case "add":
      case "page":
        return step.template ? [step.template] : []
      case "copyPage":
        return [step.page]
      case "duplicate":
        return this.rowsOf(step.table ?? own)
      default:
        return []
    }
  }

  /** Baris di sebuah tabel, atau baris tombolnya sendiri. */
  private picked({ table: name, where }: StepInput): Picked {
    if (name === undefined) {
      if (where !== undefined) throw new ToolError("“where” also needs table.")
      if (rowTable(this.home) === undefined) {
        throw new ToolError("It needs table and where: there is no row here.")
      }
      return {}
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
    const need = (
      key: "table" | "where" | "values" | "button" | "text" | "page" | "control"
    ) => {
      if (input[key] === undefined) throw new ToolError(`It needs “${key}”.`)
      return input[key] as never
    }
    const { home, space } = this
    const open = input.open && !runsAlone(home) ? { open: true } : {}
    switch (input.do) {
      case "fill":
        return {
          kind: "fill",
          values: this.assignments(
            this.tableNamed("this table"),
            need("values")
          ),
        }
      case "add": {
        const table = this.tableNamed(need("table"))
        return {
          kind: "add",
          table,
          values: this.assignments(table, input.values),
          ...(input.link && { link: this.link(input.link, table) }),
          ...(input.template && {
            template: findRowTemplate(space, table, input.template).id,
          }),
          ...open,
        }
      }
      case "change": {
        const table = this.tableNamed(need("table"))
        return {
          kind: "change",
          table,
          ...this.filters(table, need("where")),
          values: this.assignments(table, need("values"), this.rowOf(table)),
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
      case "press":
        return this.press(input, need("button"), self)
      case "open_link":
        return this.openLink(input)
      case "copy":
        return { kind: "copy", content: this.text(need("text")) }
      case "create_page": {
        const parent = input.parent?.trim() ? space.page(input.parent) : null
        if (parent && space.isTable(parent.id)) {
          throw new ToolError("“parent” is a table. Use add for a new row.")
        }
        return {
          kind: "page",
          parent: parent?.id ?? "",
          ...(input.template && {
            template: findTemplate(space, input.template).id,
          }),
          ...open,
        }
      }
      case "copy_page":
        return { kind: "copyPage", page: space.page(need("page")).id, ...open }
      case "set_control": {
        const control = this.control(need("control"))
        if (!canFill(control)) {
          throw new ToolError(`A button can’t set “${control.name}”.`)
        }
        if (input.value === undefined) throw new ToolError("It needs “value”.")
        return {
          kind: "control",
          control: control.id,
          content: this.content(fillableControl(control), input.value),
        }
      }
      case "reset_controls":
        return {
          kind: "reset",
          ...(input.control && { control: this.control(input.control).id }),
        }
    }
  }

  private control(wanted: string): Control {
    const controls = this.home.at === "page" ? this.home.controls : []
    const name = wanted.trim().toLowerCase()
    const found = controls.find(
      (c) => c.id === wanted.trim() || c.name.trim().toLowerCase() === name
    )
    if (found) return found
    throw new ToolError(
      `This page has no “${wanted}” control. Controls: ${controls.map((c) => c.name).join(", ") || "none"}`
    )
  }

  private openLink(input: StepInput): Step {
    if (input.column) {
      if (this.home.at !== "row") {
        throw new ToolError("There is no row here to read a column of.")
      }
      const column = this.space.column(this.home.table, input.column)
      if (column.type !== "text" && !LINK_TYPES.includes(column.type)) {
        throw new ToolError(`[${column.name}] doesn’t hold links.`)
      }
      return { kind: "open", column: column.id }
    }
    const { url = "" } = input
    if (/^\s*=/.test(url)) {
      return { kind: "open", formula: this.space.compile(url, this.own).stored }
    }
    if (!linkTarget(url.trim())) {
      throw new ToolError("It needs a column with a link, or a url.")
    }
    return { kind: "open", url: url.trim() }
  }

  private press(input: StepInput, wanted: string, self: string): Step {
    const { home, space } = this
    if (home.at === "page" && input.table === undefined) {
      const name = wanted.trim().toLowerCase()
      const found = home.buttons.find(
        ({ id, button }) =>
          id !== self &&
          (id === wanted.trim() || button.label.trim().toLowerCase() === name)
      )
      if (found) return { kind: "push", button: found.id }
      throw new ToolError(`There’s no other “${wanted}” button on this page.`)
    }
    const picked = this.picked(input)
    const table = picked.table ?? this.tableNamed("this table")
    const button = space.column(table, wanted)
    if (button.type !== "button" || button.id === self) {
      throw new ToolError(`[${button.name}] isn’t another button.`)
    }
    if (runsAlone(home)) this.refuseUnseen(table, button)
    return { kind: "push", button: button.id, ...picked }
  }

  /** Halaman barunya harus di tempat yang boleh diisi agennya. */
  private refuseOutside(step: Step) {
    const { space } = this
    const isOutside =
      step.kind === "page"
        ? !step.parent && space.pages.some(({ id }) => space.isEdge(id))
        : step.kind === "copyPage" && space.isEdge(step.page)
    if (isOutside) {
      throw new ToolError(
        "This app can only add pages inside the pages the user has given it access to."
      )
    }
  }

  /** Tombolnya hanya boleh menyentuh tabel yang bisa dilihat agennya. */
  private refuseUnseen(
    table: string,
    button: Column,
    seen = new Set<string>()
  ) {
    const key = `${table}/${button.id}`
    if (seen.has(key)) return
    seen.add(key)
    const refuse = () => {
      throw new ToolError(
        `[${button.name}] uses something that is deleted or that this app has no access to, so it can’t run on its own.`
      )
    }
    const { tables } = this.space
    const { steps = [] } = button
    mapSteps(steps, (source, target) => {
      const spot =
        target === undefined ? { table } : { table: target, button: table }
      if (tables.placed(spot, source).error) refuse()
      return source
    })
    for (const step of steps) {
      this.refuseHidden(...this.copiedBy(step, table))
      this.refuseOutside(step)
      if ("page" in step && !this.space.title(step.page)) refuse()
      if ("template" in step && step.template) {
        if (!this.space.title(step.template)) refuse()
      }
      if (!("table" in step) && step.kind !== "push") continue
      const target = ("table" in step && step.table) || table
      if (!tables.available().includes(target)) refuse()
      if (step.kind !== "push") continue
      const next = this.columnsOf(target).find((c) => c.id === step.button)
      if (!next) return refuse()
      this.refuseUnseen(target, next, seen)
    }
  }

  private link(name: string, table: string): string {
    const own = rowTable(this.home)
    if (own === undefined) {
      throw new ToolError("“link” needs a row, and there is none here.")
    }
    const column = this.space.column(own, name)
    if (column.relation?.table === table) return column.id
    const fitting = this.columnsOf(own).filter(
      (c) => c.relation?.table === table
    )
    throw new ToolError(
      `[${column.name}] isn’t a relation from this table to “${this.space.title(table)}”. ${
        fitting.length > 0
          ? `Relations: ${fitting.map((c) => `[${c.name}]`).join(", ")}`
          : "Add one first; reverse also makes one on the other side."
      }`
    )
  }
}
