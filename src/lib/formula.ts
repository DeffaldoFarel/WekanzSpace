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
import { parseNumber } from "./number-format"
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

type Context = {
  read: (column: string) => Value
  today: string
  /** Isi sebuah kolom ("tabel/kolom") di semua baris tabel itu. */
  list?: (reference: string) => Value[]
  /** Baris tabel lain yang sedang dibaca, sebagai urutannya di `list`. */
  at?: number
  /** Hasil yang sudah dihitung, dipakai bersama oleh semua baris. */
  memo?: Map<object, Map<string, Value>>
}
type Node = { type: FormulaType; run: (context: Context) => Value }
export type Formula = {
  type: "number" | "text" | "date" | "checkbox"
  run: (context: Context) => Value
}

// ── Nilai ────────────────────────────────────────────────────────────────────

const numberColumn: Column = { id: "", name: "", type: "number" }

function toText(value: Value, type: FormulaType): string {
  if (value === null) return ""
  if (Array.isArray(value)) return value.join(", ")
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "number") return formatValue(numberColumn, value)
  return type === "date" ? formatRange(value) : value
}
const asText = (node: Node): Node => ({
  type: "text",
  run: (context) => toText(node.run(context), node.type),
})

const lower = (value: Value) => String(value).toLocaleLowerCase("en")
const startOf = (value: Value) => parseRange(value)!.start
const endOf = (value: Value) => {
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

function compareValues(left: Value, right: Value, type: FormulaType): number {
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

/** Fungsi atas sebanyak apa pun angka; yang kosong dilewati. */
const over =
  (calculate: (numbers: number[]) => number): Build =>
  (args, name) => {
    const nodes = args.map((arg) => expectType(arg, "number", name))
    return {
      type: "number",
      run: (context) => {
        const numbers = nodes
          .map((node) => node.run(context))
          .filter((value) => typeof value === "number")
        return numbers.length > 0 ? calculate(numbers) : null
      },
    }
  }

/** Dua kemungkinan hasil harus sejenis; bila tidak, keduanya menjadi teks. */
function unify(a: Node, b: Node): [Node, Node] {
  if (a.type === b.type || a.type === "empty" || b.type === "empty") {
    return [a, b]
  }
  return [asText(a), asText(b)]
}
const typeOfBoth = (a: Node, b: Node) => (a.type === "empty" ? b.type : a.type)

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

// ── Membaca tabel lain ───────────────────────────────────────────────────────

/** Isian fungsi beserta kolom yang dibacanya, di barisnya dan di tabel lain. */
type Argument = { node: Node; own: string[]; foreign: string[] }

/**
 * Hitung sekali untuk tiap isi kolom `args` di barisnya sendiri. Tanpa ini,
 * semua baris tabel lain dibaca ulang untuk setiap baris.
 */
function remember(args: Argument[], run: Node["run"]): Node["run"] {
  const own = [...new Set(args.flatMap((arg) => arg.own))]
  const node = {}
  return (context) => {
    if (!context.memo) return run(context)
    let results = context.memo.get(node)
    if (!results) context.memo.set(node, (results = new Map()))
    const key = JSON.stringify(own.map(context.read))
    let result = results.get(key)
    if (result === undefined) {
      result = run(context)
      results.set(key, result)
    }
    return result
  }
}

/** Jalankan `visit` di tiap baris tabel yang dibaca, sampai ia menolak. */
function eachRow(args: Argument[], name: string) {
  const references = args.flatMap((arg) => arg.foreign)
  if (references.length === 0) {
    fail(`${name} needs a column from another table, such as [Orders.Total].`)
  }
  if (new Set(references.map((r) => r.split("/")[0])).size > 1) {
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
      const node = expectType(arg.node, "number", name)
      const visit = arg.foreign.length > 0 ? eachRow([arg], name) : undefined
      return (context: Context, add: (value: Value) => void) =>
        visit
          ? visit(context, (row) => add(node.run(row)))
          : add(node.run(context))
    })
    return {
      type: "number",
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
  count: [number, number]
  /** Tidak ada bila fungsinya selalu membaca tabel lain. */
  build?: Build
  /** Dipakai bila isiannya membaca kolom tabel lain. */
  gather?: Gather
}

export const FUNCTIONS: FunctionInfo[] = [
  {
    names: ["if", "jika"],
    usage: "condition, if true, if false",
    help: "Pick a result based on a condition",
    count: [2, 3],
    build: ([condition, yes, no = emptyNode]) => {
      expectType(condition, "checkbox", "The if condition")
      const [a, b] = unify(yes, no)
      return {
        type: typeOfBoth(a, b),
        run: (context) => (condition.run(context) ? a : b).run(context),
      }
    },
  },
  {
    names: ["ifempty", "jikakosong"],
    usage: "value, fallback",
    help: "Fallback when the value is empty",
    count: [2, 2],
    build: ([value, other]) => {
      const [a, b] = unify(value, other)
      return {
        type: typeOfBoth(a, b),
        run: (context) => {
          const result = a.run(context)
          return result === null || result === "" ? b.run(context) : result
        },
      }
    },
  },
  {
    names: ["empty", "kosong"],
    usage: "value",
    help: "True when not filled in",
    count: [1, 1],
    build: ([value]) => ({
      type: "checkbox",
      run: (context) => {
        const result = value.run(context)
        return result === null || result === ""
      },
    }),
  },
  {
    names: ["round", "bulatkan"],
    usage: "number, decimals",
    help: "Round to a number of decimals",
    count: [1, 2],
    build: plain(["number", "number"], "number", round),
  },
  {
    names: ["ceil", "bulatatas"],
    usage: "number",
    help: "Round up",
    count: [1, 1],
    build: plain(["number"], "number", Math.ceil),
  },
  {
    names: ["floor", "bulatbawah"],
    usage: "number",
    help: "Round down",
    count: [1, 1],
    build: plain(["number"], "number", Math.floor),
  },
  {
    names: ["abs", "mutlak"],
    usage: "number",
    help: "Remove the minus sign",
    count: [1, 1],
    build: plain(["number"], "number", Math.abs),
  },
  {
    names: ["sum", "total"],
    usage: "number, …",
    help: "Add up; empty values are skipped",
    count: [1, 50],
    build: over(total),
    gather: overRows(total),
  },
  {
    names: ["average", "rata"],
    usage: "number, …",
    help: "Average; empty values are skipped",
    count: [1, 50],
    build: over(mean),
    gather: overRows(mean),
  },
  {
    names: ["min", "terkecil"],
    usage: "number, …",
    help: "Smallest number",
    count: [1, 50],
    build: over(least),
    gather: overRows(least),
  },
  {
    names: ["max", "terbesar"],
    usage: "number, …",
    help: "Largest number",
    count: [1, 50],
    build: over(most),
    gather: overRows(most),
  },
  {
    names: ["sumif", "totaljika"],
    usage: "number, condition",
    help: "Add up rows of another table, such as sumif([Orders.Total], [Orders.Customer] = [Name])",
    count: [2, 2],
    gather: overMatches(total),
  },
  {
    names: ["averageif", "ratajika"],
    usage: "number, condition",
    help: "Average of matching rows in another table",
    count: [2, 2],
    gather: overMatches(mean),
  },
  {
    names: ["minif", "terkeciljika"],
    usage: "number, condition",
    help: "Smallest of matching rows in another table",
    count: [2, 2],
    gather: overMatches(least),
  },
  {
    names: ["maxif", "terbesarjika"],
    usage: "number, condition",
    help: "Largest of matching rows in another table",
    count: [2, 2],
    gather: overMatches(most),
  },
  {
    names: ["countif", "banyakjika"],
    usage: "condition",
    help: "Number of matching rows in another table",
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
    count: [2, 2],
    gather: (args, name) => {
      const visit = eachRow(args, name)
      const { node } = args[0]
      const condition = conditionOf(args[1], name)
      return {
        type: node.type,
        run: remember(args, (context) => {
          let found: Value = null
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
    count: [0, 0],
    build: () => ({ type: "date", run: ({ today }) => today }),
  },
  {
    names: ["date", "tanggal"],
    usage: "text",
    help: 'A date from text, such as "12/24/2026"',
    count: [1, 1],
    build: plain(["text"], "date", readRange),
  },
  {
    names: ["days", "selisihhari"],
    usage: "from, to",
    help: "Number of days between them",
    count: [2, 2],
    build: daysFrom,
  },
  {
    names: ["adddays", "tambahhari"],
    usage: "date, days",
    help: "Shift by a number of days",
    count: [2, 2],
    build: addDays,
  },
  {
    names: ["addmonths", "tambahbulan"],
    usage: "date, months",
    help: "Shift by a number of months",
    count: [2, 2],
    build: plain(["date", "number"], "date", (date: string, by: number) =>
      addMonths(date, Math.round(by))
    ),
  },
  {
    names: ["start", "mulai"],
    usage: "date",
    help: "Start of the range",
    count: [1, 1],
    build: plain(["date"], "date", startOf),
  },
  {
    names: ["end", "selesai"],
    usage: "date",
    help: "End of the range",
    count: [1, 1],
    build: plain(["date"], "date", endOf),
  },
  {
    names: ["day", "hari"],
    usage: "date",
    help: "Day of the month, 1 to 31",
    count: [1, 1],
    build: plain(["date"], "number", (d) => Number(startOf(d).slice(8, 10))),
  },
  {
    names: ["month", "bulan"],
    usage: "date",
    help: "Month, 1 to 12",
    count: [1, 1],
    build: plain(["date"], "number", (d) => Number(startOf(d).slice(5, 7))),
  },
  {
    names: ["year", "tahun"],
    usage: "date",
    help: "Year",
    count: [1, 1],
    build: plain(["date"], "number", (d) => Number(startOf(d).slice(0, 4))),
  },
  {
    names: ["weekday", "namahari"],
    usage: "date",
    help: "Sunday to Saturday",
    count: [1, 1],
    build: plain(["date"], "text", (d) =>
      weekday.format(new Date(`${dayOf(startOf(d))}T00:00:00Z`))
    ),
  },
  {
    names: ["contains", "berisi"],
    usage: "text or list, search",
    help: "True when it contains that text",
    count: [2, 2],
    build: ([where, what], name) => {
      const text = expectType(what, "text", name)
      if (where.type !== "list") expectType(where, "text", name)
      return {
        type: "checkbox",
        run: (context) => {
          const value = where.run(context)
          const search = lower(text.run(context) ?? "")
          return Array.isArray(value)
            ? value.some((item) => lower(item) === search)
            : lower(value ?? "").includes(search)
        },
      }
    },
  },
  {
    names: ["count", "banyak"],
    usage: "list",
    help: "Number of options or relations, or of filled rows in another table",
    count: [1, 1],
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
            if (value !== null && value !== "" && value !== false) count++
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
    count: [1, 1],
    build: ([value]) => asText(value),
  },
  {
    names: ["number", "angka"],
    usage: "text",
    help: "Convert to a number; true is 1",
    count: [1, 1],
    build: ([value], name) => {
      if (value.type === "checkbox" || value.type === "number") {
        return { type: "number", run: (context) => Number(value.run(context)) }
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
    count: [1, 1],
    build: plain(["text"], "number", (text: string) => [...text].length),
  },
  {
    names: ["upper", "hurufbesar"],
    usage: "text",
    help: "UPPERCASE",
    count: [1, 1],
    build: plain(["text"], "text", (t: string) => t.toLocaleUpperCase("en")),
  },
  {
    names: ["lower", "hurufkecil"],
    usage: "text",
    help: "lowercase",
    count: [1, 1],
    build: plain(["text"], "text", lower),
  },
  {
    names: ["replace", "ganti"],
    usage: "text, search, replacement",
    help: "Replace part of the text",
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
      tokens.push({ kind: "text", text: quoted.replace(/\\(.)/gs, "$1") })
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
 * Rumus siap hitung. `typeOf` memberi jenis sebuah kolom, atau melempar
 * FormulaError bila kolomnya tidak bisa dipakai. Kolom di tabel lain ditulis
 * "tabel/kolom".
 */
export function compile(
  source: string,
  typeOf: (column: string) => FormulaType
): Formula {
  const tokens = tokenize(source)
  let index = 0
  /** Kolom yang dibaca oleh bagian yang sedang diurai. */
  let own: string[] = []
  let foreign: string[] = []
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
    return plain(
      ["number", "number"],
      "number",
      (x: number, y: number) => x + y
    )([a, b], "“+”")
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
    return plain(
      ["number", "number"],
      "number",
      (x: number, y: number) => x - y
    )([a, b], "“-”")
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
      return text ? { type: "text", run: () => text } : emptyNode
    }
    const column = take("column")
    if (column !== null) {
      const type = typeOf(column)
      if (column.includes("/")) {
        foreign.push(column)
        return { type, run: ({ list, at }) => list!(column)[at!] }
      }
      own.push(column)
      return { type, run: ({ read }) => read(column) }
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
      return fail(
        byName.has(name)
          ? `Add parentheses after ${token.text}, such as ${name}(…).`
          : `“${name}” isn’t recognized. Write columns in square brackets, such as [${name}].`
      )
    }
    const info = byName.get(name)
    if (!info) return fail(`There’s no ${name}(…) function.`)
    const args: Argument[] = []
    if (!take("symbol", ")")) {
      do args.push(argument())
      while (take("symbol", ",", ";"))
      close()
    }
    const [least, most] = info.count
    if (args.length < least || args.length > most) {
      return fail(`Use ${name} as ${name}(${info.usage}).`)
    }
    own.push(...args.flatMap((arg) => arg.own))
    const reading = args.flatMap((arg) => arg.foreign)
    if (info.gather && (reading.length > 0 || !info.build)) {
      return info.gather(args, name)
    }
    foreign.push(...reading)
    return info.build!(
      args.map((arg) => arg.node),
      name
    )
  }
  const argument = (): Argument => {
    const outside = { own, foreign }
    own = []
    foreign = []
    const inside = { node: either(), own, foreign }
    ;({ own, foreign } = outside)
    return inside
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
    run: (context) => {
      let value: Value
      try {
        value = result.run(context)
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

/** Nama tiap kolom di rumus. Yang kembar diberi nomor supaya tidak tertukar. */
export function columnLabels(
  columns: Column[],
  tables: FormulaTable[] = []
): Map<string, string> {
  const naming = () => {
    const used: { name: string }[] = []
    return (wanted: string) => {
      const name = uniqueName(wanted.trim() || "Untitled", used)
      used.push({ name })
      return name
    }
  }
  const label = naming()
  const labels = new Map(columns.map((c) => [c.id, label(c.name)]))
  const tableName = naming()
  for (const table of tables) {
    const prefix = tableName(table.name)
    for (const [id, name] of columnLabels(table.columns)) {
      labels.set(`${table.id}/${id}`, label(`${prefix}.${name}`))
    }
  }
  return labels
}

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
  return text.trim().replace(REFERENCES, (match, name?: string) => {
    if (name === undefined) return match
    const label = name.replace(/\\(.)/gs, "$1").trim()
    const id = ids.get(lower(label))
    return id ? `{${id}}` : fail(`There’s no “${label}” column.`)
  })
}
