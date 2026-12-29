import { moveSteps } from "./button-steps"
import { thisMinute } from "./calendar"
import type { ControlPlace } from "./controls"
import { fileName } from "./file-ref"
import {
  FormulaError,
  compile,
  moveFormula,
  type Formula,
  type FormulaType,
} from "./formula"
import {
  byPosition,
  isInTrash,
  nameOf,
  withNames,
  type Page,
} from "./page-tree"
import {
  calculationsFor,
  resultOf,
  showCalculation,
  summarize,
} from "./summary"
import {
  BUTTON_ROW,
  allFilters,
  displayColumn,
  formatValue,
  getValue,
  hasFormulaLook,
  offFormula,
  offKey,
  isComputed,
  mapFormulas,
  mapSteps,
  selectedOptions,
  valueType,
  type Column,
  type Content,
  type DatabaseConfig,
  type Row,
  type Step,
  type Value,
  type Values,
  type View,
} from "./table"

// Relasi, ringkasan, dan rumus membaca kolom dan tabel lain. Di sini semuanya
// dihitung lebih dulu, sehingga tampilan, filter, dan ekspor cukup membaca
// kolom dan baris biasa.

export type TableConfig = Pick<DatabaseConfig, "columns" | "automations"> & {
  id: string
}
/** Isi tersimpan sebuah baris, bila ada. */
export type ReadStored = (table: string, row: string) => Values | undefined
/** Kapan isi itu terakhir disimpan, menurut server. */
export type ReadSaved = (table: string, row: string) => string | undefined

type Resolved = {
  column: Column
  formula?: Formula
  /** Tabel yang isinya dibutuhkan untuk menghitung kolom ini. */
  needs: ReadonlySet<string>
}

/** Waktu dari server, ditulis seperti isi sel tanggal menurut jam perangkat. */
function moment(time: string): Value {
  const date = new Date(time)
  return Number.isNaN(date.getTime()) ? null : thisMinute(date)
}

const NONE: Page[] = []
const EMPTY: Values = {}

const formulaType = (column: Column): FormulaType => {
  const type = valueType(column)
  switch (type) {
    case "number":
    case "date":
    case "checkbox":
      return type
    case "multi":
    case "file":
      return "list"
    default:
      return "text"
  }
}

/** Pilihan dan baris yang terhubung dibaca rumus lewat namanya. */
export function formulaValue(column: Column, value: Value): Value {
  const type = valueType(column)
  if (type === "file" && Array.isArray(value)) return value.map(fileName)
  if (type !== "select" && type !== "multi") return value
  const names = selectedOptions(column, value).map((o) => o.name)
  if (names.length === 0) return null
  return type === "multi" ? names : names[0]
}

export const relatedColumns = (columns: Column[]) =>
  columns.filter((c) => c.type === "relation")

/** Relasi yang disimpan di `table` dan ditunjuk oleh kolom sisi balik ini. */
const isReverseOf = (column: Column, table: string, id: string) =>
  column.relation?.table === table && column.relation.column === id

/** Kolom sisi balik dari relasi `id` di `table`, di tabel mana pun. */
export const reverseColumns = (
  configs: TableConfig[],
  table: string,
  id: string
) =>
  configs.flatMap((config) =>
    config.columns
      .filter((column) => isReverseOf(column, table, id))
      .map((column) => ({ table: config.id, column }))
  )

/** Sebuah baris beserta tabelnya. */
export type RowPlace = { table: string; page: Page }

/** Tempat sebuah tombol ditekan: baris, atau halaman dengan kontrolnya. */
export type ButtonPlace = RowPlace | ControlPlace
/** Kolom yang bisa dibaca dari sana: milik sebuah tabel, atau kontrolnya. */
export type ButtonScope = string | Column[]
export const scopeOf = (place: ButtonPlace): ButtonScope =>
  "table" in place ? place.table : place.controls
/**
 * Tempat sebuah rumus berdiri: baris `table`, atau halaman bila kosong.
 * `button` diisi bila rumusnya milik tombol di tempat lain, atau di halaman.
 */
export type FormulaSpot = { table?: string; button?: ButtonScope }

/** Penghitung isi sel dan rumus dari isi tersimpan tabel-tabelnya. */
export type Reader = {
  row: (table: string, page: Page) => Row
  /** Hasil rumus di sebuah baris. `button` adalah tempat tombolnya ditekan. */
  evaluate: (row: ButtonPlace, formula: Formula, button?: ButtonPlace) => Value
  /** Isi sebuah kontrol untuk rumus; baris yang dipilihnya menjadi namanya. */
  control: (column: Column, value: Value) => Value
  /** `read` memberi isi kolom yang disebut rumus tanpa nama tabel. */
  run: (formula: Formula, read: (id: string) => Value) => Value
}

/** Rumus di luar kolom rumus, atau alasan ia tidak bisa dihitung. */
export type PageFormula = { formula?: Formula; error?: string; needs: string[] }

const OFF_TYPE = "“Disable if” needs to be true or false."

export class Tables {
  private configs: Map<string, TableConfig>
  private allPages: Page[]
  private pages: Map<string, Page>
  private children = new Map<string, Page[]>()
  private resolved = new Map<string, Resolved>()
  private resolving = new Set<string>()
  private columnCache = new Map<string, Column[]>()
  private needsCache = new Map<string, string[]>()
  private expressions = new Map<string, PageFormula>()

  constructor(configs: TableConfig[], allPages: Page[]) {
    this.allPages = allPages
    this.configs = new Map(configs.map((config) => [config.id, config]))
    this.pages = new Map(allPages.map((page) => [page.id, page]))
    for (const page of allPages) {
      if (!page.parent || !this.configs.has(page.parent)) continue
      if (page.trashedAt || page.template) continue
      const rows = this.children.get(page.parent)
      if (rows) rows.push(page)
      else this.children.set(page.parent, [page])
    }
    this.children.forEach((rows) => rows.sort(byPosition))
  }

  title(id: string): string {
    const page = this.pages.get(id)
    return page ? nameOf(page) : "Untitled"
  }

  /** Tabel yang masih bisa dihubungkan. */
  available(): string[] {
    return [...this.configs.keys()].filter((id) => this.has(id))
  }

  private has(id: string) {
    return (
      this.configs.has(id) &&
      this.pages.has(id) &&
      !isInTrash(this.allPages, id)
    )
  }

  rowPages(id: string): Page[] {
    return this.children.get(id) ?? NONE
  }

  /** Kolom tabel dengan jenis hasil dan pilihan relasinya. */
  columns(id: string): Column[] {
    let columns = this.columnCache.get(id)
    if (!columns) {
      const original = this.configs.get(id)?.columns ?? []
      columns = original.map((column) => this.resolve(id, column).column)
      // Daftar yang sama untuk tabel biasa, supaya tidak digambar ulang.
      if (columns.every((column, i) => column === original[i])) {
        columns = original
      }
      this.columnCache.set(id, columns)
    }
    return columns
  }

  /** Semua tabel yang isinya harus dimuat untuk menampilkan tabel ini. */
  needs(id: string): string[] {
    const known = this.needsCache.get(id)
    if (known) return known
    const needs = new Set([id])
    for (const column of this.configs.get(id)?.columns ?? []) {
      this.resolve(id, column).needs.forEach((other) => needs.add(other))
      this.off(id, column)?.needs.forEach((other) => needs.add(other))
    }
    const list = [...needs]
    this.needsCache.set(id, list)
    return list
  }

  /**
   * Syarat yang mematikan sebuah kotak centang, bila ada. Terpisah dari
   * kolomnya, jadi boleh membaca kotak itu sendiri dan tidak merusak isinya.
   */
  off(table: string, column: Column): PageFormula | undefined {
    const source = offFormula(column)
    if (!source) return undefined
    const { formula, error, needs } = this.expression(table, source)
    return !formula || formula.type === "checkbox"
      ? { formula, error, needs }
      : { error: OFF_TYPE, needs }
  }

  resolve(table: string, column: Column): Resolved {
    const key = `${table}/${column.id}`
    const known = this.resolved.get(key)
    if (known) return known
    if (this.resolving.has(key)) {
      throw new FormulaError(
        `The “${column.name}” column ends up reading itself.`
      )
    }
    this.resolving.add(key)
    let resolved: Resolved
    try {
      resolved = this.compute(table, column)
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error
      resolved = {
        column: {
          ...column,
          // Relasi tanpa tujuan tetap relasi, hanya tidak punya pilihan.
          ...(column.type === "relation"
            ? { options: [] }
            : { result: "text" as const }),
          error: error.message,
        },
        needs: new Set(),
      }
    } finally {
      this.resolving.delete(key)
    }
    this.resolved.set(key, resolved)
    return resolved
  }

  /** Kolom lain yang dipakai sebuah hitungan; melempar bila tidak bisa. */
  private use(table: string, id: string, needs: Set<string>): Column {
    const column = this.configs.get(table)?.columns.find((c) => c.id === id)
    if (!column) throw new FormulaError("A column it uses has been deleted.")
    const used = this.resolve(table, column)
    if (used.column.error) {
      // Pesan aslinya saja: merangkainya di tiap tingkat hanya membingungkan.
      throw new FormulaError(used.column.error)
    }
    used.needs.forEach((other) => needs.add(other))
    return used.column
  }

  private compute(table: string, column: Column): Resolved {
    const needs = new Set([table])
    if (column.type === "relation") {
      const { table: target, column: reverse } = column.relation ?? {}
      if (!target || !this.has(target)) {
        throw new FormulaError(
          "The related table has been deleted or is in the Trash."
        )
      }
      if (reverse) {
        const source = this.configs
          .get(target)!
          .columns.find((c) => c.id === reverse)
        if (source?.relation?.table !== table) {
          throw new FormulaError(
            "The relation column on the other side has been deleted."
          )
        }
        needs.delete(table)
        needs.add(target)
      }
      const options = this.rowPages(target).map((page) => ({
        id: page.id,
        name: nameOf(page),
        color: "gray" as const,
      }))
      return { column: { ...column, options }, needs }
    }
    if (column.type === "rollup") {
      const { rollup } = column
      if (!rollup) throw new FormulaError("This rollup isn’t set up yet.")
      const relation = this.use(table, rollup.relation, needs)
      if (!relation.relation) {
        throw new FormulaError("A rollup needs a relation column.")
      }
      const source = this.use(relation.relation.table, rollup.column, needs)
      const known = [showCalculation, ...calculationsFor(source)]
      if (!known.some(([id]) => id === rollup.calculation)) {
        throw new FormulaError(
          `The calculation no longer fits the “${source.name}” column.`
        )
      }
      const result = resultOf(rollup.calculation, source)
      return {
        column: {
          ...column,
          ...result,
          format: column.format ?? result.format,
          dates: column.dates ?? result.dates,
        },
        needs,
      }
    }
    if (column.type === "button" && hasFormulaLook(column)) {
      const { label, disabled } = column.look!
      for (const source of [label, disabled]) {
        if (!source) continue
        const formula = this.compile(source, needs, (id) =>
          this.use(table, id, needs)
        )
        if (source === disabled && formula.type !== "checkbox") {
          throw new FormulaError(OFF_TYPE)
        }
      }
    }
    if (column.type === "formula") {
      const formula = this.compile(column.formula ?? "", needs, (id) =>
        this.use(table, id, needs)
      )
      const format = column.format ?? formula.format
      return {
        column: { ...column, result: formula.type, format },
        formula,
        needs,
      }
    }
    return { column, needs }
  }

  /** `own` mencari kolom yang disebut tanpa nama tabel. */
  private compile(
    source: string,
    needs: Set<string>,
    own: (id: string) => Column
  ): Formula {
    return compile(source, (reference) => {
      const [id, other] = reference.split("/").reverse()
      if (other && !this.has(other)) {
        throw new FormulaError(
          "A table it reads has been deleted or is in the Trash."
        )
      }
      if (other) needs.add(other)
      const used = other ? this.use(other, id, needs) : own(id)
      if (used.type === "button") {
        throw new FormulaError(`The “${used.name}” button has no actions.`)
      }
      return {
        type: formulaType(used),
        year: used.format?.style === "year",
      }
    })
  }

  /** Rumus yang sama, dengan ID terbaru untuk kolom yang jenisnya diganti. */
  current(source: string): string {
    return source.replace(
      /\{([^{}/]+)\/([^{}]+)\}/g,
      (match, table: string, id: string) => {
        const columns = this.configs.get(table)?.columns ?? []
        if (columns.some((c) => c.id === id)) return match
        const next = columns.find((c) => c.was?.includes(id))
        return next ? `{${table}/${next.id}}` : match
      }
    )
  }

  /** Rumus di tengah tulisan, yang membaca `controls` dan tabel mana pun. */
  pageFormula(source: string, controls: Column[]): PageFormula {
    return this.attempt(this.current(source), (id) => findControl(controls, id))
  }

  /**
   * Rumus di sebuah baris `table`: syarat filter, atau isian. `button` adalah
   * tabel tombolnya, atau kontrol di halamannya, bila rumusnya berdiri di baris
   * yang diubah tombol.
   */
  expression(table: string, source: string, button?: ButtonScope): PageFormula {
    const scope = Array.isArray(button) ? JSON.stringify(button) : button
    const key = `${table}|${scope ?? ""}|${source}`
    let known = this.expressions.get(key)
    if (!known) {
      known = this.attempt(source, (id, needs) => {
        if (button === undefined || !id.startsWith(BUTTON_ROW)) {
          return this.use(table, id, needs)
        }
        const outside = id.slice(BUTTON_ROW.length)
        return Array.isArray(button)
          ? findControl(button, outside)
          : this.use(button, outside, needs)
      })
      this.expressions.set(key, known)
    }
    return known
  }

  /** Rumus di mana pun ia berdiri. */
  placed({ table, button }: FormulaSpot, source: string): PageFormula {
    return table === undefined
      ? this.pageFormula(source, Array.isArray(button) ? button : [])
      : this.expression(table, source, button)
  }

  /**
   * Langkah tombol di halaman, dengan ID terbaru untuk kolom yang jenisnya
   * diganti. Syarat pada kolomnya sengaja tidak ikut, seperti di tombol baris.
   */
  currentSteps(steps: Step[]): Step[] {
    const latest = (table: string, id: string) => {
      const columns = this.configs.get(table)?.columns ?? []
      if (columns.some((c) => c.id === id)) return id
      return columns.find((c) => c.was?.includes(id))?.id ?? id
    }
    return mapSteps(steps, (formula, target) =>
      this.current(formula).replace(/\{([^{}/:]+)\}/g, (match, id: string) =>
        target === undefined ? match : `{${latest(target, id)}}`
      )
    ).map((step) =>
      step.kind === "add" || step.kind === "change"
        ? {
            ...step,
            values: step.values.map((v) => ({
              ...v,
              column: latest(step.table, v.column),
            })),
          }
        : step
    )
  }

  /** Tabel yang dibaca rumus di isi awal dan aturan `table`. */
  inputNeeds(table: string): string[] {
    const config = this.configs.get(table)
    const inputs = [
      ...(config?.columns.flatMap((c) => c.initial ?? []) ?? []),
      ...(config?.automations?.rules?.flatMap((rule) => rule.then) ?? []),
    ]
    return this.contentNeeds({ table }, inputs)
  }

  contentNeeds(spot: FormulaSpot, values: Content[]): string[] {
    const needs = values.flatMap(({ kind, value }) =>
      kind === "formula" ? this.placed(spot, String(value)).needs : []
    )
    return [...new Set(needs)]
  }

  /** Tabel yang dibaca rumus di filter dan warna sebuah tampilan. */
  viewNeeds(table: string, { filters, colors = [] }: View): string[] {
    const conditions = [...allFilters(filters), ...colors.map((c) => c.when)]
    const needs = conditions.flatMap(({ formula }) =>
      formula === undefined ? [] : this.expression(table, formula).needs
    )
    return [...new Set(needs)]
  }

  private attempt(
    source: string,
    own: (id: string, needs: Set<string>) => Column
  ): PageFormula {
    const needs = new Set<string>()
    try {
      const formula = this.compile(source, needs, (id) => own(id, needs))
      return { formula, needs: [...needs] }
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error
      return { error: error.message, needs: [] }
    }
  }

  /**
   * Penghitung isi sel dari isi tersimpan tabel-tabel di `needs`.
   * Tiap sel dihitung sekali, walau dipakai banyak kolom.
   */
  evaluator(...args: Parameters<Tables["reader"]>): Reader["row"] {
    return this.reader(...args).row
  }

  reader(read: ReadStored, today: string, savedAt?: ReadSaved): Reader {
    const cells = new Map<string, Value>()
    const lists = new Map<string, Value[]>()
    const memo = new Map()
    const reversed = new Map<string, Map<string, string[]>>()
    const targets = new Map<string, Map<string, Page>>()

    const valuesOf = (table: string, row: string) => read(table, row) ?? EMPTY
    const linkedIds = (values: Values, column: string) => {
      const ids = values[column]
      return Array.isArray(ids) ? ids : []
    }
    /** Baris yang menunjuk tiap baris lewat kolom relasi `column`. */
    const reverseIndex = (table: string, column: string) => {
      const key = `${table}/${column}`
      let index = reversed.get(key)
      if (!index) {
        index = new Map()
        for (const { id } of this.rowPages(table)) {
          for (const target of new Set(
            linkedIds(valuesOf(table, id), column)
          )) {
            const sources = index.get(target)
            if (sources) sources.push(id)
            else index.set(target, [id])
          }
        }
        reversed.set(key, index)
      }
      return index
    }
    const rowsOf = (table: string) => {
      let rows = targets.get(table)
      if (!rows) {
        rows = new Map(this.rowPages(table).map((page) => [page.id, page]))
        targets.set(table, rows)
      }
      return rows
    }
    const linked = (page: Page, table: string, column: Column): Page[] => {
      const { table: target, column: reverse } = column.relation!
      const ids = reverse
        ? (reverseIndex(target, reverse).get(page.id) ?? [])
        : linkedIds(valuesOf(table, page.id), column.id)
      const rows = rowsOf(target)
      return ids.flatMap((id) => rows.get(id) ?? [])
    }

    const cell = (table: string, page: Page, column: Column): Value => {
      if (column.type !== "relation" && !isComputed(column)) {
        return getValue({ page, values: valuesOf(table, page.id) }, column)
      }
      const key = `${table}/${page.id}/${column.id}`
      const known = cells.get(key)
      if (known !== undefined) return known
      const value = calculate(table, page, column)
      cells.set(key, value)
      return value
    }
    const find = (table: string, id: string) => {
      const column = this.configs.get(table)!.columns.find((c) => c.id === id)!
      return this.resolve(table, column).column
    }
    /** Isi sebuah kolom di semua barisnya, untuk rumus di tabel lain. */
    const list = (reference: string) => {
      let values = lists.get(reference)
      if (!values) {
        const [table, id] = reference.split("/")
        const used = find(table, id)
        values = this.rowPages(table).map((page) =>
          formulaValue(used, cell(table, page, used))
        )
        lists.set(reference, values)
      }
      return values
    }
    const calculate = (table: string, page: Page, column: Column): Value => {
      if (column.error) return null
      if (column.type === "created") return moment(page.created)
      if (column.type === "updated") {
        // Nama ada di halamannya, isi kolom lainnya disimpan terpisah.
        const saved = savedAt?.(table, page.id) ?? ""
        return moment(saved > page.updated ? saved : page.updated)
      }
      if (column.type === "serial") {
        return getValue({ page, values: valuesOf(table, page.id) }, column)
      }
      if (column.type === "relation") {
        const ids = linked(page, table, column).map(({ id }) => id)
        return ids.length > 0 ? ids : null
      }
      if (column.type === "rollup") {
        const { relation, column: id, calculation } = column.rollup!
        const link = find(table, relation)
        const target = link.relation!.table
        const source = find(target, id)
        return summarize(
          calculation,
          source,
          linked(page, table, link).map((row) => cell(target, row, source))
        )
      }
      return evaluate({ table, page }, this.resolve(table, column).formula!)
    }
    const control: Reader["control"] = ({ relation }, value) => {
      if (!relation || !Array.isArray(value)) return value
      const rows = rowsOf(relation.table)
      const names = value.flatMap((id) => {
        const page = rows.get(id)
        return page ? [nameOf(page)] : []
      })
      return names.length > 0 ? names : null
    }
    const run: Reader["run"] = (formula, read) =>
      formula.run({ today, list, memo, read })
    const evaluate: Reader["evaluate"] = (row, formula, button) =>
      run(formula, (id) => {
        const outside = button && id.startsWith(BUTTON_ROW)
        const place = outside ? button : row
        const name = outside ? id.slice(BUTTON_ROW.length) : id
        if (!("table" in place)) {
          const column = place.controls.find((c) => c.id === name)
          return column ? control(column, place.values[name] ?? null) : null
        }
        const { table, page } = place
        const used = find(table, name)
        return formulaValue(used, cell(table, page, used))
      })
    /** Tulisan tombolnya di baris ini, dan apakah ia sedang mati. */
    const buttonState = (place: RowPlace, { look }: Column): Value => {
      const result = (source?: string) => {
        const { formula } = source
          ? this.expression(place.table, source)
          : { formula: undefined }
        if (!formula) return undefined
        return { formula, value: evaluate(place, formula) }
      }
      const label = result(look!.label)
      return [
        label ? resultText(label.formula, label.value) : "",
        result(look!.disabled)?.value === true ? "disabled" : "",
      ]
    }

    const row: Reader["row"] = (table, page) => {
      const values = valuesOf(table, page.id)
      const derived = this.columns(table).filter(
        (column) =>
          column.type === "relation" ||
          isComputed(column) ||
          (hasFormulaLook(column) && !column.error)
      )
      const off = this.columns(table).flatMap((column) => {
        const formula = this.off(table, column)?.formula
        return formula ? [[offKey(column.id), formula] as const] : []
      })
      // Tabel biasa memakai objek aslinya, jadi barisnya tidak digambar ulang.
      if (derived.length + off.length === 0) return { page, values }
      return {
        page,
        values: {
          ...values,
          ...Object.fromEntries(
            derived.map((column) => [
              column.id,
              column.type === "button"
                ? buttonState({ table, page }, column)
                : cell(table, page, column),
            ])
          ),
          ...Object.fromEntries(
            off.map(([key, formula]) => [
              key,
              evaluate({ table, page }, formula) === true,
            ])
          ),
        },
      }
    }
    return { row, run, evaluate, control }
  }
}

/** Tabel yang barisnya dinamai kolom selain judulnya. */
export const namedByColumn = <T extends TableConfig>(configs: T[]): T[] =>
  configs.filter(({ columns }) => {
    const display = displayColumn(columns)
    return display !== undefined && display.type !== "title"
  })

/** Nama yang memakai nama baris lain dihitung sampai sedalam ini. */
const NAME_DEPTH = 3
const MAX_NAME = 200

/**
 * Nama baris dari kolom yang dipilih, menurut ID-nya. Yang kosong atau tidak
 * bisa dihitung tidak ada di sini, jadi tetap memakai judulnya.
 */
export function rowNames(
  configs: TableConfig[],
  pages: Page[],
  ...read: Parameters<Tables["reader"]>
): Map<string, string> {
  const named = namedByColumn(configs)
  let names = new Map<string, string>()
  if (named.length === 0) return names
  // Relasi ke tabel ini membuat namanya bisa dipakai di nama baris lain. Yang
  // saling menamai berhenti di kedalaman ini.
  const ids = new Set(named.map(({ id }) => id))
  const chained = configs.some(({ columns }) =>
    columns.some(({ relation }) => relation && ids.has(relation.table))
  )
  for (let depth = chained ? NAME_DEPTH : 1; depth > 0; depth--) {
    const tables = new Tables(configs, withNames(pages, names))
    const { row } = tables.reader(...read)
    const next = new Map<string, string>()
    const columns = new Map(
      named.map(({ id }) => [id, displayColumn(tables.columns(id))!])
    )
    for (const page of pages) {
      const column = page.parent && columns.get(page.parent)
      if (!column || column.error || page.template) continue
      const value = getValue(row(page.parent!, page), column)
      const name =
        value === null
          ? ""
          : formatValue(column, value).replace(/\s+/g, " ").trim()
      if (name) next.set(page.id, name.slice(0, MAX_NAME))
    }
    names = next
  }
  return names
}

/** Hasil rumus sebagai tulisan. */
export const resultText = ({ type, format }: Formula, value: Value) =>
  formatValue(
    { id: "", name: "", type: "formula", result: type, format },
    value
  )

function findControl(controls: Column[], id: string): Column {
  const control = controls.find((c) => c.id === id)
  if (control) return control
  throw new FormulaError("A control it uses has been deleted.")
}

/**
 * Coba kolom baru atau kolom yang diubah tanpa menyimpannya. Kesalahannya ada
 * di `column.error`.
 */
export function tryColumn(
  configs: TableConfig[],
  pages: Page[],
  table: string,
  draft: Column
) {
  const tables = new Tables(
    configs.map((config) =>
      config.id !== table
        ? config
        : {
            ...config,
            columns: config.columns.some((c) => c.id === draft.id)
              ? config.columns.map((c) => (c.id === draft.id ? draft : c))
              : [...config.columns, draft],
          }
    ),
    pages
  )
  const column = tables.columns(table).find((c) => c.id === draft.id)!
  return { tables, column }
}

/** Rumus dan tombol di salinan tabel membaca dan mengubah salinannya. */
export function copyFormulas(
  config: DatabaseConfig,
  copies: ReadonlyMap<string, string>
): DatabaseConfig {
  const copyOf = (table: string) => copies.get(table) ?? table
  const moved = mapFormulas(config, (formula) => moveFormula(formula, copyOf))
  const rules = moved.automations?.rules
  return {
    ...moved,
    ...(rules && {
      automations: {
        ...moved.automations,
        rules: rules.map((rule) =>
          rule.steps ? { ...rule, steps: moveSteps(rule.steps, copyOf) } : rule
        ),
      },
    }),
    columns: moved.columns.map((column) =>
      column.steps
        ? { ...column, steps: moveSteps(column.steps, copyOf) }
        : column
    ),
  }
}

/**
 * Kolom relasi untuk salinan tabel. `copies` berisi ID salinan tiap halaman.
 * Relasi antar tabel yang sama-sama disalin mengarah ke salinannya. Sisi balik
 * dari tabel yang tidak ikut menjadi relasi biasa, karena tabel itu tidak
 * mengenal salinannya.
 */
export function copyRelations(
  columns: Column[],
  copies: ReadonlyMap<string, string>
) {
  const relations = relatedColumns(columns).filter((c) => c.relation)
  const detached = relations.filter(
    ({ relation }) => relation!.column && !copies.has(relation!.table)
  )
  return {
    columns: columns.map((column) => {
      if (!column.relation) return column
      const table = copies.get(column.relation.table)
      if (table) return { ...column, relation: { ...column.relation, table } }
      return { ...column, relation: { table: column.relation.table } }
    }),
    /** `calculated` adalah isi baris yang sudah dihitung Tables. */
    values(stored: Values, calculated: Values): Values {
      const values = { ...stored }
      for (const { id, relation } of relations) {
        const ids = values[id]
        if (!copies.has(relation!.table) || !Array.isArray(ids)) continue
        values[id] = ids.map((row) => copies.get(row) ?? row)
      }
      for (const { id } of detached) {
        if (calculated[id]) values[id] = calculated[id]
      }
      return values
    },
  }
}
