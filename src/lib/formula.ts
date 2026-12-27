import {
  dayInMonth,
  dayOf,
  daysBetween,
  formatRange,
  joinRange,
  parseRange,
  readRange,
  shiftMonth,
  shiftRange,
  timeOf,
} from "./calendar"
import { RANGE_IDS, findRange, resolveRange } from "./date-ranges"
import { parseNumber, type NumberFormat } from "./number-format"
import { formatValue, uniqueName, type Column, type Value } from "./table"

// Bahasa rumus kecil. Jenis tiap bagian diperiksa saat rumusnya ditulis, jadi
// kesalahan ketahuan sebelum disimpan dan hasilnya selalu satu jenis.

export type FormulaType =
  "number" | "text" | "date" | "checkbox" | "list" | "empty"

const TYPE_NAMES: Record<FormulaType, string> = {
  number: "number",
  text: "text",
  date: "date",
  checkbox: "true/false",
  list: "list",
  empty: "empty",
}

export class FormulaError extends Error {}
const fail = (message: string): never => {
  throw new FormulaError(message)
}

/** Isi sebuah daftar. Isi sel hanya bisa berupa daftar teks. */
type Scalar = string | number | boolean
type Result = Scalar | Scalar[] | null
type ItemType = Exclude<FormulaType, "list">

type Context = {
  read: (column: string) => Value
  today: string
  /** Isi sebuah kolom ("tabel/kolom") di semua baris tabel itu. */
  list?: (reference: string) => Value[]
  /** Baris tabel lain yang sedang dibaca, sebagai urutannya di `list`. */
  at?: number
  /** Hasil yang sudah dihitung, dipakai bersama oleh semua baris. */
  memo?: Map<object, Map<string, Result>>
  /** Isi daftar yang sedang dikunjungi map, filter, dan sejenisnya. */
  item?: Scalar
  index?: number
}
type Kind = {
  type: FormulaType
  /** Jenis tiap isinya, untuk daftar. */
  item?: ItemType
  /** Angkanya, atau tiap isi daftarnya, adalah tahun: 2026, bukan 2,026. */
  year?: boolean
}
type Node = Kind & {
  /** Untuk teks yang ditulis langsung di rumusnya. */
  literal?: string
  run: (context: Context) => Result
}
export type Formula = {
  type: "number" | "text" | "date" | "checkbox"
  /** Cara menulis hasilnya, bila pengguna tidak memilih. */
  format?: NumberFormat
  run: (context: Context) => Value
}

// ── Nilai ────────────────────────────────────────────────────────────────────

const numberColumn: Column = { id: "", name: "", type: "number" }
const yearColumn: Column = { ...numberColumn, format: { style: "year" } }

function toText(value: Result, { type, item = "text", year }: Kind): string {
  if (value === null) return ""
  if (Array.isArray(value)) {
    return value.map((v) => toText(v, { type: item, year })).join(", ")
  }
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "number") {
    return formatValue(year ? yearColumn : numberColumn, value)
  }
  return type === "date" ? formatRange(value) : value
}
const asText = (node: Node): Node => ({
  type: "text",
  run: (context) => toText(node.run(context), node),
})

const lower = (value: Result) => String(value).toLocaleLowerCase("en")
const startOf = (value: Result) => parseRange(value)!.start
const endOf = (value: Result) => {
  const { start, end } = parseRange(value)!
  return end ?? start
}

/** Geser tanggal; null bila hasilnya di luar tahun yang bisa ditulis. */
const valid = (value: string) => (parseRange(value) ? value : null)

function addMonths(value: string, by: number): string | null {
  const move = (moment: string) => {
    const month = shiftMonth(moment.slice(0, 7), by)
    return dayInMonth(month, Number(moment.slice(8, 10))) + moment.slice(10)
  }
  const { start, end } = parseRange(value)!
  return valid(joinRange({ start: move(start), end: end && move(end) }))
}

const collator = new Intl.Collator("en", { numeric: true })

function compareValues(left: Result, right: Result, type: FormulaType): number {
  if (type === "date") {
    let [a, b] = [startOf(left), startOf(right)]
    // Tanpa jam berarti sepanjang hari itu.
    if (!timeOf(a) || !timeOf(b)) [a, b] = [dayOf(a), dayOf(b)]
    return a < b ? -1 : a > b ? 1 : 0
  }
  return type === "text"
    ? collator.compare(lower(left), lower(right))
    : Number(left) - Number(right)
}

// ── Fungsi ───────────────────────────────────────────────────────────────────

type Build = (args: Node[], name: string) => Node

/** Terima bila jenisnya cocok; "kosong" cocok dengan semuanya. */
const accepts = (node: Node, type: FormulaType) =>
  node.type === type || node.type === "empty"

function expectType(node: Node, type: FormulaType, where: string): Node {
  if (type === "text" && node.type === "list") return asText(node)
  return accepts(node, type)
    ? node
    : fail(`${where} needs ${TYPE_NAMES[type]}, not ${TYPE_NAMES[node.type]}.`)
}

/** Fungsi biasa: hasilnya kosong bila salah satu isiannya kosong. */
const plain =
  (
    params: FormulaType[],
    type: FormulaType,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    calculate: (...values: any[]) => Value
  ): Build =>
  (args, name) => {
    const nodes = args.map((arg, i) => expectType(arg, params[i], name))
    return {
      type,
      run: (context) => {
        const values = nodes.map((node) => node.run(context))
        return values.includes(null) ? null : calculate(...values)
      },
    }
  }

/** Satu angka, atau daftar angka. */
function expectNumbers(node: Node, name: string): Node {
  if (node.type !== "list") return expectType(node, "number", name)
  const item = itemOf(node)
  return item === "number" || item === "empty"
    ? node
    : fail(`${name} needs numbers, not a list of ${TYPE_NAMES[item]}.`)
}

/** Fungsi atas sebanyak apa pun angka; yang kosong dilewati. */
const over =
  (calculate: (numbers: number[]) => number): Build =>
  (args, name) => {
    const nodes = args.map((arg) => expectNumbers(arg, name))
    return {
      type: "number",
      year: calculate !== total && nodes.some((node) => node.year),
      run: (context) => {
        const numbers = nodes
          .flatMap((node) => node.run(context))
          .filter((value) => typeof value === "number")
        return numbers.length > 0 ? calculate(numbers) : null
      },
    }
  }

/** Dua kemungkinan hasil harus sejenis; bila tidak, keduanya menjadi teks. */
function unify(a: Node, b: Node): [Node, Node] {
  if (a.type === "empty" || b.type === "empty") return [a, b]
  const items = [itemOf(a), itemOf(b)]
  const same =
    a.type === b.type &&
    (a.type !== "list" || items[0] === items[1] || items.includes("empty"))
  return same ? [a, b] : [asText(a), asText(b)]
}
const typeOfBoth = (a: Node, b: Node) => (a.type === "empty" ? b.type : a.type)
const kindOfBoth = (a: Node, b: Node): Kind => ({
  type: typeOfBoth(a, b),
  item: a.type === "empty" || a.item === "empty" ? b.item : a.item,
  year: a.year || b.year,
})

/** Jenis isi sebuah daftar. Pilihan dan relasi dibaca lewat namanya. */
const itemOf = ({ type, item = "text" }: Node): ItemType =>
  type === "list" ? item : type
const isEmpty = (value: Result) =>
  value === null || value === "" || (Array.isArray(value) && value.length === 0)

const round = (value: number, digits = 0) => {
  const places = Math.max(-10, Math.min(10, Math.trunc(digits)))
  // Lewat tulisannya, supaya 1.005 tidak menjadi 1 karena sisa biner.
  const shift = (n: number, by: number) => {
    const [base, exponent = "0"] = String(n).split("e")
    return Number(`${base}e${Number(exponent) + by}`)
  }
  return (
    Math.sign(value) *
    shift(Math.round(shift(Math.abs(value), places)), -places)
  )
}
const weekday = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  timeZone: "UTC",
})
const emptyNode: Node = { type: "empty", run: () => null }

const daysFrom = plain(["date", "date"], "number", (from: string, to: string) =>
  daysBetween(dayOf(startOf(from)), dayOf(startOf(to)))
)
const addDays = plain(["date", "number"], "date", (date: string, by: number) =>
  valid(shiftRange(date, Math.round(by)))
)

/** Rentang dari namanya; yang salah tulis langsung ditolak. */
function namedPeriod(name: Node): Node {
  const { literal } = name
  if (literal !== undefined && !findRange(literal)) {
    fail(`There’s no period “${literal}”. Periods: ${RANGE_IDS.join(", ")}.`)
  }
  return {
    type: "date",
    run: (context) => {
      const id = findRange(String(name.run(context) ?? ""))
      return id === undefined ? null : resolveRange(id, context.today)
    },
  }
}

/** Membandingkan dua teks tanpa membedakan huruf besar. */
const textTest =
  (test: (text: string, part: string) => boolean): Build =>
  (args, name) => {
    const [text, part] = args.map((arg) => expectType(arg, "text", name))
    return {
      type: "checkbox",
      run: (context) => {
        const value = text.run(context)
        return (
          !isEmpty(value) && test(lower(value), lower(part.run(context) ?? ""))
        )
      },
    }
  }

// ── Membaca tabel lain ───────────────────────────────────────────────────────

/** Isian fungsi beserta kolom yang dibacanya, di barisnya dan di tabel lain. */
type Argument = {
  node: Node
  own: string[]
  foreign: string[]
  /** Kolom yang di dalamnya dikumpulkan utuh, tetapi bisa dibaca per baris. */
  whole: string[]
  /** Hasilnya berbeda di tiap baris tabel lain yang sedang dibaca. */
  perRow?: boolean
}

/**
 * Hitung sekali untuk tiap isi kolom `args` di barisnya sendiri. Tanpa ini,
 * semua baris tabel lain dibaca ulang untuk setiap baris.
 */
function remember(args: Argument[], run: Node["run"]): Node["run"] {
  const own = [...new Set(args.flatMap((arg) => arg.own))]
  const perRow = args.some((arg) => arg.perRow)
  const node = {}
  return (context) => {
    if (!context.memo) return run(context)
    let results = context.memo.get(node)
    if (!results) context.memo.set(node, (results = new Map()))
    const { item, index, at } = context
    const key = JSON.stringify([
      own.map(context.read),
      item,
      index,
      perRow && at,
    ])
    let result = results.get(key)
    if (result === undefined) {
      result = run(context)
      results.set(key, result)
    }
    return result
  }
}

const tableOf = (reference: string) => reference.split("/")[0]

/** Jalankan `visit` di tiap baris tabel yang dibaca, sampai ia menolak. */
function eachRow(args: Argument[], name: string) {
  const references = args.flatMap((arg) => arg.foreign)
  if (references.length === 0) {
    fail(`${name} needs a column from another table, such as [Orders.Total].`)
  }
  if (new Set(references.map(tableOf)).size > 1) {
    fail(`${name} can only read one other table at a time.`)
  }
  return (context: Context, visit: (row: Context) => boolean | void) => {
    const { length } = context.list!(references[0])
    const row = { ...context }
    for (let at = 0; at < length; at++) {
      row.at = at
      if (visit(row) === false) return
    }
  }
}

type Gather = (args: Argument[], name: string) => Node

/**
 * Fungsi angka atas banyak baris; isian lain ikut sebagai satu angka. Jumlah
 * dari nol baris adalah nol, supaya masih bisa dikurangkan.
 */
const overRows =
  (calculate: (numbers: number[]) => number): Gather =>
  (args, name) => {
    const readers = args.map((arg) => {
      const node = expectNumbers(arg.node, name)
      const visit = arg.foreign.length > 0 ? eachRow([arg], name) : undefined
      return (context: Context, add: (value: Result) => void) =>
        visit
          ? visit(context, (row) => add(node.run(row)))
          : [node.run(context)].flat().forEach(add)
    })
    return {
      type: "number",
      year: calculate !== total && args.some(({ node }) => node.year),
      run: remember(args, (context) => {
        const numbers: number[] = []
        for (const read of readers) {
          read(context, (value) => {
            if (typeof value === "number") numbers.push(value)
          })
        }
        return numbers.length > 0 || calculate === total
          ? calculate(numbers)
          : null
      }),
    }
  }

/** Seperti `overRows`, hanya untuk baris yang memenuhi syarat. */
const overMatches =
  (calculate: (numbers: number[]) => number): Gather =>
  (args, name) => {
    const visit = eachRow(args, name)
    const value = expectType(args[0].node, "number", name)
    const condition = conditionOf(args[1], name)
    return {
      type: "number",
      year: calculate !== total && value.year,
      run: remember(args, (context) => {
        const numbers: number[] = []
        visit(context, (row) => {
          if (!condition.run(row)) return
          const number = value.run(row)
          if (typeof number === "number") numbers.push(number)
        })
        return numbers.length > 0 || calculate === total
          ? calculate(numbers)
          : null
      }),
    }
  }
const conditionOf = ({ node }: Argument, name: string) =>
  expectType(node, "checkbox", `The ${name} condition`)

// ── Daftar ───────────────────────────────────────────────────────────────────

/** Daftar dari `arg`; kolom tabel lain menjadi isinya di semua baris. */
function asList(arg: Argument, name: string): Node {
  const { node, foreign } = arg
  if (foreign.length > 0) {
    const visit = eachRow([arg], name)
    return {
      ...sameList(node),
      run: remember([arg], (context) => {
        const items: Scalar[] = []
        visit(context, (row) => {
          items.push(...present(node.run(row)))
        })
        return items
      }),
    }
  }
  if (node.type === "empty") return { ...node, type: "list", item: "empty" }
  return node.type === "list"
    ? node
    : fail(`${name} needs a list, not ${TYPE_NAMES[node.type]}.`)
}

/** Isi yang tidak kosong, sebagai daftar. */
const present = (value: Result): Scalar[] =>
  [value].flat().filter((item) => item !== null && item !== "") as Scalar[]

/** Fungsi atas isi satu daftar, dengan isian lainnya sebagai satu nilai. */
const overList =
  (
    kind: (list: Node) => Kind,
    calculate: (items: Scalar[], others: Result[], list: Node) => Result,
    ...params: FormulaType[]
  ): Build =>
  ([first, ...rest], name) => {
    const list = asList({ node: first, own: [], foreign: [], whole: [] }, name)
    const others = rest.map((node, i) => expectType(node, params[i], name))
    return {
      ...kind(list),
      run: (context) =>
        calculate(
          present(list.run(context)),
          others.map((node) => node.run(context)),
          list
        ),
    }
  }
const sameList = (list: Node) => ({
  type: "list" as const,
  item: itemOf(list),
  year: list.year,
})
const oneItem = (list: Node) => ({ type: itemOf(list), year: list.year })

/** Urutan ke-`n` dari depan mulai 1, atau dari belakang mulai -1. */
const positionOf = (n: number, length: number) =>
  n < 0 ? length + Math.trunc(n) : Math.trunc(n) - 1

function part<T>(items: T[], from: Result, to: Result | undefined): T[] {
  const start = Math.max(0, positionOf(Number(from ?? 1), items.length))
  const end =
    typeof to === "number" ? positionOf(to, items.length) + 1 : items.length
  return items.slice(start, Math.max(start, end))
}

function sorted<T>(items: T[], type: FormulaType, keyOf: (item: T) => Result) {
  return items
    .map((item) => ({ item, key: keyOf(item) }))
    .sort((a, b) =>
      // Yang kosong selalu di belakang.
      a.key === null || b.key === null
        ? Number(a.key === null) - Number(b.key === null)
        : compareValues(a.key, b.key, type)
    )
    .map(({ item }) => item)
}

/**
 * Fungsi yang menghitung `body` untuk tiap isi daftar, sebagai `item` dan
 * `index`. Bila daftarnya kolom tabel lain, kolom lain di baris yang sama juga
 * bisa dibaca di `body`.
 */
const overItems =
  (
    make: (
      list: Node,
      body: Node | undefined,
      name: string
    ) => Kind & {
      calculate: (each: { item: Scalar; result: Result }[]) => Result
    }
  ): Gather =>
  (args, name) => {
    const [first, second] = args
    if (first.foreign.length === 0 && second?.foreign.length) {
      fail(
        `Columns of another table only work here when the list comes from that table too. Otherwise use countif(…) or lookup(…).`
      )
    }
    const list =
      first.foreign.length > 0
        ? { ...first.node, ...sameList(first.node) }
        : asList(first, name)
    const { calculate, ...kind } = make(list, second?.node, name)
    const visit = first.foreign.length > 0 ? eachRow(args, name) : undefined
    return {
      ...kind,
      run: remember(args, (context) => {
        const each: { item: Scalar; result: Result }[] = []
        const add = (at: Context, value: Result) => {
          for (const item of present(value)) {
            const inside = { ...at, item, index: each.length + 1 }
            each.push({ item, result: second?.node.run(inside) ?? null })
          }
        }
        if (visit) visit(context, (row) => add(row, first.node.run(row)))
        else add(context, first.node.run(context))
        return calculate(each)
      }),
    }
  }

/** Sama seperti di atas, dengan syarat ya/tidak untuk tiap isinya. */
const overTests = (
  kind: (list: Node) => Kind,
  calculate: (each: { item: Scalar; result: Result }[]) => Result
) =>
  overItems((list, body, name) => {
    expectType(body!, "checkbox", `The ${name} condition`)
    return { ...kind(list), calculate }
  })

// ── Pola teks ────────────────────────────────────────────────────────────────

const patterns = new Map<string, RegExp | null>()

/** Perulangan di dalam perulangan bisa membuat pencariannya tidak selesai. */
function nestsRepeats(pattern: string): boolean {
  const groups = [false]
  const parts =
    pattern.match(/\\.|\[(?:\\.|[^\]])*\]|[*+]|\{\d+,\d*\}|[()]|[^]/g) ?? []
  const repeats = (part?: string) =>
    part === "*" || part === "+" || /^\{\d+,\}$/.test(part ?? "")
  for (const [i, part] of parts.entries()) {
    if (part === "(") groups.push(false)
    else if (part === ")") {
      const inside = groups.length > 1 && groups.pop()!
      if (inside && repeats(parts[i + 1])) return true
      if (inside) groups[groups.length - 1] = true
    } else if (repeats(part)) groups[groups.length - 1] = true
  }
  return false
}

/** Pola siap pakai; melempar FormulaError bila tidak sah. */
function readPattern(source: string): RegExp {
  let pattern = patterns.get(source)
  if (pattern === undefined) {
    const anyCase = source.startsWith("(?i)")
    const text = anyCase ? source.slice(4) : source
    const flags = `g${anyCase ? "i" : ""}${/\\[pP]\{/.test(text) ? "u" : ""}`
    try {
      pattern = nestsRepeats(text) ? null : new RegExp(text, flags)
    } catch {
      return fail(`“${source}” isn’t a valid pattern.`)
    }
    if (patterns.size > 200) patterns.clear()
    patterns.set(source, pattern)
  }
  return (
    pattern ??
    fail(
      `“${source}” repeats something that already repeats, which can take forever. Remove one of the + or *.`
    )
  )
}

/** Isian kedua adalah polanya. Yang ditulis langsung diperiksa sejak awal. */
const withPattern =
  (
    kind: Kind,
    calculate: (text: string, pattern: RegExp, other: string) => Result
  ): Build =>
  (args, name) => {
    const [text, pattern, other] = args.map((arg) =>
      expectType(arg, "text", name)
    )
    if (pattern.literal !== undefined) readPattern(pattern.literal)
    return {
      ...kind,
      run: (context) => {
        const [value, source, next] = [text, pattern, other].map((node) =>
          String(node?.run(context) ?? "")
        )
        if (source === "") return null
        try {
          return calculate(value, readPattern(source), next)
        } catch (error) {
          // Pola dari sel baru ketahuan salah saat dibaca.
          if (error instanceof FormulaError) return null
          throw error
        }
      },
    }
  }
/** Bagian dalam kurung pertama, atau seluruh yang cocok. */
const captured = (match: RegExpMatchArray) => match[1] ?? match[0]

// Bukan Math.min(...): ribuan argumen bisa melewati batas tumpukan.
const total = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)
const mean = (numbers: number[]) => total(numbers) / numbers.length
const least = (numbers: number[]) => numbers.reduce((a, b) => (b < a ? b : a))
const most = (numbers: number[]) => numbers.reduce((a, b) => (b > a ? b : a))

type FunctionInfo = {
  /** Nama utama, lalu nama lain yang juga diterima. */
  names: string[]
  /** Isian untuk ditampilkan di bantuan. */
  usage: string
  help: string
  /** Contoh yang ditampilkan beserta hasilnya. */
  example: string
  count: [number, number]
  /** Tidak ada bila fungsinya selalu membaca tabel lain. */
  build?: Build
  /** Dipakai bila isiannya membaca kolom tabel lain. */
  gather?: Gather
  /** Sekian isian pertama boleh berupa daftar, juga kolom tabel lain. */
  lists?: number
  /** Isian keduanya dihitung untuk tiap isi daftar di isian pertama. */
  items?: Gather
  /**
   * Jenis isian yang sudah lengkap di satu baris. Di dalam fungsi yang membaca
   * tabel lain baris demi baris, yang dibaca hanya isi baris itu.
   */
  single?: FormulaType[]
}

export const FUNCTIONS: FunctionInfo[] = [
  {
    names: ["if", "jika"],
    usage: "condition, if true, if false",
    help: "Pick a result based on a condition",
    example: 'if(5 > 3, "Yes", "No")',
    count: [2, 3],
    build: ([condition, yes, no = emptyNode]) => {
      expectType(condition, "checkbox", "The if condition")
      const [a, b] = unify(yes, no)
      return {
        ...kindOfBoth(a, b),
        run: (context) => (condition.run(context) ? a : b).run(context),
      }
    },
  },
  {
    names: ["ifempty", "jikakosong"],
    usage: "value, fallback",
    help: "Fallback when the value is empty",
    example: 'ifempty("", "None")',
    count: [2, 2],
    build: ([value, other]) => {
      const [a, b] = unify(value, other)
      return {
        ...kindOfBoth(a, b),
        run: (context) => {
          const result = a.run(context)
          return isEmpty(result) ? b.run(context) : result
        },
      }
    },
  },
  {
    names: ["empty", "kosong"],
    usage: "value",
    help: "True when not filled in",
    example: 'empty("")',
    count: [1, 1],
    build: ([value]) => ({
      type: "checkbox",
      run: (context) => isEmpty(value.run(context)),
    }),
  },
  {
    names: ["round", "bulatkan"],
    usage: "number, decimals",
    help: "Round to a number of decimals",
    example: "round(3.14159, 2)",
    count: [1, 2],
    build: plain(["number", "number"], "number", round),
  },
  {
    names: ["ceil", "bulatatas"],
    usage: "number",
    help: "Round up",
    example: "ceil(2.1)",
    count: [1, 1],
    build: plain(["number"], "number", Math.ceil),
  },
  {
    names: ["floor", "bulatbawah"],
    usage: "number",
    help: "Round down",
    example: "floor(2.9)",
    count: [1, 1],
    build: plain(["number"], "number", Math.floor),
  },
  {
    names: ["abs", "mutlak"],
    usage: "number",
    help: "Remove the minus sign",
    example: "abs(-5)",
    count: [1, 1],
    build: plain(["number"], "number", Math.abs),
  },
  {
    names: ["sum", "total"],
    usage: "number, …",
    help: "Add up; empty values are skipped",
    example: "sum(10, 20, 30)",
    count: [1, 50],
    build: over(total),
    single: ["list"],
    gather: overRows(total),
  },
  {
    names: ["average", "rata"],
    usage: "number, …",
    help: "Average; empty values are skipped",
    example: "average(10, 20, 30)",
    count: [1, 50],
    build: over(mean),
    single: ["list"],
    gather: overRows(mean),
  },
  {
    names: ["min", "terkecil"],
    usage: "number, …",
    help: "Smallest number",
    example: "min(10, 20, 30)",
    count: [1, 50],
    build: over(least),
    single: ["list"],
    gather: overRows(least),
  },
  {
    names: ["max", "terbesar"],
    usage: "number, …",
    help: "Largest number",
    example: "max(10, 20, 30)",
    count: [1, 50],
    build: over(most),
    single: ["list"],
    gather: overRows(most),
  },
  {
    names: ["sumif", "totaljika"],
    usage: "number, condition",
    help: "Add up rows of another table, such as sumif([Orders.Total], [Orders.Customer] = [Name])",
    example: 'sumif([Orders.Total], [Orders.Status] = "Done")',
    count: [2, 2],
    gather: overMatches(total),
  },
  {
    names: ["averageif", "ratajika"],
    usage: "number, condition",
    help: "Average of matching rows in another table",
    example: 'averageif([Orders.Total], [Orders.Status] = "Done")',
    count: [2, 2],
    gather: overMatches(mean),
  },
  {
    names: ["minif", "terkeciljika"],
    usage: "number, condition",
    help: "Smallest of matching rows in another table",
    example: 'minif([Orders.Total], [Orders.Status] = "Done")',
    count: [2, 2],
    gather: overMatches(least),
  },
  {
    names: ["maxif", "terbesarjika"],
    usage: "number, condition",
    help: "Largest of matching rows in another table",
    example: 'maxif([Orders.Total], [Orders.Status] = "Done")',
    count: [2, 2],
    gather: overMatches(most),
  },
  {
    names: ["countif", "banyakjika"],
    usage: "condition",
    help: "Number of matching rows in another table",
    example: 'countif([Orders.Status] = "Done")',
    count: [1, 1],
    gather: (args, name) => {
      const visit = eachRow(args, name)
      const condition = conditionOf(args[0], name)
      return {
        type: "number",
        run: remember(args, (context) => {
          let count = 0
          visit(context, (row) => {
            if (condition.run(row)) count++
          })
          return count
        }),
      }
    },
  },
  {
    names: ["lookup", "cari"],
    usage: "value, condition",
    help: "Value from the first matching row in another table",
    example: 'lookup([Orders.Total], [Orders.Name] = "Ana")',
    count: [2, 2],
    gather: (args, name) => {
      const visit = eachRow(args, name)
      const { node } = args[0]
      const condition = conditionOf(args[1], name)
      return {
        type: node.type,
        item: node.item,
        year: node.year,
        run: remember(args, (context) => {
          let found: Result = null
          visit(context, (row) => {
            if (!condition.run(row)) return true
            found = node.run(row)
            return false
          })
          return found
        }),
      }
    },
  },
  {
    names: ["today", "hariini"],
    usage: "",
    help: "Today’s date",
    example: "today()",
    count: [0, 0],
    build: () => ({ type: "date", run: ({ today }) => today }),
  },
  {
    names: ["date", "tanggal"],
    usage: "text",
    help: 'A date from text, such as "12/24/2026"',
    example: 'date("12/24/2026")',
    count: [1, 1],
    build: plain(["text"], "date", readRange),
  },
  {
    names: ["days", "selisihhari"],
    usage: "from, to",
    help: "Number of days between them",
    example: 'days(date("12/24/2026"), date("12/31/2026"))',
    count: [2, 2],
    build: daysFrom,
  },
  {
    names: ["adddays", "tambahhari"],
    usage: "date, days",
    help: "Shift by a number of days",
    example: 'adddays(date("12/24/2026"), 7)',
    count: [2, 2],
    build: addDays,
  },
  {
    names: ["addmonths", "tambahbulan"],
    usage: "date, months",
    help: "Shift by a number of months",
    example: 'addmonths(date("12/24/2026"), 1)',
    count: [2, 2],
    build: plain(["date", "number"], "date", (date: string, by: number) =>
      addMonths(date, Math.round(by))
    ),
  },
  {
    names: ["start", "mulai"],
    usage: "date",
    help: "Start of the range",
    example: "start([Period])",
    count: [1, 1],
    build: plain(["date"], "date", startOf),
  },
  {
    names: ["end", "selesai"],
    usage: "date",
    help: "End of the range",
    example: "end([Period])",
    count: [1, 1],
    build: plain(["date"], "date", endOf),
  },
  {
    names: ["period", "periode"],
    usage: "name",
    help: "Dates that move with today, such as “this week”, “last 7 days”, or “year to date”",
    example: 'period("last month")',
    count: [1, 1],
    build: ([name], what) => {
      expectType(name, "text", what)
      return namedPeriod(name)
    },
  },
  {
    names: ["within", "dalam"],
    usage: "value, from, to",
    help: "True when a number or date is in that range, ends included. A date can also be in a named period",
    example: 'within(date("12/24/2026"), "this year")',
    count: [2, 3],
    build: ([value, first, last], name) => {
      const isNumber = value.type === "number" && last !== undefined
      const type = isNumber ? "number" : "date"
      expectType(value, type, name)
      const from =
        !last && first.type === "text"
          ? namedPeriod(first)
          : expectType(first, type, name)
      const to = last ? expectType(last, type, name) : from
      return {
        type: "checkbox",
        run: (context) => {
          const [at, a, b] = [value, from, to].map((node) => node.run(context))
          if (at === null || a === null || b === null) return false
          if (isNumber) {
            const [low, high] = [Number(a), Number(b)].sort((x, y) => x - y)
            return low <= Number(at) && Number(at) <= high
          }
          // Rentang cocok bila bersinggungan, seperti di filter tabel.
          const days = [startOf(a), endOf(a), startOf(b), endOf(b)]
            .map(dayOf)
            .sort()
          return dayOf(startOf(at)) <= days[3] && days[0] <= dayOf(endOf(at))
        },
      }
    },
  },
  {
    names: ["day", "hari"],
    usage: "date",
    help: "Day of the month, 1 to 31",
    example: 'day(date("12/24/2026"))',
    count: [1, 1],
    build: plain(["date"], "number", (d) => Number(startOf(d).slice(8, 10))),
  },
  {
    names: ["month", "bulan"],
    usage: "date",
    help: "Month, 1 to 12",
    example: 'month(date("12/24/2026"))',
    count: [1, 1],
    build: plain(["date"], "number", (d) => Number(startOf(d).slice(5, 7))),
  },
  {
    names: ["year", "tahun"],
    usage: "date",
    help: "Year",
    example: 'year(date("12/24/2026"))',
    count: [1, 1],
    build: (args, name) => ({
      ...plain(["date"], "number", (d) => Number(startOf(d).slice(0, 4)))(
        args,
        name
      ),
      year: true,
    }),
  },
  {
    names: ["weekday", "namahari"],
    usage: "date",
    help: "Sunday to Saturday",
    example: 'weekday(date("12/24/2026"))',
    count: [1, 1],
    build: plain(["date"], "text", (d) =>
      weekday.format(new Date(`${dayOf(startOf(d))}T00:00:00Z`))
    ),
  },
  {
    names: ["contains", "berisi"],
    usage: "text or list, search",
    help: "True when it contains that text",
    example: 'contains("Espresso", "press")',
    count: [2, 2],
    lists: 1,
    single: ["list", "text"],
    build: ([where, what], name) => {
      // Angkanya ditulis seperti isi daftarnya, supaya bisa disamakan.
      const text =
        where.type === "list"
          ? asText({ ...what, year: where.year || what.year })
          : expectType(what, "text", name)
      if (where.type !== "list") expectType(where, "text", name)
      return {
        type: "checkbox",
        run: (context) => {
          const value = where.run(context)
          const search = lower(text.run(context) ?? "")
          return Array.isArray(value)
            ? value.some((v) => lower(toText(v, oneItem(where))) === search)
            : lower(value ?? "").includes(search)
        },
      }
    },
  },
  {
    names: ["startswith", "diawali"],
    usage: "text, start",
    help: "True when the text starts with that",
    example: 'startswith("Espresso", "esp")',
    count: [2, 2],
    build: textTest((text, part) => text.startsWith(part)),
  },
  {
    names: ["endswith", "diakhiri"],
    usage: "text, end",
    help: "True when the text ends with that",
    example: 'endswith("Espresso", "so")',
    count: [2, 2],
    build: textTest((text, part) => text.endsWith(part)),
  },
  {
    names: ["count", "banyak"],
    usage: "list",
    help: "Number of items in a list, or of filled rows in another table",
    example: 'count(list("tea", "coffee"))',
    count: [1, 1],
    single: ["list"],
    build: ([list], name) => {
      expectType(list, "list", name)
      return {
        type: "number",
        run: (context) => {
          const value = list.run(context)
          return Array.isArray(value) ? value.length : 0
        },
      }
    },
    gather: (args, name) => {
      const visit = eachRow(args, name)
      return {
        type: "number",
        run: remember(args, (context) => {
          let count = 0
          visit(context, (row) => {
            const value = args[0].node.run(row)
            if (!isEmpty(value) && value !== false) count++
          })
          return count
        }),
      }
    },
  },
  {
    names: ["text", "teks"],
    usage: "value",
    help: "Convert to text",
    example: 'text(12) + " cups"',
    count: [1, 1],
    build: ([value]) => asText(value),
  },
  {
    names: ["number", "angka"],
    usage: "text",
    help: "Convert to a number; true is 1",
    example: 'number("12") * 2',
    count: [1, 1],
    build: ([value], name) => {
      if (value.type === "checkbox" || value.type === "number") {
        return {
          type: "number",
          year: value.year,
          run: (context) => Number(value.run(context)),
        }
      }
      return plain(
        ["text"],
        "number",
        (text: string) => parseNumber(text) ?? null
      )([value], name)
    },
  },
  {
    names: ["length", "panjang"],
    usage: "text",
    help: "Number of characters",
    example: 'length("Coffee")',
    count: [1, 1],
    build: plain(["text"], "number", (text: string) => [...text].length),
  },
  {
    names: ["upper", "hurufbesar"],
    usage: "text",
    help: "UPPERCASE",
    example: 'upper("coffee")',
    count: [1, 1],
    build: plain(["text"], "text", (t: string) => t.toLocaleUpperCase("en")),
  },
  {
    names: ["lower", "hurufkecil"],
    usage: "text",
    help: "lowercase",
    example: 'lower("COFFEE")',
    count: [1, 1],
    build: plain(["text"], "text", lower),
  },
  {
    names: ["replace", "ganti"],
    usage: "text, search, replacement",
    help: "Replace part of the text",
    example: 'replace("Iced tea", "tea", "coffee")',
    count: [3, 3],
    build: ([text, search, next], name) => {
      const [a, b, c] = [text, search, next].map((node) =>
        expectType(node, "text", name)
      )
      return {
        type: "text",
        run: (context) => {
          const [value, from, to] = [a, b, c].map((n) =>
            String(n.run(context) ?? "")
          )
          return from ? value.replaceAll(from, () => to) : value
        },
      }
    },
  },
  {
    names: ["trim"],
    usage: "text",
    help: "Remove spaces around the text",
    example: 'trim("  coffee  ")',
    count: [1, 1],
    build: plain(["text"], "text", (t: string) => t.trim()),
  },
  {
    names: ["split"],
    usage: "text, separator",
    help: 'A list from text, such as split([Tags], ",")',
    example: 'split("tea,coffee", ",")',
    count: [2, 2],
    build: ([text, separator], name) => {
      const [a, b] = [text, separator].map((n) => expectType(n, "text", name))
      return {
        type: "list",
        item: "text",
        run: (context) =>
          String(a.run(context) ?? "")
            .split(String(b.run(context) ?? ""))
            .map((part) => part.trim())
            .filter(Boolean),
      }
    },
  },
  {
    names: ["list"],
    usage: "value, …",
    help: "A list of these values",
    example: 'list("tea", "coffee")',
    count: [1, 50],
    lists: 50,
    single: ["list"],
    build: (args) => {
      const types = new Set(args.map(itemOf).filter((type) => type !== "empty"))
      const [only = "empty"] = types
      const mixed = types.size > 1
      return {
        type: "list",
        item: mixed ? "text" : only,
        year: !mixed && args.some((node) => node.year),
        run: (context) =>
          args.flatMap((node) =>
            present(node.run(context)).map((value) =>
              mixed ? toText(value, oneItem(node)) : value
            )
          ),
      }
    },
  },
  {
    names: ["join"],
    usage: "list, separator",
    help: 'Text from a list, such as join([Orders.Name], " + ")',
    example: 'join(list("tea", "coffee"), " + ")',
    count: [1, 2],
    lists: 1,
    single: ["list"],
    build: (args, name) =>
      overList(
        () => ({ type: "text" }),
        (items, others, list) =>
          items
            .map((item) => toText(item, oneItem(list)))
            .join(args.length > 1 ? String(others[0] ?? "") : ", "),
        "text"
      )(args, name),
  },
  {
    names: ["first"],
    usage: "list",
    help: "First item",
    example: "first(list(3, 1, 2))",
    count: [1, 1],
    lists: 1,
    single: ["list"],
    build: overList(oneItem, (items) => items[0] ?? null),
  },
  {
    names: ["last"],
    usage: "list",
    help: "Last item",
    example: "last(list(3, 1, 2))",
    count: [1, 1],
    lists: 1,
    single: ["list"],
    build: overList(oneItem, (items) => items.at(-1) ?? null),
  },
  {
    names: ["at"],
    usage: "list, position",
    help: "Item at a position; 1 is the first, -1 the last",
    example: "at(list(3, 1, 2), 2)",
    count: [2, 2],
    lists: 1,
    single: ["list"],
    build: overList(
      oneItem,
      (items, [n]) => items[positionOf(Number(n), items.length)] ?? null,
      "number"
    ),
  },
  {
    names: ["slice"],
    usage: "list or text, from, to",
    help: "Part of a list or text; slice([Name], 1, 3) is the first three letters",
    example: 'slice("Coffee", 1, 3)',
    count: [2, 3],
    lists: 1,
    single: ["list"],
    build: (args, name) => {
      if (args[0].type !== "text") {
        return overList(
          sameList,
          (items, [from, to]) => part(items, from, to),
          "number",
          "number"
        )(args, name)
      }
      const [text, ...ends] = args
      const [from, to] = ends.map((node) => expectType(node, "number", name))
      return {
        type: "text",
        run: (context) =>
          part(
            [...String(text.run(context) ?? "")],
            from.run(context),
            to?.run(context)
          ).join(""),
      }
    },
  },
  {
    names: ["reverse"],
    usage: "list",
    help: "Last item first",
    example: "reverse(list(1, 2, 3))",
    count: [1, 1],
    lists: 1,
    single: ["list"],
    build: overList(sameList, (items) => items.toReversed()),
  },
  {
    names: ["unique"],
    usage: "list",
    help: "Each value once",
    example: "unique(list(1, 1, 2))",
    count: [1, 1],
    lists: 1,
    single: ["list"],
    build: overList(sameList, (items) => [...new Set(items)]),
  },
  {
    names: ["sort"],
    usage: "list, sort by",
    help: "In order; sort([Orders.Name], [Orders.Total]) sorts by another value",
    example: "sort(list(3, 1, 2))",
    count: [1, 2],
    single: ["list"],
    items: overItems((list, body) => ({
      ...sameList(list),
      calculate: (each) =>
        sorted(each, body?.type ?? itemOf(list), ({ item, result }) =>
          body ? (Array.isArray(result) ? result.length : result) : item
        ).map(({ item }) => item),
    })),
  },
  {
    names: ["map"],
    usage: "list, result",
    help: "Calculate for each item, such as map([Orders.Total], item * 1.1)",
    example: "map(list(1, 2, 3), item * 10)",
    count: [2, 2],
    single: ["list"],
    items: overItems((_, body) => ({
      ...sameList(body!),
      calculate: (each) => each.flatMap(({ result }) => present(result)),
    })),
  },
  {
    names: ["filter"],
    usage: "list, condition",
    help: 'Items that match, such as filter([Orders.Name], [Orders.Status] = "Done")',
    example: "filter(list(5, 12, 20), item > 10)",
    count: [2, 2],
    single: ["list"],
    items: overTests(sameList, (each) =>
      each.filter(({ result }) => result).map(({ item }) => item)
    ),
  },
  {
    names: ["find"],
    usage: "list, condition",
    help: "First item that matches",
    example: "find(list(5, 12, 20), item > 10)",
    count: [2, 2],
    single: ["list"],
    items: overTests(
      oneItem,
      (each) => each.find(({ result }) => result)?.item ?? null
    ),
  },
  {
    names: ["some"],
    usage: "list, condition",
    help: "True when at least one item matches",
    example: "some(list(5, 12, 20), item > 10)",
    count: [2, 2],
    single: ["list"],
    items: overTests(
      () => ({ type: "checkbox" }),
      (each) => each.some(({ result }) => result === true)
    ),
  },
  {
    names: ["every"],
    usage: "list, condition",
    help: "True when all items match",
    example: "every(list(5, 12, 20), item > 10)",
    count: [2, 2],
    single: ["list"],
    items: overTests(
      () => ({ type: "checkbox" }),
      (each) => each.every(({ result }) => result === true)
    ),
  },
  {
    names: ["regexmatch"],
    usage: "text, pattern",
    help: 'True when the pattern is found, such as regexmatch([Code], "^[A-Z]{3}-\\d+$")',
    example: 'regexmatch("AB-12", "^[A-Z]+-\\d+$")',
    count: [2, 2],
    build: withPattern(
      { type: "checkbox" },
      (text, pattern) => text.search(pattern) >= 0
    ),
  },
  {
    names: ["regexextract"],
    usage: "text, pattern",
    help: "First match, or the part of it in parentheses. Start with (?i) to ignore case",
    example: 'regexextract("Order 4512", "\\d+")',
    count: [2, 2],
    build: withPattern({ type: "text" }, (text, pattern) => {
      const [match] = text.matchAll(pattern)
      return match ? captured(match) : null
    }),
  },
  {
    names: ["regexextractall"],
    usage: "text, pattern",
    help: "All matches, as a list",
    example: 'regexextractall("2 teas, 3 cakes", "\\d+")',
    count: [2, 2],
    build: withPattern({ type: "list", item: "text" }, (text, pattern) =>
      [...text.matchAll(pattern)].map(captured).filter(Boolean)
    ),
  },
  {
    names: ["regexreplace"],
    usage: "text, pattern, replacement",
    help: "Replace every match; $1 is the first part in parentheses",
    example: 'regexreplace("2026-12-24", "-", "/")',
    count: [3, 3],
    build: withPattern({ type: "text" }, (text, pattern, next) =>
      text.replace(pattern, next)
    ),
  },
]
const byName = new Map(FUNCTIONS.flatMap((f) => f.names.map((n) => [n, f])))

// ── Membaca rumus ────────────────────────────────────────────────────────────

const TOKENS =
  /\s*(?:(\d+(?:\.\d+)?|\.\d+)|"((?:[^"\\]|\\.)*)"|“([^”]*)”|\{([^}]*)\}|([\p{L}_][\p{L}\p{N}_]*)|(<=|>=|!=|<>|==|[-+*/%^=<>(),;]))/uy

type Token = {
  kind: "number" | "text" | "column" | "name" | "symbol" | "end"
  text: string
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  TOKENS.lastIndex = 0
  while (source.slice(TOKENS.lastIndex).trim()) {
    const at = TOKENS.lastIndex
    const match = TOKENS.exec(source)
    if (!match) {
      const rest = source.slice(at).trim()
      fail(
        rest.startsWith('"')
          ? "A quote isn’t closed."
          : `“${[...rest][0]}” isn’t recognized here.`
      )
    }
    const [, number, quoted, curly, column, name, symbol] = match!
    if (number !== undefined) tokens.push({ kind: "number", text: number })
    else if (quoted !== undefined) {
      // Selebihnya dibiarkan, misalnya "\d" di sebuah pola.
      tokens.push({ kind: "text", text: quoted.replace(/\\(["\\])/g, "$1") })
    } else if (curly !== undefined) tokens.push({ kind: "text", text: curly })
    else if (column !== undefined) tokens.push({ kind: "column", text: column })
    else if (name !== undefined) {
      tokens.push({ kind: "name", text: name.toLowerCase() })
    } else tokens.push({ kind: "symbol", text: symbol })
  }
  return [...tokens, { kind: "end", text: "" }]
}

const COMPARISONS: Record<string, (order: number) => boolean> = {
  "=": (n) => n === 0,
  "==": (n) => n === 0,
  "!=": (n) => n !== 0,
  "<>": (n) => n !== 0,
  "<": (n) => n < 0,
  "<=": (n) => n <= 0,
  ">": (n) => n > 0,
  ">=": (n) => n >= 0,
}

/**
 * Rumus siap hitung. `kindOf` memberi jenis sebuah kolom, atau melempar
 * FormulaError bila kolomnya tidak bisa dipakai. Kolom di tabel lain ditulis
 * "tabel/kolom".
 */
export function compile(
  source: string,
  kindOf: (column: string) => Kind
): Formula {
  const tokens = tokenize(source)
  let index = 0
  /** Kolom yang dibaca oleh bagian yang sedang diurai. */
  let own: string[] = []
  let foreign: string[] = []
  let whole: string[] = []
  /** Tabel lain yang barisnya sedang dibaca satu per satu oleh fungsi di luar. */
  let rows: string | null = null
  /** Jenis `item` di tiap fungsi daftar yang sedang diurai. */
  const items: ReturnType<typeof oneItem>[] = []
  const peek = () => tokens[index]
  const take = (kind: Token["kind"], ...texts: string[]): string | null => {
    const token = peek()
    if (
      token.kind !== kind ||
      (texts.length > 0 && !texts.includes(token.text))
    )
      return null
    index++
    return token.text
  }
  const close = () => {
    if (!take("symbol", ")")) unexpected("A “)” is missing.")
  }
  const unexpected = (atEnd: string): never => {
    const { kind, text } = peek()
    if (kind === "end") return fail(atEnd)
    if (text === "," || text === ";") {
      return fail(
        "Commas only separate function arguments. Use a dot for decimals, such as 1.5."
      )
    }
    return fail(
      kind === "column"
        ? "A column isn’t connected with an operator such as + or *."
        : `“${text}” doesn’t belong here.`
    )
  }

  const either = (): Node => {
    let left = both()
    while (take("name", "atau", "or")) left = logic(left, both(), true)
    return left
  }
  const both = (): Node => {
    let left = negation()
    while (take("name", "dan", "and")) left = logic(left, negation(), false)
    return left
  }
  const logic = (a: Node, b: Node, or: boolean): Node => {
    for (const node of [a, b]) {
      expectType(node, "checkbox", or ? "“or”" : "“and”")
    }
    return {
      type: "checkbox",
      run: (context) =>
        or
          ? Boolean(a.run(context)) || Boolean(b.run(context))
          : Boolean(a.run(context)) && Boolean(b.run(context)),
    }
  }
  const negation = (): Node => {
    if (!take("name", "bukan", "not")) return comparison()
    const node = expectType(negation(), "checkbox", "“not”")
    return { type: "checkbox", run: (context) => !node.run(context) }
  }
  const comparison = (): Node => {
    const first = sum()
    const symbol = take("symbol", ...Object.keys(COMPARISONS))
    if (!symbol) return first
    const [a, b] = [first, sum()].map((n) =>
      n.type === "list" ? asText(n) : n
    )
    const type = typeOfBoth(a, b)
    if (!accepts(a, type) || !accepts(b, type)) {
      fail(`Can’t compare ${TYPE_NAMES[a.type]} with ${TYPE_NAMES[b.type]}.`)
    }
    const test = COMPARISONS[symbol]
    return {
      type: "checkbox",
      run: (context) => {
        // Tulisan kosong sama dengan belum diisi.
        const [left, right] = [a.run(context), b.run(context)].map((value) =>
          value === "" ? null : value
        )
        if (left === null || right === null) {
          const equal = left === right
          return symbol === "!=" || symbol === "<>"
            ? !equal
            : (symbol === "=" || symbol === "==") && equal
        }
        return test(compareValues(left, right, type))
      },
    }
  }
  const sum = (): Node => {
    let left = product()
    for (;;) {
      const symbol = take("symbol", "+", "-")
      if (!symbol) return left
      left = symbol === "+" ? add(left, product()) : subtract(left, product())
    }
  }
  const isText = (node: Node) => node.type === "text" || node.type === "list"
  const add = (a: Node, b: Node): Node => {
    if (isText(a) || isText(b)) {
      const [left, right] = [asText(a), asText(b)]
      return {
        type: "text",
        run: (context) => `${left.run(context)}${right.run(context)}`,
      }
    }
    if (a.type === "date") return addDays([a, b], "+")
    if (b.type === "date") return addDays([b, a], "+")
    const add = plain(
      ["number", "number"],
      "number",
      (x: number, y: number) => x + y
    )
    // Tahun depan masih tahun, tetapi jumlah dua tahun bukan.
    return { ...add([a, b], "“+”"), year: Boolean(a.year) !== Boolean(b.year) }
  }
  const subtract = (a: Node, b: Node): Node => {
    if (a.type === "date" && b.type === "date") {
      return daysFrom([b, a], "“-”")
    }
    if (a.type === "date") {
      return plain(["date", "number"], "date", (date: string, by: number) =>
        valid(shiftRange(date, -Math.round(by)))
      )([a, b], "“-”")
    }
    const subtract = plain(
      ["number", "number"],
      "number",
      (x: number, y: number) => x - y
    )
    return { ...subtract([a, b], "“-”"), year: a.year && !b.year }
  }
  const arithmetic: Record<string, (x: number, y: number) => number> = {
    "*": (x, y) => x * y,
    "/": (x, y) => x / y,
    "%": (x, y) => x % y,
  }
  const product = (): Node => {
    let left = sign()
    for (;;) {
      const symbol = take("symbol", "*", "/", "%")
      if (!symbol) return left
      left = plain(
        ["number", "number"],
        "number",
        arithmetic[symbol]
      )([left, sign()], `“${symbol}”`)
    }
  }
  const sign = (): Node => {
    if (take("symbol", "+")) return expectType(sign(), "number", "“+”")
    if (!take("symbol", "-")) return power()
    return plain(["number"], "number", (x: number) => -x)([sign()], "“-”")
  }
  const power = (): Node => {
    const base = primary()
    if (!take("symbol", "^")) return base
    return plain(
      ["number", "number"],
      "number",
      Math.pow
    )([base, sign()], "“^”")
  }
  const primary = (): Node => {
    const token = peek()
    const number = take("number")
    if (number !== null) return { type: "number", run: () => Number(number) }
    const text = take("text")
    if (text !== null) {
      return text ? { type: "text", literal: text, run: () => text } : emptyNode
    }
    const column = take("column")
    if (column !== null) {
      const kind = kindOf(column)
      if (column.includes("/")) {
        foreign.push(column)
        return { ...kind, run: ({ list, at }) => list!(column)[at!] }
      }
      own.push(column)
      return { ...kind, run: ({ read }) => read(column) }
    }
    if (take("symbol", "(")) {
      const inside = either()
      close()
      return inside
    }
    const name = take("name")
    if (name === null) return unexpected("The formula isn’t finished.")
    if (!take("symbol", "(")) {
      if (name === "benar" || name === "true") {
        return { type: "checkbox", run: () => true }
      }
      if (name === "salah" || name === "false") {
        return { type: "checkbox", run: () => false }
      }
      if (name === "kosong" || name === "empty") return emptyNode
      if (name === "item" || name === "index") {
        const kind = items.at(-1)
        if (!kind) {
          fail(
            `${name} only works inside map, filter, and other list functions.`
          )
        }
        return name === "item"
          ? { ...kind!, run: ({ item }) => item! }
          : { type: "number", run: ({ index }) => index! }
      }
      return fail(
        byName.has(name)
          ? `Add parentheses after ${token.text}, such as ${name}(…).`
          : `“${name}” isn’t recognized. Write columns in square brackets, such as [${name}].`
      )
    }
    const info = byName.get(name)
    if (!info) return fail(`There’s no ${name}(…) function.`)
    const start = index
    let args = argumentsOf(info, name)
    /** Fungsinya selalu membaca semua isiannya di baris yang sama. */
    const joint = info.gather && !info.build
    if (joint) {
      // Tabelnya baru diketahui setelah semua isiannya diurai.
      const [table] = args.flatMap((a) => [...a.foreign, ...a.whole])
      if (table && args.some((a) => readsWhole(a, tableOf(table)))) {
        index = start
        args = argumentsOf(info, name, tableOf(table))
      }
    }
    const [least, most] = info.count
    if (args.length < least || args.length > most) {
      return fail(`Use ${name} as ${name}(${info.usage}).`)
    }
    own.push(...args.flatMap((arg) => arg.own))
    if (joint) return info.gather!(args, name)
    const perRow = args.map((arg) => isPerRow(info, arg))
    for (const [i, arg] of args.entries()) {
      if (!perRow[i] && info.single?.includes(arg.node.type)) {
        whole.push(...arg.foreign)
      }
      whole.push(...arg.whole)
    }
    if (info.items) {
      if (!perRow[0]) return info.items(args, name)
      foreign.push(...args.flatMap((arg) => arg.foreign))
      return info.items(
        args.map((arg) => ({ ...arg, foreign: [], perRow: true })),
        name
      )
    }
    if (info.lists) {
      for (const [i, arg] of args.entries()) {
        if (i >= info.lists || arg.foreign.length === 0 || perRow[i]) continue
        args[i] = { ...arg, node: asList(arg, name), foreign: [] }
      }
    }
    const reading = args.flatMap((arg) => arg.foreign)
    // Yang sebagian per baris tetap dikumpulkan, seperti kolom biasa.
    const complete = args.every((a, i) => perRow[i] || a.foreign.length === 0)
    if (info.gather && !complete) return info.gather(args, name)
    foreign.push(...reading)
    return info.build!(
      args.map((arg) => arg.node),
      name
    )
  }
  const readsWhole = (arg: Argument, table: string) =>
    arg.whole.some((reference) => tableOf(reference) === table)
  const isPerRow = ({ single }: FunctionInfo, { node, foreign }: Argument) =>
    rows !== null &&
    foreign.length > 0 &&
    foreign.every((reference) => tableOf(reference) === rows) &&
    Boolean(single?.includes(node.type))

  /** Isian fungsi. `table` adalah tabel yang dibacanya baris demi baris. */
  const argumentsOf = (
    info: FunctionInfo,
    name: string,
    table: string | null = null
  ): Argument[] => {
    const args: Argument[] = []
    if (take("symbol", ")")) return args
    do {
      if (info.items && args.length === 1) {
        const [first] = args
        const list = first.foreign.length > 0 ? first.node : asList(first, name)
        items.push(oneItem(list))
        const visits = first.foreign.length > 0 && !isPerRow(info, first)
        args.push(argument(visits ? tableOf(first.foreign[0]) : rows))
        items.pop()
      } else if (info.gather && !info.build) args.push(argument(table))
      else {
        const { lists = info.gather || info.items ? 50 : 0 } = info
        args.push(argument(rows, args.length < lists))
      }
    } while (take("symbol", ",", ";"))
    close()
    return args
  }
  const argument = (within: string | null, collects = false): Argument => {
    const start = index
    const parse = (table: string | null): Argument => {
      const outside = { own, foreign, whole, rows }
      own = []
      foreign = []
      whole = []
      rows = table
      const inside = { node: either(), own, foreign, whole }
      ;({ own, foreign, whole, rows } = outside)
      return inside
    }
    const found = parse(within)
    // Yang dikumpulkan dari tabel lain juga dibaca baris demi baris.
    const [first] = collects ? found.foreign : []
    if (!first || !readsWhole(found, tableOf(first))) return found
    index = start
    return parse(tableOf(first))
  }

  if (peek().kind === "end") fail("The formula is empty.")
  const root = either()
  if (peek().kind !== "end") unexpected("")
  if (foreign.length > 0) {
    fail(
      "A column from another table has many values. Put it inside a function, such as sum(…), sumif(…), or lookup(…)."
    )
  }
  const result =
    root.type === "list" || root.type === "empty" ? asText(root) : root
  return {
    type: result.type as Formula["type"],
    ...(result.year && { format: { style: "year" } }),
    run: (context) => {
      let value: Value
      try {
        // Daftar sudah menjadi teks.
        value = result.run(context) as Value
      } catch (error) {
        // Tanggal yang terlalu jauh tidak bisa ditulis.
        if (error instanceof RangeError) return null
        throw error
      }
      if (value === "") return null
      return typeof value === "number" && !Number.isFinite(value) ? null : value
    },
  }
}

// ── Nama kolom di dalam rumus ────────────────────────────────────────────────
// Disimpan sebagai {ID} supaya kolomnya bisa berganti nama, ditulis dan dibaca
// sebagai [Nama]. Kolom di tabel lain {ID tabel/ID} dan [Tabel.Nama].

export type FormulaTable = { id: string; name: string; columns: Column[] }

const REFERENCES =
  /"(?:[^"\\]|\\.)*"|“[^”]*”|\[((?:[^\]\\]|\\.)*)\]|\{([^}]*)\}/gs
/** Seperti di atas, juga nama tanpa kurung yang bukan pemanggilan fungsi. */
const NAMES = new RegExp(
  `${REFERENCES.source}|(?<![\\p{L}\\p{N}_])([\\p{L}_][\\p{L}\\p{N}_]*(?:\\.[\\p{L}_][\\p{L}\\p{N}_]*)*)(?![\\p{L}\\p{N}_]|\\s*\\()`,
  "gsu"
)
/** Punya arti sendiri; kolom bernama sama tetap memerlukan kurung. */
const RESERVED = new Set(
  "and or not true false empty item index dan atau bukan benar salah kosong".split(
    " "
  )
)

function naming() {
  const used: { name: string }[] = []
  return (wanted: string) => {
    const name = uniqueName(wanted.trim() || "Untitled", used)
    used.push({ name })
    return name
  }
}

/** Tabel dengan namanya di rumus, juga bila ada yang bernama sama. */
export function namedTables(tables: FormulaTable[]): FormulaTable[] {
  const label = naming()
  return tables.map((table) => ({ ...table, name: label(table.name) }))
}

/** Nama tiap kolom di rumus. Yang kembar diberi nomor supaya tidak tertukar. */
export function columnLabels(
  columns: Column[],
  tables: FormulaTable[] = []
): Map<string, string> {
  const label = naming()
  const labels = new Map(columns.map((c) => [c.id, label(c.name)]))
  for (const table of namedTables(tables)) {
    const prefix = table.name
    for (const [id, name] of columnLabels(table.columns)) {
      labels.set(`${table.id}/${id}`, label(`${prefix}.${name}`))
    }
  }
  return labels
}

/** Rumus yang sama dengan ID tabel lain yang diganti. */
export const moveFormula = (formula: string, table: (id: string) => string) =>
  formula.replace(/\{([^{}/]+)\//g, (_, id: string) => `{${table(id)}/`)

export const columnReference = (label: string) =>
  `[${label.replace(/[\\\]]/g, "\\$&")}]`

export function toEditable(
  formula: string,
  labels: Map<string, string>
): string {
  return formula.replace(REFERENCES, (match, _name, id?: string) =>
    id === undefined
      ? match
      : columnReference(labels.get(id) ?? "deleted column")
  )
}

/** Melempar FormulaError bila ada nama kolom yang tidak dikenal. */
export function toStored(text: string, labels: Map<string, string>): string {
  const ids = new Map([...labels].map(([id, name]) => [lower(name), id]))
  return text.trim().replace(NAMES, (match, name?: string, _id?, bare?) => {
    if (bare !== undefined && !RESERVED.has(lower(bare))) {
      const id = ids.get(lower(bare))
      return id ? `{${id}}` : match
    }
    if (name === undefined) return match
    const label = name.replace(/\\(.)/gs, "$1").trim()
    const id = ids.get(lower(label))
    return id ? `{${id}}` : fail(`There’s no “${label}” column.`)
  })
}
