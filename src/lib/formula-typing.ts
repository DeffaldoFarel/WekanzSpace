import { FUNCTIONS, columnReference, type FormulaTable } from "./formula"
import type { Column } from "./table"

// Bantuan selama sebuah rumus diketik: warnanya, saran untuk kata di kursor,
// dan pasangan kurungnya. Rumusnya boleh belum selesai.

type PieceKind =
  | "text"
  | "column"
  | "function"
  | "name"
  | "number"
  | "open"
  | "close"
  | "comma"
  | "space"
  | "other"
/** Potongan rumus; `closed` salah selama kutip atau kurungnya belum ditutup. */
export type Piece = {
  kind: PieceKind
  from: number
  to: number
  closed: boolean
}
export type FunctionInfo = (typeof FUNCTIONS)[number]

const PIECES =
  /(?<text>"(?:[^"\\]|\\.)*(?:"|$)|“[^”]*(?:”|$))|(?<column>\[(?:[^\]\\]|\\.)*(?:\]|$))|(?<name>[\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)*\.?)|(?<number>\d+(?:\.\d+)?|\.\d+)|(?<open>\()|(?<close>\))|(?<comma>[,;])|(?<space>\s+)|(?<other>.)/gsu

const functions = new Map(FUNCTIONS.flatMap((f) => f.names.map((n) => [n, f])))
export const functionNamed = (name: string) => functions.get(name.toLowerCase())

export function piecesOf(text: string): Piece[] {
  const pieces: Piece[] = []
  for (const match of text.matchAll(PIECES)) {
    const [whole] = match
    const from = match.index
    const to = from + whole.length
    let kind = Object.entries(match.groups!).find(
      ([, part]) => part !== undefined
    )![0] as PieceKind
    if (
      kind === "name" &&
      functionNamed(whole) &&
      /^\s*\(/.test(text.slice(to))
    ) {
      kind = "function"
    }
    const last = kind === "column" ? "]" : whole[0] === "“" ? "”" : '"'
    const closed =
      (kind !== "text" && kind !== "column") ||
      (whole.length > 1 && whole.endsWith(last))
    pieces.push({ kind, from, to, closed })
  }
  return pieces
}

const JOINERS = /^(and|or|not|dan|atau|bukan)$/i

export type Typing = {
  /** Kata yang sedang ditulis; `column` bila di dalam kurung siku. */
  word?: { from: number; to: number; query: string; column: boolean }
  /** Di sini sebuah nilai dimulai, bukan operator. */
  value: boolean
  /** Fungsi yang sedang diisi, dan isian keberapa. */
  call?: { info: FunctionInfo; argument: number }
  /** `item` dan `index` berlaku di sini. */
  items: boolean
  /** Letak kurung yang mengapit kursor. */
  pair?: [number, number]
}

export function typingAt(text: string, caret: number): Typing {
  const pieces = piecesOf(text)
  const inside = pieces.find(
    ({ kind, from, to, closed }) =>
      from < caret &&
      (caret < to ||
        (caret === to && (kind === "name" || kind === "function" || !closed)))
  )
  const start = inside?.from ?? caret

  type Frame = { open: number; info?: FunctionInfo; argument: number }
  const frames: Frame[] = []
  let before: Piece | undefined
  for (const piece of pieces) {
    if (piece.to > start) break
    if (piece.kind === "space") continue
    if (piece.kind === "open") {
      const info =
        before?.kind === "function"
          ? functionNamed(text.slice(before.from, before.to))
          : undefined
      frames.push({ open: piece.from, info, argument: 0 })
    } else if (piece.kind === "close") frames.pop()
    else if (piece.kind === "comma" && frames.length > 0) {
      frames.at(-1)!.argument++
    }
    before = piece
  }

  const call = frames.findLast((frame) => frame.info)
  const top = frames.at(-1)
  let pair: Typing["pair"]
  if (top) {
    let depth = 0
    const end = pieces.find(({ kind, from }) => {
      if (from <= top.open) return false
      if (kind === "open") depth++
      return kind === "close" && depth-- === 0
    })
    if (end) pair = [top.open, end.from]
  }
  const query = text.slice(start, caret)
  return {
    word:
      inside?.kind === "column"
        ? { from: start, to: inside.to, query: query.slice(1), column: true }
        : inside?.kind === "name" || inside?.kind === "function"
          ? { from: start, to: inside.to, query, column: false }
          : undefined,
    value:
      inside?.kind !== "text" &&
      inside?.kind !== "number" &&
      (!before ||
        ["open", "comma", "other"].includes(before.kind) ||
        JOINERS.test(text.slice(before.from, before.to))),
    call: call && { info: call.info!, argument: call.argument },
    items: frames.some(({ info, argument }) => info?.items && argument > 0),
    pair,
  }
}

// ── Saran ────────────────────────────────────────────────────────────────────

export type Suggestion =
  | {
      kind: "column"
      id: string
      label: string
      column: Column
      table?: string
    }
  | { kind: "table"; id: string; label: string; table: FormulaTable }
  | { kind: "value"; id: string; label: string; help: string }
  | { kind: "function"; id: string; label: string; info: FunctionInfo }

export type Sources = {
  /** Yang bisa disebut tanpa nama tabel. */
  columns: Column[]
  tables: FormulaTable[]
  labels: Map<string, string>
}

const constant = (label: string, help: string): Suggestion => ({
  kind: "value",
  id: `value:${label}`,
  label,
  help,
})
const VALUES = [
  constant("true", "Yes, or a checked box"),
  constant("false", "No, or an unchecked box"),
  constant("empty", "Nothing filled in"),
  constant("not", "Turns true into false, such as not [Done]"),
]
const ITEMS = [
  constant("item", "The item being calculated"),
  constant("index", "Its position in the list; the first is 1"),
]
const BETWEEN = [
  constant("and", "True when both sides are true"),
  constant("or", "True when at least one side is true"),
]
const MOST = 50

const lower = (text: string) => text.toLowerCase()

/** Seberapa cocok, 0 paling baik; undefined bila tidak cocok sama sekali. */
function closeness(names: string[], query: string): number | undefined {
  const scores = names.map(lower).flatMap((name) => {
    if (name === query) return 0
    if (name.startsWith(query)) return 1
    if (name.split(/[\s._-]+/).some((part) => part.startsWith(query))) return 2
    return name.includes(query) ? 3 : []
  })
  return scores.length > 0 ? Math.min(...scores) : undefined
}

export function suggestionsFor(
  { word, value, items }: Typing,
  { columns, tables, labels }: Sources
): Suggestion[] {
  const columnsOf = (list: Column[], table?: FormulaTable): Suggestion[] =>
    list.flatMap((column) => {
      const id = table ? `${table.id}/${column.id}` : column.id
      const label = labels.get(id)
      return label === undefined || column.type === "button"
        ? []
        : [{ kind: "column", id, label, column, table: table?.name }]
    })
  const own = columnsOf(columns)
  const named = tables.map((table): Suggestion => {
    return { kind: "table", id: table.id, label: table.name, table }
  })
  const query = lower(word?.query ?? "").trim()
  const others = () => tables.flatMap((t) => columnsOf(t.columns, t))
  const calls = FUNCTIONS.map((info): Suggestion => {
    const [label] = info.names
    return { kind: "function", id: `function:${label}`, label, info }
  })
  if (!query) {
    return word?.column
      ? [...own, ...named]
      : [...(items ? ITEMS : []), ...own, ...named, ...calls]
  }
  const all = word!.column
    ? [...own, ...named, ...others()]
    : !value
      ? BETWEEN
      : [
          ...(items ? ITEMS : []),
          ...own,
          ...VALUES,
          ...named,
          ...others(),
          ...calls,
        ]
  return all
    .flatMap((suggestion) => {
      const names =
        suggestion.kind === "function"
          ? suggestion.info.names
          : [suggestion.label]
      const score =
        closeness(names, query) ??
        // "decimals" menemukan round.
        (suggestion.kind === "function" &&
        query.length > 2 &&
        lower(suggestion.info.help).includes(query)
          ? 4
          : undefined)
      return score === undefined ? [] : [{ suggestion, score }]
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, MOST)
    .map(({ suggestion }) => suggestion)
}

// ── Mengubah teksnya ─────────────────────────────────────────────────────────

/** Ganti `from` sampai `to`, lalu taruh kursor di `caret`. */
export type Change = { from: number; to: number; insert: string; caret: number }

/** Masukkan saran di tempat kata yang sedang ditulis, atau di yang dipilih. */
export function accept(
  text: string,
  selection: [number, number],
  { word }: Typing,
  suggestion: Suggestion
): Change {
  const [from, to] = word ? [word.from, word.to] : selection
  const change = (insert: string, back = 0): Change => ({
    from,
    to,
    insert,
    caret: from + insert.length - back,
  })
  switch (suggestion.kind) {
    case "column":
      return change(columnReference(suggestion.label))
    case "table":
      // Kurungnya dibiarkan terbuka untuk memilih kolomnya.
      return change(columnReference(`${suggestion.label}.`), 1)
    case "value":
      return change(
        BETWEEN.includes(suggestion) || suggestion.label === "not"
          ? `${suggestion.label} `
          : suggestion.label
      )
    case "function":
      return text[to] === "("
        ? change(suggestion.label, -1)
        : change(`${suggestion.label}()`, suggestion.info.usage ? 1 : 0)
  }
}

const PAIRS: Record<string, string> = { "(": ")", "[": "]", '"': '"' }

/** Kurung dan kutip yang menutup sendiri; undefined bila diketik biasa. */
export function pairTyped(
  text: string,
  [from, to]: [number, number],
  key: string
): Change | undefined {
  const pieces = piecesOf(text)
  const next = text[to]
  const inside = pieces.find(
    (p) =>
      (p.kind === "text" || p.kind === "column") &&
      p.from < from &&
      (from < p.to || !p.closed)
  )
  if (from === to && key === "Backspace") {
    const empty = from > 0 && next && PAIRS[text[from - 1]] === next
    // Bukan kutip yang menutup satu teks dan membuka teks lain.
    const own =
      next === ")"
        ? !inside
        : inside?.from === from - 1 && inside.to === from + 1
    return empty && own
      ? { from: from - 1, to: from + 1, insert: "", caret: from - 1 }
      : undefined
  }
  if (from === to && next === key) {
    const count = (kind: PieceKind) =>
      pieces.filter((p) => p.kind === kind).length
    const closes =
      key === ")"
        ? !inside && count("open") <= count("close")
        : (key === "]" || key === '"') &&
          inside?.closed &&
          inside.to === from + 1 &&
          (inside.kind === "column") === (key === "]")
    if (closes) return { from, to, insert: "", caret: from + 1 }
  }
  const close = PAIRS[key]
  if (!close || inside) return undefined
  if (from < to) {
    const insert = key + text.slice(from, to) + close
    return { from, to, insert, caret: from + insert.length }
  }
  if (next !== undefined && !/[\s)\],;+\-*/%^=<>]/.test(next)) return undefined
  return { from, to, insert: key + close, caret: from + 1 }
}
