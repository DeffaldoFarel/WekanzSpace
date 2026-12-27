import { isDay, readRange } from "../src/lib/calendar"
import { findRange, rangeName } from "../src/lib/date-ranges"
import {
  LINK_TYPES,
  formulaFilter,
  isActive,
  isFilterGroup,
  isRangeOperator,
  newId,
  operatorsFor,
  rangeEnds,
  valueType,
  type Column,
  type Filter,
  type FilterGroup,
  type FilterItem,
  type Operator,
  type Value,
} from "../src/lib/table"
import { ToolError } from "./workspace"

// Syarat dari agen berupa rumus. Yang sederhana disimpan sebagai filter biasa,
// supaya bisa diubah lewat pilihan di aplikasinya dan ikut mengisi baris baru.
// Artinya harus sama persis; selebihnya tetap rumus.

type Token = {
  kind: "column" | "text" | "number" | "word" | "symbol"
  text: string
  at: number
  end: number
}

const TOKEN =
  /\{([^}]*)\}|"((?:[^"\\]|\\.)*)"|“([^”]*)”|(\d+(?:\.\d+)?)|([\p{L}_][\p{L}\p{N}_]*)|(<=|>=|!=|<>|==|\S)/gu
const KINDS = ["column", "text", "text", "number", "word", "symbol"] as const

function tokens(source: string): Token[] {
  return [...source.matchAll(TOKEN)].map((match) => {
    const index = match.slice(1).findIndex((part) => part !== undefined)
    const text = match[index + 1]
    const kind = KINDS[index]
    return {
      kind,
      text:
        index === 1
          ? text.replace(/\\(.)/gs, "$1")
          : kind === "word"
            ? text.toLowerCase()
            : text,
      at: match.index,
      end: match.index + match[0].length,
    }
  })
}

const isSymbol = (token: Token | undefined, ...symbols: string[]) =>
  token?.kind === "symbol" && symbols.includes(token.text)
const isWord = (token: Token | undefined, ...words: string[]) =>
  token?.kind === "word" && words.includes(token.text)

/** Pisahkan di kata sambung yang tidak berada di dalam kurung. */
function split(list: Token[], ...words: string[]): Token[][] {
  const parts: Token[][] = [[]]
  let depth = 0
  for (const token of list) {
    if (isSymbol(token, "(")) depth++
    if (isSymbol(token, ")")) depth--
    if (depth === 0 && isWord(token, ...words)) parts.push([])
    else parts.at(-1)!.push(token)
  }
  return parts
}

/** Seluruhnya di dalam sepasang kurung. */
function unwrap(list: Token[]): Token[] | undefined {
  if (!isSymbol(list[0], "(")) return undefined
  let depth = 0
  const close = list.findIndex((token) => {
    if (isSymbol(token, "(")) depth++
    if (isSymbol(token, ")")) depth--
    return depth === 0
  })
  return close === list.length - 1 ? list.slice(1, -1) : undefined
}

const COMPARE: Record<string, Operator> = {
  "=": "is",
  "==": "is",
  "!=": "isNot",
  "<>": "isNot",
  ">": "gt",
  ">=": "gte",
  "<": "lt",
  "<=": "lte",
}

/** Isi sebelah kanan: tulisan, angka, benar atau salah, atau kosong. */
function literal(list: Token[]): Value | undefined {
  const [first, second] = list
  if (list.length === 2 && isSymbol(first, "-") && second.kind === "number") {
    return -Number(second.text)
  }
  if (list.length !== 1) return undefined
  if (first.kind === "text") return first.text === "" ? null : first.text
  if (first.kind === "number") return Number(first.text)
  if (isWord(first, "true", "benar")) return true
  if (isWord(first, "false", "salah")) return false
  if (isWord(first, "empty", "kosong")) return null
  return undefined
}

/** Isi sebuah pemanggilan, dipisah komanya: contains([Nama], "kopi"). */
function call(list: Token[], ...names: string[]): Token[][] | undefined {
  if (!isWord(list[0], ...names)) return undefined
  const inside = unwrap(list.slice(1))
  if (!inside) return undefined
  const parts: Token[][] = [[]]
  let depth = 0
  for (const token of inside) {
    if (isSymbol(token, "(")) depth++
    if (isSymbol(token, ")")) depth--
    if (depth === 0 && isSymbol(token, ",", ";")) parts.push([])
    else parts.at(-1)!.push(token)
  }
  return parts
}

/** date("2026-12-31") sebagai harinya. */
function dayIn(list: Token[]): string | undefined {
  const [[first] = []] = call(list, "date", "tanggal") ?? []
  const day = first?.kind === "text" ? readRange(first.text) : null
  return isDay(day) ? day : undefined
}

/** period("this month") atau today() sebagai nama rentangnya. */
function periodIn(list: Token[]): string | undefined {
  const [inside] = call(list, "today", "hariini") ?? []
  if (inside) return inside.length === 0 ? "today" : undefined
  const [[first, ...rest] = []] = call(list, "period", "periode") ?? []
  return first?.kind === "text" && rest.length === 0
    ? findRange(first.text)
    : undefined
}

/**
 * Tanggal pembanding, seperti ditulis filterFormula. Setelah sebuah rentang
 * berarti setelah hari terakhirnya, yang di rumus ditulis end(…).
 */
function dateIn(list: Token[], operator: Operator): string | undefined {
  const day = dayIn(list)
  if (day) return day
  const [ended] = call(list, "end", "selesai") ?? []
  const period = periodIn(ended ?? list)
  const isLast = operator === "gt" || operator === "lte"
  return period === "today" || isLast === (ended !== undefined)
    ? period
    : undefined
}

const TESTS: [operator: Operator, names: string[]][] = [
  ["contains", ["contains", "berisi"]],
  ["startsWith", ["startswith", "diawali"]],
  ["endsWith", ["endswith", "diakhiri"]],
]
const OPPOSITES: Partial<Record<Operator, Operator>> = {
  is: "isNot",
  contains: "notContains",
  between: "notBetween",
}

const lower = (text: string) => text.trim().toLowerCase()

/** Satu syarat sederhana atas satu kolom; undefined bila hanya bisa rumus. */
function simple(list: Token[], columns: Column[]): Filter | undefined {
  const find = (token?: Token) =>
    token?.kind === "column"
      ? columns.find((c) => c.id === token.text && !c.error)
      : undefined
  const make = (column: Column, operator: Operator, value: Value) =>
    operatorsFor(column).some(([id]) => id === operator)
      ? { id: newId(), column: column.id, operator, value }
      : undefined
  /** Pilihan yang salah tulis tidak akan pernah cocok, jadi ditolak. */
  const option = (column: Column, name: string) => {
    const options = column.options ?? []
    const found = options.filter((o) => lower(o.name) === lower(name))
    if (found.length === 1) return found[0].id
    if (found.length > 1 || column.type === "relation") return undefined
    throw new ToolError(
      `[${column.name}] has no “${name}”. Options: ${options.map((o) => o.name).join(" | ") || "none"}`
    )
  }

  // [Selesai], dan not [Selesai]
  const isNot = isWord(list[0], "not", "bukan")
  const flag = find(list[isNot ? 1 : 0])
  if (flag && list.length === (isNot ? 2 : 1)) {
    return valueType(flag) === "checkbox" ? make(flag, "is", !isNot) : undefined
  }

  // not contains(…) dan not within(…) punya perbandingannya sendiri.
  if (isNot) {
    const inside = simple(list.slice(1), columns)
    const opposite = inside && OPPOSITES[inside.operator]
    const { kind } = list[1] ?? {}
    return opposite && kind === "word"
      ? { ...inside, operator: opposite }
      : undefined
  }

  // contains([Nama], "kopi")
  for (const [operator, names] of TESTS) {
    const parts = call(list, ...names)
    if (!parts) continue
    const [where = [], what = []] = parts
    const searched = where.length === 1 ? find(where[0]) : undefined
    const [text] = what
    if (
      !searched ||
      parts.length !== 2 ||
      what.length !== 1 ||
      text.kind !== "text" ||
      text.text === ""
    ) {
      return undefined
    }
    const type = valueType(searched)
    if (["text", "title", ...LINK_TYPES].includes(type)) {
      return make(searched, operator, text.text)
    }
    if (type !== "multi" || operator !== "contains") return undefined
    const id = option(searched, text.text)
    return id === undefined ? undefined : make(searched, operator, id)
  }

  // within([Tanggal], "this month"), within([Harga], 10, 20)
  const parts = call(list, "within", "dalam")
  if (parts) {
    const [where, first = [], last] = parts
    const inside = where.length === 1 ? find(where[0]) : undefined
    if (!inside || parts.length > 3) return undefined
    const type = valueType(inside)
    if (last) {
      const ends = [first, last].map((end) =>
        type === "date"
          ? dayIn(end)
          : type === "number"
            ? literal(end)
            : undefined
      )
      const [from, to] = ends
      const fits =
        from !== undefined && to !== undefined && typeof from === typeof to
      return fits && (type === "date" || typeof from === "number")
        ? make(inside, "between", [String(from), String(to)])
        : undefined
    }
    if (type !== "date") return undefined
    const [name] = first
    const named =
      first.length === 1 && name.kind === "text"
        ? findRange(name.text)
        : (periodIn(first) ?? dayIn(first))
    return named ? make(inside, "is", named) : undefined
  }

  const column = find(list[0])
  const operator = isSymbol(list[1], ...Object.keys(COMPARE))
    ? COMPARE[list[1].text]
    : undefined
  if (!column || !operator) return undefined
  const type = valueType(column)
  if (type === "date") {
    // Sama dengan sebuah tanggal hanya melihat hari mulainya, jadi tetap rumus.
    const day = dateIn(list.slice(2), operator)
    if (day && operator !== "is" && operator !== "isNot") {
      return make(column, operator, day)
    }
  }
  const value = literal(list.slice(2))
  if (value === undefined) return undefined
  if (value === null) {
    if (type === "checkbox") return undefined
    if (operator === "is") return make(column, "empty", null)
    return operator === "isNot" ? make(column, "notEmpty", null) : undefined
  }
  switch (type) {
    case "select": {
      const id = typeof value === "string" ? option(column, value) : undefined
      return id === undefined ? undefined : make(column, operator, id)
    }
    case "checkbox":
      if (typeof value !== "boolean") return undefined
      if (operator === "is") return make(column, "is", value)
      return operator === "isNot" ? make(column, "is", !value) : undefined
    case "number":
      return typeof value === "number"
        ? make(column, operator, value)
        : undefined
    case "text":
    case "title":
    case "url":
    case "email":
    case "phone":
      return typeof value === "string"
        ? make(column, operator, value)
        : undefined
    default:
      return undefined
  }
}

/**
 * Beberapa pilihan dari kolom yang sama menjadi satu syarat: Status Unpaid
 * atau Late, atau Label berisi keduanya.
 */
function mergeChoices(
  items: FilterItem[],
  match: FilterGroup["match"],
  columns: Column[]
): FilterItem[] {
  const merged: FilterItem[] = []
  const joined = (item: FilterItem) =>
    isFilterGroup(item) || item.formula !== undefined
      ? undefined
      : joinedBy(item, match, columns)
  for (const item of items) {
    const operator = joined(item)
    const at = merged.findIndex(
      (other) =>
        operator !== undefined &&
        joined(other) === operator &&
        (other as Filter).column === (item as Filter).column
    )
    if (at < 0) {
      merged.push(item)
      continue
    }
    const other = merged[at] as Filter
    const value = [
      ...new Set([other.value, (item as Filter).value].flat().map(String)),
    ]
    merged[at] =
      value.length === 1 ? other : { ...other, operator: operator!, value }
  }
  return merged
}

/** Perbandingan untuk beberapa pilihan sekaligus, bila bisa disatukan. */
function joinedBy(
  { column: id, operator, value }: Filter,
  match: FilterGroup["match"],
  columns: Column[]
): Operator | undefined {
  const type = valueType(columns.find((c) => c.id === id)!)
  if (type !== "select" && type !== "multi") return undefined
  if (match === "any") {
    return operator === "is" || operator === "contains" ? operator : undefined
  }
  // Daftar di "contains" berarti salah satunya, jadi tidak bisa ditambah.
  if (operator === "contains") {
    return Array.isArray(value) ? undefined : "containsAll"
  }
  return operator === "containsAll" ||
    operator === "isNot" ||
    operator === "notContains"
    ? operator
    : undefined
}

/** `source` sudah tersimpan dengan ID kolom, dan hasilnya benar atau salah. */
export function toFilters(
  source: string,
  columns: Column[]
): Pick<FilterGroup, "match" | "filters"> {
  const text = (list: Token[]) =>
    source.slice(list[0]?.at ?? 0, list.at(-1)?.end ?? 0)
  const read = (list: Token[]): FilterItem => {
    for (const [match, words] of [
      ["any", ["or", "atau"]],
      ["all", ["and", "dan"]],
    ] as const) {
      const parts = split(list, ...words)
      if (parts.length > 1) {
        const filters = mergeChoices(parts.map(read), match, columns)
        return filters.length === 1
          ? filters[0]
          : { id: newId(), match, filters }
      }
    }
    const inside = unwrap(list)
    if (inside) return read(inside)
    return simple(list, columns) ?? formulaFilter(text(list))
  }
  const item = read(tokens(source))
  return isFilterGroup(item)
    ? { match: item.match, filters: item.filters }
    : { match: "all", filters: [item] }
}

/** Syarat atas satu kolom, untuk yang menunggu isi kolom itu berubah. */
export function toSingle(source: string, columns: Column[]): Filter {
  const { filters } = toFilters(source, columns)
  const [first] = filters
  if (filters.length === 1 && !isFilterGroup(first) && !first.formula) {
    return first
  }
  throw new ToolError(
    `This condition has to compare one column of this table with a fixed value, such as [Status] = "Done", [Done] = true, [Amount] > 100, or [Note] != "".`
  )
}

const quote = (text: string) => `"${text.replace(/["\\]/g, "\\$&")}"`

/** Filter biasa seperti ditulis agen. `label` sudah memakai kurung siku. */
export function filterFormula(
  column: Column,
  label: string,
  { operator, value }: Filter
): string {
  if (operator === "empty") return `${label} = empty`
  if (operator === "notEmpty") return `${label} != empty`
  const filter = { id: "", column: column.id, operator, value }
  if (!isActive(filter, [column])) return `${label} (no value yet)`
  const type = valueType(column)
  const not = operator.startsWith("not") || operator === "isNot" ? "not " : ""
  const day = (text: string) => `date(${quote(text.slice(0, 10))})`
  if (isRangeOperator(operator)) {
    const ends = rangeEnds(value).map(type === "date" ? day : String)
    return `${not}within(${label}, ${ends.join(", ")})`
  }
  const compare = (text: string) => {
    const [symbol] = Object.entries(COMPARE).find(([, id]) => id === operator)!
    return `${label} ${symbol} ${text}`
  }
  if (type === "date") {
    const text = String(value)
    const name = rangeName(text)
    if (operator === "is" || operator === "isNot") {
      const what = name ? quote(name.toLowerCase()) : day(text)
      return `${not}within(${label}, ${what})`
    }
    if (!name) return compare(day(text))
    if (text === "today") return compare("today()")
    const period = `period(${quote(name.toLowerCase())})`
    const isLast = operator === "gt" || operator === "lte"
    return compare(isLast ? `end(${period})` : period)
  }
  const test = operator === "notContains" ? "contains" : operator
  const isTest =
    test === "containsAll" || TESTS.some(([known]) => known === test)
  const words = [value].flat().map((one) => {
    const text =
      type === "select" || type === "multi"
        ? quote(
            column.options?.find((o) => o.id === one)?.name ?? "deleted option"
          )
        : typeof one === "string"
          ? quote(one)
          : String(one)
    if (!isTest) return compare(text)
    const name = test === "containsAll" ? "contains" : test.toLowerCase()
    return `${not}${name}(${label}, ${text})`
  })
  if (words.length === 1) return words[0]
  const every = not !== "" || operator === "containsAll"
  return `(${words.join(every ? " and " : " or ")})`
}
