import { parseRange } from "../src/lib/calendar"
import {
  LINK_TYPES,
  formulaFilter,
  isFilterGroup,
  newId,
  operatorsFor,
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

  // contains([Nama], "kopi")
  const searched = find(list[2])
  if (
    searched &&
    isWord(list[0], "contains", "berisi") &&
    isSymbol(list[1], "(") &&
    isSymbol(list[3], ",", ";") &&
    list[4]?.kind === "text" &&
    list[4].text !== "" &&
    isSymbol(list[5], ")") &&
    list.length === 6
  ) {
    const type = valueType(searched)
    const isText = ["text", "title", ...LINK_TYPES].includes(type)
    return isText ? make(searched, "contains", list[4].text) : undefined
  }

  const column = find(list[0])
  const operator = isSymbol(list[1], ...Object.keys(COMPARE))
    ? COMPARE[list[1].text]
    : undefined
  const value = literal(list.slice(2))
  if (!column || !operator || value === undefined) return undefined
  const type = valueType(column)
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
        return { id: newId(), match, filters: parts.map(read) }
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
  if (value === null || value === "") return `${label} (no value yet)`
  const names = (column.options ?? []).filter((o) => o.id === value)
  const type = valueType(column)
  const range = type === "date" ? parseRange(value) : null
  const text = range
    ? `date(${quote(range.start.slice(0, 10))})`
    : type === "select" || type === "multi"
      ? quote(names[0]?.name ?? "deleted option")
      : typeof value === "string"
        ? quote(value)
        : String(value)
  if (operator === "contains") return `contains(${label}, ${text})`
  if (operator === "notContains") return `not contains(${label}, ${text})`
  const [symbol] = Object.entries(COMPARE).find(([, id]) => id === operator)!
  return `${label} ${symbol} ${text}`
}
