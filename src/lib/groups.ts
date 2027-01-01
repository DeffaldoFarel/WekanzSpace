import {
  dayOf,
  formatRange,
  parseRange,
  shiftDay,
  shiftMonth,
  weekdayOf,
} from "./calendar"
import {
  changeView,
  compareRows,
  groupableColumns,
  formatValue,
  getValue,
  filterTest,
  isChoice,
  isComplete,
  isStored,
  selectedOptions,
  valueType,
  type Interval,
  type Column,
  type Change,
  type FormulaTest,
  type GroupOrder,
  type GroupSide,
  type OptionColor,
  type Row,
  type SelectOption,
  type Value,
  type Values,
  type View,
} from "./table"

// Baris yang dikelompokkan menurut isi sebuah kolom: di tabel, grafik, dan
// tabel pivot.

export type { Interval }

export const INTERVALS: Record<Interval, string> = {
  day: "day",
  week: "week",
  month: "month",
  quarter: "quarter",
  year: "year",
  weekday: "day of the week",
}
/** Yang berurutan di kalender, jadi tiap kelompoknya punya tanggal mulai. */
export const PERIODS = (
  Object.entries(INTERVALS) as [Exclude<Interval, "weekday">, string][]
).filter(([id]) => (id as Interval) !== "weekday")

/** Minggu pertama yang dipakai sebagai kunci hari: 4 Januari 1970 itu Minggu. */
const FIRST_SUNDAY = "1970-01-04"
export const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
  shiftDay(FIRST_SUNDAY, i)
)

const utc = { timeZone: "UTC" } as const
const shortDay = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  ...utc,
})
const shortMonth = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  ...utc,
})
const longMonth = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  ...utc,
})
const longWeekday = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  ...utc,
})
const shortWeekday = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  ...utc,
})
export const dateOf = (day: string) => new Date(`${day}T00:00:00Z`)

/** Hari pertama kelompok waktu yang memuat `day`. */
export function bucketOf(day: string, interval: Interval): string {
  if (interval === "week") return shiftDay(day, -weekdayOf(day))
  if (interval === "weekday") return WEEKDAYS[weekdayOf(day)]
  if (interval === "month") return `${day.slice(0, 7)}-01`
  if (interval === "quarter") {
    const first = Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1
    return `${day.slice(0, 4)}-${String(first).padStart(2, "0")}-01`
  }
  return interval === "year" ? `${day.slice(0, 4)}-01-01` : day
}

export function previousBucket(bucket: string, interval: Interval): string {
  if (interval === "day" || interval === "weekday") return shiftDay(bucket, -1)
  if (interval === "week") return shiftDay(bucket, -7)
  const months = { month: -1, quarter: -3, year: -12 }[interval]
  return `${shiftMonth(bucket.slice(0, 7), months)}-01`
}

export function bucketLabels(bucket: string, interval: Interval) {
  const date = dateOf(bucket)
  switch (interval) {
    case "day":
      return { label: formatRange(bucket), short: shortDay.format(date) }
    case "week":
      return {
        label: formatRange(`${bucket}/${shiftDay(bucket, 6)}`),
        short: shortDay.format(date),
      }
    case "month":
      return { label: longMonth.format(date), short: shortMonth.format(date) }
    case "quarter": {
      const label = `Q${Math.ceil(Number(bucket.slice(5, 7)) / 3)} ${bucket.slice(0, 4)}`
      return { label, short: label }
    }
    case "weekday":
      return {
        label: longWeekday.format(date),
        short: shortWeekday.format(date),
      }
    case "year":
      return { label: bucket.slice(0, 4), short: bucket.slice(0, 4) }
  }
}

export type Bucket = {
  /** Kosong untuk baris yang kolomnya belum diisi. */
  key: string
  label: string
  /** Label yang lebih singkat untuk sumbu. */
  short: string
  color?: OptionColor
}

/** Kelompok sebuah nilai; pilihan ganda masuk ke tiap pilihannya. */
export function bucketsOf(
  column: Column,
  value: Value,
  interval: Interval
): Bucket[] {
  const same = (key: string, label: string, color?: OptionColor) => ({
    key,
    label,
    short: label,
    ...(color && { color }),
  })
  if (value === null) return [same("", `No ${column.name}`)]
  const type = valueType(column)
  if (type === "date") {
    const key = bucketOf(dayOf(parseRange(value)!.start), interval)
    return [{ key, ...bucketLabels(key, interval) }]
  }
  if (isChoice(type)) {
    return selectedOptions(column, value).map(({ id, name, color }) =>
      same(id, name || "Untitled", color)
    )
  }
  const text = formatValue(column, value).trim()
  return [same(`=${text}`, text)]
}

// ── Kelompok di tabel ────────────────────────────────────────────────────────

export type RowGroup = {
  key: string
  label: string
  by: Grouping
  /** Kelompok yang memuatnya, untuk kelompok tingkat kedua. */
  within?: RowGroup
  /** Pilihan yang ditampilkan berwarna. */
  options: SelectOption[]
  rows: Row[]
}

/** Kolom yang bisa mengelompokkan baris tabel. */
export const groupColumns = (columns: Column[]) =>
  groupableColumns(columns).filter((c) => c.type !== "title")

/** Kolom kelompok dan lebar tanggalnya, dari tingkat teratas. */
export type Grouping = {
  column: Column
  interval: Interval
  side?: GroupSide
  order?: GroupOrder
  /** Hanya di tingkat kedua. */
  level?: 1
}

export const groupName = ({ label, within }: RowGroup) =>
  within ? `${within.label}, ${label}` : label

/** Kosong, satu, atau dua tingkat. */
export function groupings(view: View, columns: Column[]): Grouping[] {
  const { subgroup } = view
  const usable = groupColumns(columns)
  const first = usable.find((c) => c.id === view.column)
  if (!first) return []
  const second = usable.find((c) => c.id === subgroup?.column)
  // Kolom yang sama hanya berguna untuk tanggal, misalnya tahun lalu bulan.
  const useful = second && (second !== first || valueType(second) === "date")
  return [
    {
      column: first,
      interval: view.interval ?? "month",
      side: view.side,
      order: view.groupOrder,
    },
    ...(useful
      ? [
          {
            column: second,
            interval: subgroup!.interval ?? "month",
            side: subgroup!.side,
            order: subgroup!.order,
            level: 1 as const,
          },
        ]
      : []),
  ]
}

/**
 * Kelompok menurut urutan gambarnya. Kiri dan atas bersama-sama menjadi kisi,
 * yang digambar per baris; mana yang dipilih lebih dulu tidak berpengaruh.
 */
export function drawnGroupings(view: View, columns: Column[]): Grouping[] {
  const list = groupings(view, columns)
  const [first, second] = list
  return first?.side === "top" && second?.side === "left"
    ? [second, first]
    : list
}

/** Urutan yang berlaku; kosong berarti seperti baris-barisnya. */
export const orderOf = (
  { sorts }: Pick<View, "sorts">,
  { column, order }: Grouping
): GroupOrder =>
  order ?? sorts.find((s) => s.column === column.id)?.direction ?? "asc"

/**
 * Tiap baris hanya masuk ke satu kelompok, jadi beberapa pilihan sekaligus
 * menjadi kelompok sendiri. Kelompok yang belum ada saat urutannya disusun
 * sendiri berada di akhir, menurut isinya.
 */
export function rowGroups(
  rows: Row[],
  view: Pick<View, "sorts">,
  by: Grouping,
  within?: RowGroup
): RowGroup[] {
  const { column, interval } = by
  const groups = new Map<string, RowGroup>()
  for (const row of rows) {
    const value = getValue(row, column)
    const buckets = bucketsOf(column, value, interval)
    const key = buckets.map((bucket) => bucket.key).join(",")
    const group = groups.get(key)
    if (group) group.rows.push(row)
    else {
      groups.set(key, {
        key,
        label: buckets.map((bucket) => bucket.label).join(", "),
        by,
        ...(within && { within }),
        options:
          column.type === "relation" ? [] : selectedOptions(column, value),
        rows: [row],
      })
    }
  }
  const order = orderOf(view, by)
  const direction = typeof order === "string" ? order : "asc"
  const places = new Map(
    typeof order === "string" ? [] : order.map((key, index) => [key, index])
  )
  const placeOf = ({ key }: RowGroup) => places.get(key) ?? places.size
  return [...groups.values()].sort(
    (a, b) =>
      placeOf(a) - placeOf(b) ||
      compareRows(a.rows[0], b.rows[0], { column: column.id, direction }, [
        column,
      ])
  )
}

/** Mengurutkan kelompok di salah satu tingkatnya. */
export const orderGroups = (
  view: string,
  { level }: Grouping,
  order: GroupOrder
): Change =>
  changeView(view, ({ subgroup }) =>
    level
      ? { subgroup: subgroup && { ...subgroup, order } }
      : { groupOrder: order }
  )

/**
 * Urutan setelah kelompok `key` dipindah ke sebelah `beside`. Yang sedang
 * tersaring tetap diingat tempatnya.
 */
export function movedGroup(
  rows: Row[],
  view: Pick<View, "sorts">,
  by: Grouping,
  key: string,
  beside: string,
  after: boolean
): string[] {
  const { order } = by
  const kept = Array.isArray(order) ? order : []
  const shown = rowGroups(rows, view, by).map((group) => group.key)
  const keys = [...new Set([...kept, ...shown])].filter((k) => k !== key)
  keys.splice(keys.indexOf(beside) + (after ? 1 : 0), 0, key)
  return keys
}

/** Tanpa kelompok di tingkat ini; tingkat di bawahnya naik menggantikannya. */
export const ungroup = (view: string, { level }: Grouping): Change =>
  changeView(view, ({ subgroup }) => ({
    ...(!level && {
      column: subgroup?.column ?? "",
      interval: subgroup?.interval,
      side: subgroup?.side,
      groupOrder: subgroup?.order,
    }),
    subgroup: undefined,
    collapsed: [],
  }))

/**
 * Isi kolom untuk baris baru di kelompok ini, juga di kelompok yang memuatnya;
 * undefined bila tidak bisa ditentukan.
 */
export function groupValues(
  { key, rows, by: { column, interval }, within }: RowGroup,
  today: string
): Values | undefined {
  const outer = within ? groupValues(within, today) : {}
  if (!outer || !isStored(column)) return undefined
  const value =
    column.type !== "date" || key === ""
      ? getValue(rows[0], column)
      : bucketOf(today, interval) === key
        ? today
        : key
  // Tanggal kelompok dalam lebih tepat daripada kelompok luarnya.
  return { ...outer, [column.id]: value }
}

/** Letak sebuah baris di antara induk dan bagiannya. */
export type RowItem = {
  row: Row
  depth: number
  /** Bagiannya sedang terlihat atau dilipat; kosong bila tidak punya. */
  branch?: "open" | "closed"
}
export type TableItem = { group: RowGroup; open: boolean } | RowItem

export const groupKey = ({ key, within }: RowGroup): string =>
  `${within ? groupKey(within) + "/" : "group:"}${key}`
export const rowKey = (id: string) => `row:${id}`

/** Relasi ke tabel yang sama yang bisa menunjuk induk sebuah baris. */
export const nestColumns = (columns: Column[], table: string) =>
  columns.filter(
    (c) =>
      c.type === "relation" &&
      !c.error &&
      c.relation?.table === table &&
      !c.relation.column
  )

export type Nesting = {
  roots: Row[]
  /** Bagian langsung sebuah baris, dengan urutan yang sama. */
  parts: (id: string) => Row[]
  parentOf: (id: string) => string | undefined
  /** Barisnya sendiri, lalu semua yang ada di bawahnya. */
  branch: (row: Row) => Row[]
}

/**
 * Susunan induk dan bagian di antara baris yang tampil. Baris yang induknya
 * tersaring, atau yang saling menjadi induk, tetap terlihat di tingkat teratas.
 */
export function nestRows(rows: Row[], nest: string | undefined): Nesting {
  const byId = new Map(rows.map((row) => [row.page.id, row]))
  const parents = new Map<string, string>()
  const parts = new Map<string, Row[]>()
  for (const row of nest ? rows : []) {
    const { id } = row.page
    const linked = row.values[nest!]
    const parent = Array.isArray(linked)
      ? linked.find((other) => byId.has(other) && other !== id)
      : undefined
    if (!parent) continue
    // Naik ke atas; bila bertemu dirinya sendiri, kaitannya diabaikan.
    let above: string | undefined = parent
    while (above && above !== id) above = parents.get(above)
    if (above === id) continue
    parents.set(id, parent)
    const siblings = parts.get(parent)
    if (siblings) siblings.push(row)
    else parts.set(parent, [row])
  }
  const partsOf = (id: string) => parts.get(id) ?? []
  const branch = (row: Row): Row[] => [
    row,
    ...partsOf(row.page.id).flatMap(branch),
  ]
  return {
    roots:
      parents.size > 0 ? rows.filter((r) => !parents.has(r.page.id)) : rows,
    parts: partsOf,
    parentOf: (id) => parents.get(id),
    branch,
  }
}

/**
 * Baris yang cocok beserta induk-induknya, dengan urutan `all`. Induk yang
 * sendirinya tidak cocok ada di `context`: tampil hanya sebagai penunjuk tempat.
 */
export function withParents(
  shown: Row[],
  all: Row[],
  nest: string | undefined
): { rows: Row[]; context: ReadonlySet<string> } {
  const context = new Set<string>()
  if (nest && shown.length < all.length) {
    const byId = new Map(all.map((row) => [row.page.id, row]))
    const matched = new Set(shown.map((row) => row.page.id))
    for (const row of shown) {
      let next: Row | undefined = row
      while (next) {
        const linked: unknown = next.values[nest]
        const own: string = next.page.id
        const parent: string | undefined = Array.isArray(linked)
          ? linked.find((id) => byId.has(id) && id !== own)
          : undefined
        // Yang sudah ada berarti induk di atasnya juga sudah dinaiki.
        if (!parent || matched.has(parent) || context.has(parent)) break
        context.add(parent)
        next = byId.get(parent)
      }
    }
  }
  if (context.size === 0) return { rows: shown, context }
  const kept = new Set([...shown.map((row) => row.page.id), ...context])
  return { rows: all.filter((row) => kept.has(row.page.id)), context }
}

/** Urutan yang digambar di tabel: judul kelompok dan baris yang terlihat. */
export function tableItems(
  { roots, parts, branch }: Nesting,
  view: View,
  columns: Column[],
  /** Lihat withParents: selalu terbuka, dan tidak ikut hitungan kelompok. */
  context: ReadonlySet<string> = new Set()
): TableItem[] {
  const closed = new Set(view.collapsed)
  const place = (row: Row, depth: number): RowItem[] => {
    const { id } = row.page
    const own = parts(id)
    if (own.length === 0) return [{ row, depth }]
    const open = context.has(id) || !closed.has(rowKey(id))
    return [
      { row, depth, branch: open ? "open" : "closed" },
      ...(open ? own.flatMap((part) => place(part, depth + 1)) : []),
    ]
  }
  const layout = drawnGroupings(view, columns)
  // Di kisi, judul tingkat keduanya ada di atas, jadi tidak ada yang bisa
  // membukanya lagi.
  const isGrid = layout[0]?.side === "left" && layout[1]?.side === "top"
  const divide = (
    rows: Row[],
    [by, ...deeper]: Grouping[],
    within?: RowGroup
  ): TableItem[] => {
    if (!by) return rows.flatMap((row) => place(row, 0))
    return rowGroups(rows, view, by, within).flatMap((group): TableItem[] => {
      const open =
        (isGrid && within !== undefined) || !closed.has(groupKey(group))
      return [
        // Bagian selalu ikut kelompok induknya, juga dalam hitungannya.
        {
          group: {
            ...group,
            rows: group.rows
              .flatMap(branch)
              .filter((row) => !context.has(row.page.id)),
          },
          open,
        },
        ...(open ? divide(group.rows, deeper, group) : []),
      ]
    })
  }
  return divide(roots, layout)
}

const depthOf = ({ within }: RowGroup) => (within ? 1 : 0)

export type GroupBlock = { group: RowGroup; open: boolean; items: TableItem[] }

/** Kelompok di tingkat `depth`, masing-masing dengan isinya. */
export function groupBlocks(items: TableItem[], depth: number): GroupBlock[] {
  const blocks: GroupBlock[] = []
  for (const item of items) {
    if ("group" in item && depthOf(item.group) === depth) {
      blocks.push({ ...item, items: [] })
    } else blocks.at(-1)?.items.push(item)
  }
  return blocks
}

export const rowsIn = (items: TableItem[]) =>
  items.flatMap((item) => ("row" in item ? [item.row] : []))

/** Tingkat kelompok terdalam yang berjajar ke samping, atau -1. */
export const besideDepth = (layout: Grouping[]) =>
  layout.findLastIndex(({ side }) => side === "top")

/** Potong di tiap judul kelompok sampai tingkat `depth`. */
function splitItems(items: TableItem[], depth: number): TableItem[][] {
  const parts: TableItem[][] = []
  for (const item of items) {
    const starts = "group" in item && depthOf(item.group) <= depth
    if (starts || parts.length === 0) parts.push([item])
    else parts.at(-1)!.push(item)
  }
  return parts
}

/**
 * Seperti limitItems. Kelompok yang berjajar di tingkat `beside` masing-masing
 * punya batas sendiri, supaya yang di kanan tidak kosong.
 */
export const loadItems = (
  items: TableItem[],
  limit: number,
  kept: ReadonlySet<string>,
  beside: number
): TableItem[] =>
  beside < 0
    ? limitItems(items, limit, kept)
    : splitItems(items, beside).flatMap((part) => limitItems(part, limit, kept))

/** Letak baris pertama dan terakhir tiap tabel yang berjajar. */
export function besideSpans(items: TableItem[], beside: number) {
  if (beside < 0) return undefined
  const spans: { from: number; to: number }[] = []
  let from = 0
  for (const part of splitItems(items, beside)) {
    const { length } = rowsIn(part)
    if (length > 0) spans.push({ from, to: from + length - 1 })
    from += length
  }
  return spans
}

/** Kelompok yang berjajar di atas kisi, dari semua baris di dalamnya. */
export const acrossGroups = (
  { roots, branch }: Nesting,
  view: View,
  by: Grouping,
  context: ReadonlySet<string>
): RowGroup[] =>
  rowGroups(roots, view, by).map((group) => ({
    ...group,
    rows: group.rows.flatMap(branch).filter((row) => !context.has(row.page.id)),
  }))

/**
 * Sebanyak `limit` baris pertama. Baris di `kept` tetap ikut, bersama judul
 * kelompoknya, supaya yang baru dibuat tidak langsung lenyap.
 */
export function limitItems(
  items: TableItem[],
  limit: number,
  kept: ReadonlySet<string>
): TableItem[] {
  let count = 0
  let heads: (TableItem & { group: RowGroup })[] = []
  return items.flatMap((item): TableItem[] => {
    if (count < limit) {
      if ("row" in item) count++
      return [item]
    }
    if ("group" in item) {
      const outer = item.group.within
        ? heads.filter(({ group }) => !group.within)
        : []
      heads = [...outer, item]
      return []
    }
    if (!kept.has(item.row.page.id)) return []
    const above = heads
    heads = []
    return [...above, item]
  })
}

// ── Warna otomatis ───────────────────────────────────────────────────────────

/** Warna per ID kolom; "" untuk seluruh barisnya. */
export type Tints = Record<string, OptionColor>

/** Pewarna baris menurut aturan sebuah tampilan. */
export function painter(
  { colors = [] }: View,
  columns: Column[],
  formulaTest?: FormulaTest,
  now?: string
) {
  const rules = colors.flatMap((rule) => {
    if (!isComplete(rule.when, columns)) return []
    const test = filterTest(rule.when, columns, formulaTest, now)
    return test ? [{ ...rule, test }] : []
  })
  return (row: Row): Tints | undefined => {
    let tints: Tints | undefined
    for (const { test, color, column = "" } of rules) {
      if (tints?.[column] || !test(row)) continue
      tints = { ...tints, [column]: color }
    }
    return tints
  }
}
export type Painter = ReturnType<typeof painter>
