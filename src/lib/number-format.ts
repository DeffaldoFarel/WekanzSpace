// Cara sebuah angka ditulis dan dibaca. Yang disimpan selalu angka biasa:
// persen dan kemajuan 0–100, durasi dalam menit.

export type NumberFormat = {
  /** "average" dan "year" dari hitungannya, tidak bisa dipilih pengguna. */
  style:
    | "currency"
    | "percent"
    | "progress"
    | "rating"
    | "duration"
    | "average"
    | "year"
  /** Kode tiga huruf, misalnya "IDR". */
  currency?: string
  /** Bintang terbanyak. */
  max?: number
}

export const CURRENCIES: [code: string, name: string][] = [
  ["IDR", "Indonesian rupiah"],
  ["USD", "US dollar"],
  ["EUR", "Euro"],
  ["GBP", "British pound"],
  ["JPY", "Japanese yen"],
  ["SGD", "Singapore dollar"],
  ["MYR", "Malaysian ringgit"],
  ["AUD", "Australian dollar"],
  ["CNY", "Chinese yuan"],
  ["KRW", "South Korean won"],
  ["INR", "Indian rupee"],
  ["THB", "Thai baht"],
  ["PHP", "Philippine peso"],
  ["VND", "Vietnamese dong"],
  ["HKD", "Hong Kong dollar"],
  ["SAR", "Saudi riyal"],
  ["CHF", "Swiss franc"],
  ["CAD", "Canadian dollar"],
]
export const DEFAULT_CURRENCY = "USD"
export const RATINGS = [3, 5, 10]
export const maxRating = (format: NumberFormat) => format.max ?? 5

const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 10 })
const digits = (most: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: most })
const oneDigit = digits(1)
const twoDigits = digits(2)
const ungrouped = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  useGrouping: false,
})
const twoSignificant = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 2,
})

const moneyFormats = new Map<string, Intl.NumberFormat>()
function money(value: number, currency: string) {
  // Sen hanya ditulis bila ada: "Rp 15,000", tetapi "$2.50".
  const whole = Number.isInteger(Math.round(value * 100) / 100)
  const key = `${currency}${whole}`
  let format = moneyFormats.get(key)
  if (!format) {
    format = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    })
    moneyFormats.set(key, format)
  }
  return format.format(value)
}

/** Jam, menit, dan detik dari sekian menit. */
function durationParts(minutes: number) {
  const seconds = Math.round(Math.abs(minutes) * 60)
  return {
    sign: minutes < 0 && seconds > 0 ? "-" : "",
    hours: Math.floor(seconds / 3600),
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  }
}

function duration(value: number) {
  const { sign, hours, minutes, seconds } = durationParts(value)
  const parts = [
    hours && `${plain.format(hours)}h`,
    minutes && `${minutes}m`,
    seconds && `${seconds}s`,
  ].filter(Boolean)
  return sign + (parts.join(" ") || "0m")
}

/** "1:30", atau "1:30:15" bila ada detiknya. Dibaca Excel sebagai waktu. */
function clock(value: number) {
  const { sign, hours, minutes, seconds } = durationParts(value)
  const two = (n: number) => String(n).padStart(2, "0")
  return `${sign}${hours}:${two(minutes)}${seconds ? `:${two(seconds)}` : ""}`
}

/** Angka seperti yang tampil di layar. */
export function formatNumber(value: number, format?: NumberFormat): string {
  switch (format?.style) {
    case "currency":
      return money(value, format.currency ?? DEFAULT_CURRENCY)
    case "percent":
      return `${twoDigits.format(value)}%`
    case "progress":
      return `${oneDigit.format(value)}%`
    case "duration":
      return duration(value)
    case "average":
      // Yang sangat kecil tidak boleh tampil sebagai nol.
      return (Math.abs(value) < 1 ? twoSignificant : twoDigits).format(value)
    case "year":
      return ungrouped.format(value)
    case "rating": {
      const max = maxRating(format)
      const stars = Math.max(0, Math.min(max, Math.round(value)))
      return "★".repeat(stars) + "☆".repeat(max - stars)
    }
    default:
      return plain.format(value)
  }
}

/** Angka sebagai teks yang bisa dibaca program lain, tanpa pemisah ribuan. */
export function plainNumber(value: number, format?: NumberFormat): string {
  switch (format?.style) {
    case "percent":
      return `${value}%`
    case "progress":
      return `${Math.round(value * 10) / 10}%`
    case "duration":
      return clock(value)
    default:
      return String(value)
  }
}

/** Teks awal di kotak isian; `readNumber` membacanya kembali persis sama. */
export const editNumber = (value: number, format?: NumberFormat): string =>
  format?.style === "duration" && Number.isInteger(value)
    ? clock(value)
    : String(value)

/**
 * Angka gaya Inggris: titik untuk desimal, koma untuk ribuan. "1,500" berarti
 * seribu lima ratus, sedangkan "1,5" bukan angka.
 * Mengembalikan undefined bila bukan angka.
 */
export function parseNumber(text: string): number | undefined {
  let clean = text.replace(/\s/g, "")
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(clean)) {
    clean = clean.replaceAll(",", "")
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(clean)) return undefined
  const number = Number(clean)
  return Number.isFinite(number) ? number : undefined
}

function parseMoney(text: string): number | undefined {
  // Lambang mata uangnya boleh di depan atau di belakang.
  const [, minus, amount] =
    text
      .replace(/\s/g, "")
      .match(/^([+-]?)[^\d.,+-]*\.?([+-]?[\d.,]+)[^\d.,]*$/) ?? []
  if (!amount) return undefined
  // "15.000" dan "1.250,50": tidak ada uang yang ditulis dengan tiga desimal.
  const european = /^[+-]?[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(amount)
  const number = parseNumber(
    european ? amount.replaceAll(".", "").replace(",", ".") : amount
  )
  return minus === "-" && number !== undefined ? -number : number
}

const UNITS: Record<string, number> = { d: 1440, h: 60, m: 1, s: 1 / 60 }

function parseDuration(text: string): number | undefined {
  const clean = text.trim().toLowerCase()
  const time = clean.match(/^(-?)(\d+):([0-5]?\d)(?::([0-5]?\d))?$/)
  if (time) {
    const [, minus, hours, minutes, seconds = "0"] = time
    const total = Number(hours) * 60 + Number(minutes) + Number(seconds) / 60
    return minus ? -total : total
  }
  const part =
    /(\d+(?:\.\d+)?)\s*(d|h|m|s)(?:ays?|(?:ou)?rs?|in(?:ute)?s?|ec(?:ond)?s?)?\s*/y
  const [, minus, rest] = clean.match(/^(-?)\s*(.*)$/s)!
  let total = 0
  part.lastIndex = 0
  while (part.lastIndex < rest.length) {
    const match = part.exec(rest)
    // Tanpa satuan berarti menit.
    if (!match) return parseNumber(text)
    total += Number(match[1]) * UNITS[match[2]]
  }
  return rest ? (minus ? -total : total) : undefined
}

/** Ketikan pengguna, atau undefined bila bukan angka untuk format ini. */
export function readNumber(
  text: string,
  format?: NumberFormat
): number | undefined {
  switch (format?.style) {
    case "currency":
      return parseMoney(text)
    case "percent":
    case "progress":
      return parseNumber(text.replace(/%\s*$/, ""))
    case "duration":
      return parseDuration(text)
    case "rating": {
      const stars = text.trim().match(/^(★*)☆*$/)
      const number = stars?.[0] ? stars[1].length : parseNumber(text)
      if (number === undefined) return undefined
      return Math.max(0, Math.min(maxRating(format), Math.round(number)))
    }
    default:
      return parseNumber(text)
  }
}
