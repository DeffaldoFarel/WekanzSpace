import { joinRange, parseRange } from "../src/lib/calendar"
import { fileName } from "../src/lib/file-ref"
import {
  editableColumns,
  selectedOptions,
  textReader,
  valueType,
  type Column,
  type SelectOption,
  type Value,
} from "../src/lib/table"
import { ToolError, type Workspace } from "./workspace"

// Isian dari agen menjadi isi sel. Yang tidak cocok ditolak dengan penjelasan,
// bukan ditebak.

export type Input = string | number | boolean | null | string[]
export type Inputs = Record<string, Input>
export type Cell = { column: Column; value: Value }

const MAX_TITLE = 500
const MAX_TEXT = 5000
const MAX_LISTED = 30

/** Isian sebuah baris, kolomnya disebut dengan nama. */
export function readInputs(
  space: Workspace,
  table: string,
  inputs: Inputs,
  /** File yang disebut masih harus dicocokkan dengan keepFiles. */
  files = false
): Cell[] {
  const editable = new Set(editableColumns(space.tables.columns(table)))
  const cells = Object.entries(inputs).map(([name, input]): Cell => {
    const column = space.column(table, name)
    const label = `[${space.labels(table).get(column.id)}]`
    if (column.type === "file" && !column.error) {
      const kept = [input ?? []].flat().map(String).filter(Boolean)
      if (kept.length === 0) return { column, value: null }
      if (files) return { column, value: kept }
    }
    if (column.type !== "title" && !editable.has(column)) {
      throw new ToolError(`${label} ${whyFixed(column)}`)
    }
    return { column, value: readValue(column, label, input) }
  })
  const twice = cells.find(
    ({ column }, i) => cells.findIndex((c) => c.column === column) !== i
  )
  if (twice) throw new ToolError(`[${twice.column.name}] is given twice.`)
  return cells
}

/** File di sel ini yang tetap ada, disebut dengan alamat atau namanya. */
export function keepFiles(column: Column, before: Value, wanted: Value): Value {
  if (!Array.isArray(wanted)) return null
  const files = Array.isArray(before) ? before : []
  const kept = wanted.map((one) => {
    const named = files.filter((file) => file === one || fileName(file) === one)
    if (named.length === 1) return named[0]
    throw new ToolError(
      named.length > 1
        ? `[${column.name}] has ${named.length} files called “${one}”. Use their addresses: ${named.join(", ")}`
        : `[${column.name}] has no file “${one}”, only: ${files.map(fileName).join(", ") || "none"}. Use add_file to add one.`
    )
  })
  return [...new Set(kept)]
}

export function whyFixed(column: Column) {
  if (column.error) return `is broken: ${column.error}`
  switch (column.type) {
    case "button":
      return "is a button. Use press_button."
    case "file":
      return "holds files. Use add_file with this column."
    default:
      return "is filled in automatically and can’t be changed."
  }
}

export function readValue(column: Column, label: string, input: Input): Value {
  const type = valueType(column)
  const empty = input === null || input === "" || isEmptyList(input)
  if (type === "checkbox" && empty) return false
  if (empty) return null
  const wrong = (needs: string) =>
    new ToolError(`${label} needs ${needs}, not ${JSON.stringify(input)}.`)

  switch (type) {
    case "number": {
      const plain = typeof input === "string" ? input.trim() : input
      // Angka biasa apa adanya; titiknya bukan pemisah ribuan.
      const isPlain = typeof plain === "string" && /^-?\d+(\.\d+)?$/.test(plain)
      const number = isPlain ? Number(plain) : plain
      const bounded = ["rating", "slider"].includes(column.format?.style ?? "")
      if (!bounded && typeof number === "number") {
        return number
      }
      const read =
        typeof number === "string" || typeof number === "number"
          ? textReader(column).read(String(number)).value
          : null
      if (read === null) throw wrong("a number")
      return read
    }
    case "checkbox": {
      const read = textReader(column).read(String(input)).value
      if (read === null) throw wrong("true or false")
      return read
    }
    case "date": {
      const parts = String(input)
        .split(/→|\//)
        .map((part) => part.trim().replace(" ", "T"))
      const range = parts.length <= 2 ? parseRange(parts.join("/")) : null
      if (!range) {
        throw wrong(
          "a date like 2026-12-25, 2026-12-25 09:00, or 2026-12-25 → 2026-12-31"
        )
      }
      return joinRange(range)
    }
    case "select": {
      if (Array.isArray(input) && input.length > 1) throw wrong("one option")
      return findOption(column, label, String(input)).id
    }
    case "multi":
    case "relation": {
      const names = Array.isArray(input) ? input : splitNames(column, input)
      const ids = [
        ...new Set(names.map((name) => findOption(column, label, name).id)),
      ]
      if (column.relation?.single && ids.length > 1) {
        throw wrong("one row at most")
      }
      return ids
    }
    default: {
      if (Array.isArray(input)) throw wrong("text")
      const text = String(input).trim()
      const most = type === "title" ? MAX_TITLE : MAX_TEXT
      if (text.length > most) {
        throw new ToolError(
          `${label} holds at most ${most} characters. Longer text belongs in the row’s page: use edit_page.`
        )
      }
      return text || null
    }
  }
}

const isEmptyList = (input: Input) => Array.isArray(input) && input.length === 0

const lower = (text: string) => text.trim().toLowerCase()
const namesLike = ({ options = [] }: Column, wanted: string) =>
  options.filter(({ name }) => lower(name) === lower(wanted))

/** "PLN, Telkom", kecuali memang ada yang namanya berisi koma itu. */
const splitNames = (column: Column, input: Input) => {
  const text = String(input)
  return namesLike(column, text).length > 0
    ? [text]
    : text.split(",").filter((name) => name.trim())
}

function findOption(column: Column, label: string, wanted: string) {
  const { options = [] } = column
  const byId = options.find(({ id }) => id === wanted.trim())
  if (byId) return byId
  const named = namesLike(column, wanted)
  if (named.length === 1) return named[0]
  const isRow = column.type === "relation"
  const list = (some: SelectOption[]) =>
    some
      .slice(0, MAX_LISTED)
      .map(({ id, name }) => (isRow ? `${name || "Untitled"} (${id})` : name))
      .join(isRow ? ", " : " | ")
  if (named.length > 1) {
    throw new ToolError(
      `${label}: ${named.length} are called “${wanted}”. Use an ID: ${list(named)}`
    )
  }
  const more = options.length - MAX_LISTED
  throw new ToolError(
    `${label} has no “${wanted}”. ${isRow ? "Rows" : "Options"}: ${list(options) || "none"}${more > 0 ? `, and ${more} more` : ""}`
  )
}

/** Yang ada di sampah tidak tampil di pilihannya, tetapi tetap terhubung. */
export const shownLinks = (column: Column, value: Value): Value => {
  if (column.type !== "relation") return value
  const ids = selectedOptions(column, value).map(({ id }) => id)
  return ids.length > 0 ? ids : null
}

const EMOJI = new RegExp("^\\p{RGI_Emoji}$", "v")
export const isEmoji = (text: string) => EMOJI.test(text)
/** Ikon tombol, yang selalu berupa emoji. */
export function readIcon(icon: string) {
  const text = icon.trim()
  if (text && !isEmoji(text)) {
    throw new ToolError(`The icon needs to be one emoji, not “${text}”.`)
  }
  return text || null
}
