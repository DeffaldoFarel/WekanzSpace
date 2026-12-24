import {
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
import {
  formatValue,
  parseNumber,
  uniqueName,
  type Column,
  type Value,
} from "./table"

// Bahasa rumus kecil. Jenis tiap bagian diperiksa saat rumusnya ditulis, jadi
// kesalahan ketahuan sebelum disimpan dan hasilnya selalu satu jenis.

export type FormulaType =
  "number" | "text" | "date" | "checkbox" | "list" | "empty"

const TYPE_NAMES: Record<FormulaType, string> = {
  number: "angka",
  text: "teks",
  date: "tanggal",
  checkbox: "ya/tidak",
  list: "daftar",
  empty: "kosong",
}

export class FormulaError extends Error {}
const fail = (message: string): never => {
  throw new FormulaError(message)
}

type Context = { read: (column: string) => Value; today: string }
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
  if (typeof value === "boolean") return value ? "Ya" : "Tidak"
  if (typeof value === "number") return formatValue(numberColumn, value)
  return type === "date" ? formatRange(value) : value
}
const asText = (node: Node): Node => ({
  type: "text",
  run: (context) => toText(node.run(context), node.type),
})

const lower = (value: Value) => String(value).toLocaleLowerCase("id")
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
    const last = daysBetween(`${month}-01`, `${shiftMonth(month, 1)}-01`)
    const day = Math.min(Number(moment.slice(8, 10)), last)
    return `${month}-${String(day).padStart(2, "0")}${moment.slice(10)}`
  }
  const { start, end } = parseRange(value)!
  return valid(joinRange({ start: move(start), end: end && move(end) }))
}

const collator = new Intl.Collator("id", { numeric: true })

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
    : fail(
        `${where} membutuhkan ${TYPE_NAMES[type]}, bukan ${TYPE_NAMES[node.type]}.`
      )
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
const weekday = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  timeZone: "UTC",
})
const emptyNode: Node = { type: "empty", run: () => null }

type FunctionInfo = {
  /** Nama utama, lalu nama lain yang juga diterima. */
  names: string[]
  /** Isian untuk ditampilkan di bantuan. */
  usage: string
  help: string
  count: [number, number]
  build: Build
}

export const FUNCTIONS: FunctionInfo[] = [
  {
    names: ["jika", "if"],
    usage: "syarat, bila ya, bila tidak",
    help: "Pilih hasil menurut syarat",
    count: [2, 3],
    build: ([condition, yes, no = emptyNode]) => {
      expectType(condition, "checkbox", "Syarat jika")
      const [a, b] = unify(yes, no)
      return {
        type: typeOfBoth(a, b),
        run: (context) => (condition.run(context) ? a : b).run(context),
      }
    },
  },
  {
    names: ["jikakosong", "ifempty"],
    usage: "nilai, pengganti",
    help: "Pengganti bila nilainya kosong",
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
    names: ["kosong", "empty"],
    usage: "nilai",
    help: "Ya bila belum diisi",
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
    names: ["bulatkan", "round"],
    usage: "angka, desimal",
    help: "Bulatkan ke sekian desimal",
    count: [1, 2],
    build: plain(["number", "number"], "number", round),
  },
  {
    names: ["bulatatas", "ceil"],
    usage: "angka",
    help: "Bulatkan ke atas",
    count: [1, 1],
    build: plain(["number"], "number", Math.ceil),
  },
  {
    names: ["bulatbawah", "floor"],
    usage: "angka",
    help: "Bulatkan ke bawah",
    count: [1, 1],
    build: plain(["number"], "number", Math.floor),
  },
  {
    names: ["mutlak", "abs"],
    usage: "angka",
    help: "Buang tanda minusnya",
    count: [1, 1],
    build: plain(["number"], "number", Math.abs),
  },
  {
    names: ["total", "sum"],
    usage: "angka, …",
    help: "Jumlahkan; yang kosong dilewati",
    count: [1, 50],
    build: over((numbers) => numbers.reduce((a, b) => a + b, 0)),
  },
  {
    names: ["rata", "average"],
    usage: "angka, …",
    help: "Rata-rata; yang kosong dilewati",
    count: [1, 50],
    build: over((n) => n.reduce((a, b) => a + b, 0) / n.length),
  },
  {
    names: ["terkecil", "min"],
    usage: "angka, …",
    help: "Angka terkecil",
    count: [1, 50],
    build: over((numbers) => Math.min(...numbers)),
  },
  {
    names: ["terbesar", "max"],
    usage: "angka, …",
    help: "Angka terbesar",
    count: [1, 50],
    build: over((numbers) => Math.max(...numbers)),
  },
  {
    names: ["hariini", "today"],
    usage: "",
    help: "Tanggal hari ini",
    count: [0, 0],
    build: () => ({ type: "date", run: ({ today }) => today }),
  },
  {
    names: ["tanggal", "date"],
    usage: "teks",
    help: 'Tanggal dari tulisan, misalnya "24/12/2026"',
    count: [1, 1],
    build: plain(["text"], "date", readRange),
  },
  {
    names: ["selisihhari", "days"],
    usage: "dari, sampai",
    help: "Banyaknya hari di antaranya",
    count: [2, 2],
    build: plain(["date", "date"], "number", (from: string, to: string) =>
      daysBetween(dayOf(startOf(from)), dayOf(startOf(to)))
    ),
  },
  {
    names: ["tambahhari", "adddays"],
    usage: "tanggal, hari",
    help: "Geser sekian hari",
    count: [2, 2],
    build: plain(["date", "number"], "date", (date: string, by: number) =>
      valid(shiftRange(date, Math.round(by)))
    ),
  },
  {
    names: ["tambahbulan", "addmonths"],
    usage: "tanggal, bulan",
    help: "Geser sekian bulan",
    count: [2, 2],
    build: plain(["date", "number"], "date", (date: string, by: number) =>
      addMonths(date, Math.round(by))
    ),
  },
  {
    names: ["mulai", "start"],
    usage: "tanggal",
    help: "Awal rentang",
    count: [1, 1],
    build: plain(["date"], "date", startOf),
  },
  {
    names: ["selesai", "end"],
    usage: "tanggal",
    help: "Akhir rentang",
    count: [1, 1],
    build: plain(["date"], "date", endOf),
  },
  {
    names: ["hari", "day"],
    usage: "tanggal",
    help: "Tanggalnya, 1 sampai 31",
    count: [1, 1],
    build: plain(["date"], "number", (d) => Number(startOf(d).slice(8, 10))),
  },
  {
    names: ["bulan", "month"],
    usage: "tanggal",
    help: "Bulannya, 1 sampai 12",
    count: [1, 1],
    build: plain(["date"], "number", (d) => Number(startOf(d).slice(5, 7))),
  },
  {
    names: ["tahun", "year"],
    usage: "tanggal",
    help: "Tahunnya",
    count: [1, 1],
    build: plain(["date"], "number", (d) => Number(startOf(d).slice(0, 4))),
  },
  {
    names: ["namahari", "weekday"],
    usage: "tanggal",
    help: "Senin sampai Minggu",
    count: [1, 1],
    build: plain(["date"], "text", (d) =>
      weekday.format(new Date(`${dayOf(startOf(d))}T00:00:00Z`))
    ),
  },
  {
    names: ["berisi", "contains"],
    usage: "teks atau daftar, dicari",
    help: "Ya bila memuat tulisan itu",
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
    names: ["banyak", "count"],
    usage: "daftar",
    help: "Banyaknya pilihan atau relasi",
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
  },
  {
    names: ["teks", "text"],
    usage: "nilai",
    help: "Ubah menjadi teks",
    count: [1, 1],
    build: ([value]) => asText(value),
  },
  {
    names: ["angka", "number"],
    usage: "teks",
    help: "Ubah menjadi angka; ya berarti 1",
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
    names: ["panjang", "length"],
    usage: "teks",
    help: "Banyaknya huruf",
    count: [1, 1],
    build: plain(["text"], "number", (text: string) => [...text].length),
  },
  {
    names: ["hurufbesar", "upper"],
    usage: "teks",
    help: "HURUF BESAR",
    count: [1, 1],
    build: plain(["text"], "text", (t: string) => t.toLocaleUpperCase("id")),
  },
  {
    names: ["hurufkecil", "lower"],
    usage: "teks",
    help: "huruf kecil",
    count: [1, 1],
    build: plain(["text"], "text", lower),
  },
  {
    names: ["ganti", "replace"],
    usage: "teks, dicari, pengganti",
    help: "Ganti sebagian tulisan",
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
          ? "Tanda kutipnya belum ditutup."
          : `“${[...rest][0]}” tidak dikenal di sini.`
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
 * FormulaError bila kolomnya tidak bisa dipakai.
 */
export function compile(
  source: string,
  typeOf: (column: string) => FormulaType
): Formula {
  const tokens = tokenize(source)
  let index = 0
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
    if (!take("symbol", ")")) unexpected("Tanda “)” belum ada.")
  }
  const unexpected = (atEnd: string): never => {
    const { kind, text } = peek()
    if (kind === "end") return fail(atEnd)
    if (text === "," || text === ";") {
      return fail(
        "Koma hanya memisahkan isian fungsi. Untuk desimal pakai titik, misalnya 1.5."
      )
    }
    return fail(
      kind === "column"
        ? "Ada kolom yang belum dihubungkan dengan tanda seperti + atau *."
        : `“${text}” tidak pada tempatnya.`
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
      expectType(node, "checkbox", or ? "“atau”" : "“dan”")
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
    const node = expectType(negation(), "checkbox", "“bukan”")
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
      fail(
        `Tidak bisa membandingkan ${TYPE_NAMES[a.type]} dengan ${TYPE_NAMES[b.type]}.`
      )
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
    if (a.type === "date") return byName.get("tambahhari")!.build([a, b], "+")
    if (b.type === "date") return byName.get("tambahhari")!.build([b, a], "+")
    return plain(
      ["number", "number"],
      "number",
      (x: number, y: number) => x + y
    )([a, b], "“+”")
  }
  const subtract = (a: Node, b: Node): Node => {
    if (a.type === "date" && b.type === "date") {
      return byName.get("selisihhari")!.build([b, a], "“-”")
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
      return { type: typeOf(column), run: ({ read }) => read(column) }
    }
    if (take("symbol", "(")) {
      const inside = either()
      close()
      return inside
    }
    const name = take("name")
    if (name === null) return unexpected("Rumusnya belum selesai.")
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
          ? `Tulis kurung setelah ${token.text}, misalnya ${name}(…).`
          : `“${name}” tidak dikenal. Kolom ditulis dengan kurung siku, misalnya [${name}].`
      )
    }
    const info = byName.get(name)
    if (!info) return fail(`Fungsi ${name}(…) tidak ada.`)
    const args: Node[] = []
    if (!take("symbol", ")")) {
      do args.push(either())
      while (take("symbol", ",", ";"))
      close()
    }
    const [least, most] = info.count
    if (args.length < least || args.length > most) {
      return fail(`Isian ${name} adalah ${name}(${info.usage}).`)
    }
    return info.build(args, name)
  }

  if (peek().kind === "end") fail("Rumusnya masih kosong.")
  const root = either()
  if (peek().kind !== "end") unexpected("")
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
// sebagai [Nama].

const REFERENCES =
  /"(?:[^"\\]|\\.)*"|“[^”]*”|\[((?:[^\]\\]|\\.)*)\]|\{([^}]*)\}/gs

/** Nama tiap kolom di rumus. Yang kembar diberi nomor supaya tidak tertukar. */
export function columnLabels(columns: Column[]): Map<string, string> {
  const used: { name: string }[] = []
  return new Map(
    columns.map((column) => {
      const name = uniqueName(column.name.trim() || "Tanpa nama", used)
      used.push({ name })
      return [column.id, name]
    })
  )
}

export const columnReference = (label: string) =>
  `[${label.replace(/[\\\]]/g, "\\$&")}]`

export function toEditable(formula: string, columns: Column[]): string {
  const labels = columnLabels(columns)
  return formula.replace(REFERENCES, (match, _name, id?: string) =>
    id === undefined
      ? match
      : columnReference(labels.get(id) ?? "kolom yang sudah dihapus")
  )
}

/** Melempar FormulaError bila ada nama kolom yang tidak dikenal. */
export function toStored(text: string, columns: Column[]): string {
  const ids = new Map(
    [...columnLabels(columns)].map(([id, name]) => [lower(name), id])
  )
  return text.trim().replace(REFERENCES, (match, name?: string) => {
    if (name === undefined) return match
    const label = name.replace(/\\(.)/gs, "$1").trim()
    const id = ids.get(lower(label))
    return id ? `{${id}}` : fail(`Kolom “${label}” tidak ada.`)
  })
}
