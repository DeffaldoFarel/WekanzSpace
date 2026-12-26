import type { OptionColor } from "./table"

// Cara sebuah angka ditulis dan dibaca. Yang disimpan selalu angka biasa:
// persen dan kemajuan 0–100, durasi dalam menit.

export type NumberFormat = {
  /** "average" dan "year" dari hitungannya, tidak bisa dipilih pengguna. */
  style:
    | "plain"
    | "currency"
    | "percent"
    | "progress"
    | "slider"
    | "rating"
    | "duration"
    | "average"
    | "year"
  /** Kode tiga huruf, misalnya "IDR". */
  currency?: string
  /** Letak lambang mata uangnya; kosong berarti di depan angkanya. */
  symbol?: "after" | "code"
  /** Selalu sekian angka di belakang titik; kosong berarti seperlunya. */
  decimals?: number
  /** Tanpa pemisah ribuan. */
  ungrouped?: boolean
  /** Ikon terbanyak, angka saat kemajuannya penuh, atau ujung penggeser. */
  max?: number
  /** Awal dan jarak langkah penggeser. */
  min?: number
  step?: number
  /** Kemajuan sebagai cincin; kosong berarti batang. */
  look?: "ring"
  /** Warna batang, cincin, atau penggeser. */
  color?: OptionColor
  /** Hanya batangnya, tanpa angka. */
  hideNumber?: boolean
  /** Ikon peringkat; kosong berarti bintang. */
  icon?: RatingIcon
  /** Penulisan durasi; kosong berarti "1h 30m". */
  units?: "clock" | "hours" | "days"
  /** Durasi dibulatkan ke satuan ini; kosong berarti sampai detiknya. */
  round?: "minute" | "hour"
}

export const RATING_ICONS = [
  "star",
  "heart",
  "circle",
  "fire",
  "like",
  "smile",
  "bolt",
  "coffee",
] as const
export type RatingIcon = (typeof RATING_ICONS)[number]
/** Ikon yang ada bentuk tulisannya: yang terisi, lalu yang kosong. */
const RATING_TEXTS: Partial<Record<RatingIcon, [string, string]>> = {
  star: ["★", "☆"],
  heart: ["♥", "♡"],
  circle: ["●", "○"],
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
export const MAX_DECIMALS = 6
export const MAX_RATING = 10
export const maxRating = (format: NumberFormat) =>
  Math.max(1, Math.min(MAX_RATING, Math.round(format.max ?? 5)))

/** Ujung dan langkah penggeser; yang tidak masuk akal kembali ke bawaannya. */
export function sliderRange({ min = 0, max = 100, step = 1 }: NumberFormat) {
  return {
    min,
    max: max > min ? max : min + 1,
    step: step > 0 ? step : 1,
  }
}

/** Bagian yang terisi dari sebuah batang, 0–100. */
export function filledPart(value: number, format: NumberFormat): number {
  const { min, max } =
    format.style === "slider"
      ? sliderRange(format)
      : { min: 0, max: fullProgress(format) }
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100))
}
const fullProgress = ({ max }: NumberFormat) => (max && max > 0 ? max : 100)

const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 10 })
const digits = (most: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: most })
const twoDigits = digits(2)
const ungrouped = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  useGrouping: false,
})
const twoSignificant = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 2,
})

const formats = new Map<string, Intl.NumberFormat>()
/** Membuat Intl.NumberFormat mahal, jadi yang sama dipakai lagi. */
function shared(options: Intl.NumberFormatOptions) {
  const key = JSON.stringify(options)
  let format = formats.get(key)
  if (!format) {
    format = new Intl.NumberFormat("en-US", options)
    formats.set(key, format)
  }
  return format
}

type Digits = Pick<NumberFormat, "decimals" | "ungrouped">
/** Pengaturan angkanya, atau `usual` bila desimalnya tidak ditentukan. */
const digitOptions = (
  { decimals, ungrouped }: Digits,
  usual: Intl.NumberFormatOptions
): Intl.NumberFormatOptions => ({
  ...(decimals === undefined
    ? usual
    : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
  ...(ungrouped && { useGrouping: false }),
})
const written = (value: number, format: Digits, most: number) =>
  shared(digitOptions(format, { maximumFractionDigits: most })).format(value)

function money(value: number, format: NumberFormat) {
  const { currency = DEFAULT_CURRENCY, symbol } = format
  // Sen hanya ditulis bila ada: "Rp 15,000", tetapi "$2.50".
  const whole = Number.isInteger(Math.round(value * 100) / 100)
  const parts = shared({
    style: "currency",
    currency,
    currencyDisplay: symbol === "code" ? "code" : "narrowSymbol",
    ...digitOptions(format, {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }),
  })
  if (symbol !== "after") return parts.format(value)
  const split = parts.formatToParts(value)
  const name = split.find(({ type }) => type === "currency")!.value
  const amount = split
    .filter(({ type }) => type !== "currency" && type !== "literal")
    .map((part) => part.value)
    .join("")
  return `${amount} ${name}`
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

function duration(value: number, format: NumberFormat) {
  const { units, round } = format
  if (units === "hours") return `${written(value / 60, format, 2)}h`
  const unit = round === "hour" ? 60 : 1
  const rounded = round ? Math.round(value / unit) * unit : value
  if (units === "clock") return clock(rounded)
  const { sign, hours: all, minutes, seconds } = durationParts(rounded)
  const days = units === "days" ? Math.floor(all / 24) : 0
  const hours = all - days * 24
  const parts = [
    days && `${plain.format(days)}d`,
    hours && `${plain.format(hours)}h`,
    minutes && `${minutes}m`,
    seconds && `${seconds}s`,
  ].filter(Boolean)
  return sign + (parts.join(" ") || (round === "hour" ? "0h" : "0m"))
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
    case "plain":
    case "slider":
      return written(value, format, 10)
    case "currency":
      return money(value, format)
    case "percent":
      return `${written(value, format, 2)}%`
    case "progress":
      return format.max
        ? `${written(value, format, 2)}/${plain.format(format.max)}`
        : `${written(value, format, 1)}%`
    case "duration":
      return duration(value, format)
    case "average":
      // Yang sangat kecil tidak boleh tampil sebagai nol.
      return (Math.abs(value) < 1 ? twoSignificant : twoDigits).format(value)
    case "year":
      return ungrouped.format(value)
    case "rating": {
      const max = maxRating(format)
      const stars = Math.max(0, Math.min(max, Math.round(value)))
      const text = RATING_TEXTS[format.icon ?? "star"]
      if (!text) return `${stars}/${max}`
      return text[0].repeat(stars) + text[1].repeat(max - stars)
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
      return format.max ? String(value) : `${Math.round(value * 10) / 10}%`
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
      return parseNumber(text.replace(/%\s*$/, ""))
    case "progress": {
      if (!format.max) return parseNumber(text.replace(/%\s*$/, ""))
      // "40%" berarti bagian dari angka penuhnya, dan "4/10" sama dengan 4.
      const share = text.match(/^(.*)%\s*$/)
      if (!share) return parseNumber(text.replace(/\/[^/]*$/, ""))
      const part = parseNumber(share[1])
      return part === undefined ? undefined : (part * format.max) / 100
    }
    case "slider": {
      const number = parseNumber(text)
      if (number === undefined) return undefined
      const { min, max } = sliderRange(format)
      return Math.max(min, Math.min(max, number))
    }
    case "duration":
      return parseDuration(text)
    case "rating": {
      const icons = text.trim().match(/^(★*)☆*$|^(♥*)♡*$|^(●*)○*$/)
      const number = icons?.[0]
        ? (icons[1] ?? icons[2] ?? icons[3]).length
        : parseNumber(text.replace(/\/[^/]*$/, ""))
      if (number === undefined) return undefined
      return Math.max(0, Math.min(maxRating(format), Math.round(number)))
    }
    default:
      return parseNumber(text)
  }
}
