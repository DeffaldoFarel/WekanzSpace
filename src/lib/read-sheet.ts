import { strFromU8, unzipSync } from "fflate"
import type { Grid } from "./cell-blocks"

// Isi file CSV dan Excel sebagai tulisan per sel. Jenis kolomnya ditebak
// setelahnya, di import-table.ts.

export type Sheet = { name: string; grid: Grid }

/** Baris yang sama panjang, tanpa baris dan kolom yang seluruhnya kosong. */
export function tidyGrid(grid: Grid): Grid {
  const rows = grid.filter((row) => row.some((text) => text.trim() !== ""))
  const width = Math.max(0, ...rows.map((row) => row.length))
  const used = Array.from({ length: width }, (_, x) => x).filter((x) =>
    rows.some((row) => (row[x] ?? "").trim() !== "")
  )
  return rows.map((row) => used.map((x) => (row[x] ?? "").trim()))
}

// ── CSV ──────────────────────────────────────────────────────────────────────

const DELIMITERS = [",", ";", "\t", "|"]

/** Excel di Indonesia dan Eropa memisahkan kolomnya dengan titik koma. */
function delimiterOf(text: string): string {
  const line = text
    .slice(0, 20_000)
    .replace(/"(?:[^"]|"")*"/g, "")
    .split("\n")
    .find((line) => line.trim() !== "")
  const count = (mark: string) => (line ?? "").split(mark).length
  return DELIMITERS.reduce((best, mark) =>
    count(mark) > count(best) ? mark : best
  )
}

export function parseCsv(source: string): Grid {
  let text = source.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n")
  // Baris pertama dari Excel yang menyebutkan pemisahnya sendiri.
  const declared = text.match(/^sep=(.)\n/i)
  if (declared) text = text.slice(declared[0].length)
  const mark = declared?.[1] ?? delimiterOf(text)
  const grid: Grid = [[]]
  let cell = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (char === '"' && cell === "") quoted = true
    else if (char === mark || char === "\n") {
      grid.at(-1)!.push(cell)
      cell = ""
      if (char === "\n") grid.push([])
    } else cell += char
  }
  grid.at(-1)!.push(cell)
  return grid
}

/** CSV lama dari Excel bukan UTF-8. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes)
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes)
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("windows-1252").decode(bytes)
  }
}

// ── Excel ────────────────────────────────────────────────────────────────────

/** Format angka bawaan Excel yang berupa tanggal atau jam. */
const isDateFormat = (id: number, code?: string) =>
  code === undefined
    ? (id >= 14 && id <= 22) || (id >= 45 && id <= 47)
    : // Tulisan di antara kutip, warna, dan lambang uang bukan bagian tanggal.
      /[dmyhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""))

/** Hari ke sekian sejak 1900 sebagai "2026-12-25" atau "2026-12-25 09:30". */
export function excelDate(serial: number, from1904 = false): string {
  // Excel mengira 1900 tahun kabisat, jadi hitungannya mulai 30 Desember 1899.
  const start = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)
  const minutes = Math.round(serial * 1440)
  const text = new Date(start + minutes * 60_000).toISOString()
  const time = text.slice(11, 16)
  // Tanpa hari hanya ada jamnya.
  if (serial < 1) return time
  return minutes % 1440 === 0
    ? text.slice(0, 10)
    : `${text.slice(0, 10)} ${time}`
}

/** "BC12" → 54, letak kolomnya. */
const columnAt = (cell: string) =>
  [...cell.replace(/\d+$/, "")].reduce(
    (index, letter) => index * 26 + letter.charCodeAt(0) - 64,
    0
  ) - 1

/** Unsur bernama `name`, dengan awalan ruang nama apa pun. */
const all = (node: Document | Element | undefined, name: string) => [
  ...(node?.getElementsByTagNameNS("*", name) ?? []),
]
/** Tulisan sebuah sel; petunjuk cara bacanya tidak ikut. */
const textOf = (node: Element) =>
  all(node, "t")
    .filter((part) => part.parentElement?.localName !== "rPh")
    .map((part) => part.textContent)
    .join("")

/** Batas isi file setelah dibuka, supaya ZIP jahat tidak memenuhi memori. */
const MAX_SIZE = 300_000_000

export function readXlsx(bytes: Uint8Array): Sheet[] {
  let size = 0
  const files = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      if (!/^xl\/.*\.(xml|rels)$/.test(name)) return false
      size += originalSize
      if (size > MAX_SIZE) throw new Error("This file is too large to import.")
      return true
    },
  })
  const open = (path: string) =>
    files[path]
      ? new DOMParser().parseFromString(
          strFromU8(files[path]),
          "application/xml"
        )
      : undefined
  const book = open("xl/workbook.xml")
  if (!book) throw new Error("This doesn’t look like an Excel file.")
  const from1904 = /^(1|true)$/.test(
    all(book, "workbookPr")[0]?.getAttribute("date1904") ?? ""
  )
  const targets = new Map(
    all(open("xl/_rels/workbook.xml.rels"), "Relationship").map((link) => [
      link.getAttribute("Id"),
      link.getAttribute("Target") ?? "",
    ])
  )
  const strings = all(open("xl/sharedStrings.xml"), "si").map(textOf)
  const styles = open("xl/styles.xml")
  const codes = new Map(
    all(styles, "numFmt").map((format) => [
      Number(format.getAttribute("numFmtId")),
      format.getAttribute("formatCode") ?? "",
    ])
  )
  const formats = all(all(styles, "cellXfs")[0], "xf").map((style) => {
    const id = Number(style.getAttribute("numFmtId"))
    const code = codes.get(id)
    return {
      isDate: isDateFormat(id, code),
      isPercent: code === undefined ? id === 9 || id === 10 : /%/.test(code),
    }
  })

  const read = (cell: Element): string => {
    const type = cell.getAttribute("t")
    if (type === "inlineStr") return textOf(cell)
    const value = all(cell, "v")[0]?.textContent ?? ""
    if (type === "s") return strings[Number(value)] ?? ""
    if (type === "b") return value === "1" ? "Yes" : "No"
    if (type === "e") return ""
    if (type === "d") return value.slice(0, 16).replace("T", " ")
    if (type === "str" || value === "") return value
    const { isDate, isPercent } = formats[Number(cell.getAttribute("s"))] ?? {}
    const number = Number(value)
    if (isDate && number >= 0) return excelDate(number, from1904)
    // 0,1 + 0,2 disimpan Excel sebagai 0,30000000000000004.
    const plain = String(Number(number.toPrecision(15)))
    return isPercent ? `${Number((number * 100).toPrecision(12))}%` : plain
  }

  return all(book, "sheet").flatMap((sheet) => {
    if (sheet.getAttribute("state") === "veryHidden") return []
    const link = [...sheet.attributes].find(
      (a) => a.localName === "id" && a.name !== "sheetId"
    )?.value
    const target = targets.get(link ?? "") ?? ""
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`
    // Lembar yang hanya berisi grafik tidak punya sel.
    const content = open(path)
    if (!content || all(content, "sheetData").length === 0) return []
    const grid = all(content, "row").map((row) => {
      const line: string[] = []
      for (const cell of all(row, "c")) {
        const at = cell.getAttribute("r")
        line[at ? columnAt(at) : line.length] = read(cell)
      }
      return Array.from(line, (text) => text ?? "")
    })
    return [{ name: sheet.getAttribute("name") ?? "", grid }]
  })
}

/** Lembar-lembar yang ada isinya di sebuah file CSV atau Excel. */
export async function readSheets(file: File): Promise<Sheet[]> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new Error(
      "This is an old or password-protected Excel file. Save it as .xlsx without a password, then try again."
    )
  }
  const sheets = isZip
    ? readXlsx(bytes)
    : [{ name: "", grid: parseCsv(decodeText(bytes)) }]
  const filled = sheets
    .map(({ name, grid }) => ({ name, grid: tidyGrid(grid) }))
    .filter(({ grid }) => grid.length > 0)
  if (filled.length === 0) throw new Error("There’s nothing in this file.")
  return filled
}
