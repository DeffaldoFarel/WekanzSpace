import { expect, test } from "vitest"
import {
  editNumber,
  formatNumber,
  plainNumber,
  readNumber,
  type NumberFormat,
} from "./number-format"

const rupiah: NumberFormat = { style: "currency", currency: "IDR" }
const dollar: NumberFormat = { style: "currency", currency: "USD" }
const percent: NumberFormat = { style: "percent" }
const duration: NumberFormat = { style: "duration" }
const rating: NumberFormat = { style: "rating", max: 5 }

/** Spasi tak terputus dari Intl disamakan dengan spasi biasa. */
const shown = (value: number, format?: NumberFormat) =>
  formatNumber(value, format).replace(/\s/g, " ")

test("angka ditampilkan menurut formatnya", () => {
  expect(shown(1234.5)).toBe("1,234.5")
  expect(shown(15000, rupiah)).toBe("Rp 15,000")
  expect(shown(-15000, rupiah)).toBe("-Rp 15,000")
  expect(shown(2.5, dollar)).toBe("$2.50")
  expect(shown(2, dollar)).toBe("$2")
  expect(shown(12.345, percent)).toBe("12.35%")
  expect(shown(200 / 3, { style: "progress" })).toBe("66.7%")
  expect(shown(90, duration)).toBe("1h 30m")
  expect(shown(-0.5, duration)).toBe("-30s")
  expect(shown(0, duration)).toBe("0m")
  expect(shown(3, rating)).toBe("★★★☆☆")
})

test("uang dibaca dengan gaya Inggris maupun Indonesia", () => {
  const read = (text: string) => readNumber(text, rupiah)
  expect(read("15000")).toBe(15000)
  expect(read("15,000")).toBe(15000)
  expect(read("Rp15.000")).toBe(15000)
  expect(read("Rp. 1.250.000,50")).toBe(1250000.5)
  expect(read("-Rp 2.500")).toBe(-2500)
  expect(read("15.5")).toBe(15.5)
  expect(read("0.125")).toBe(0.125)
  expect(readNumber("$2.50", dollar)).toBe(2.5)
  expect(readNumber("15 USD", dollar)).toBe(15)
  expect(read("murah")).toBeUndefined()
  expect(read("5 atau 6")).toBeUndefined()
})

test("durasi dibaca dalam jam dan menit", () => {
  const read = (text: string) => readNumber(text, duration)
  expect(read("90")).toBe(90)
  expect(read("1:30")).toBe(90)
  expect(read("0:01:30")).toBe(1.5)
  expect(read("1h 30m")).toBe(90)
  expect(read("2 hours 15 minutes")).toBe(135)
  expect(read("1.5h")).toBe(90)
  expect(read("1 day")).toBe(1440)
  expect(read("-45m")).toBe(-45)
  expect(read("sebentar")).toBeUndefined()
  expect(read("1h lagi")).toBeUndefined()
})

test("rata-rata ditulis pendek, tetapi disalin utuh", () => {
  const average: NumberFormat = { style: "average" }
  expect(formatNumber(13 / 3, average)).toBe("4.33")
  expect(formatNumber(12000, average)).toBe("12,000")
  expect(formatNumber(0.004567, average)).toBe("0.0046")
  expect(formatNumber(0, average)).toBe("0")
  expect(plainNumber(13 / 3, average)).toBe(String(13 / 3))
})

test("persen dan bintang", () => {
  expect(readNumber("12.5%", percent)).toBe(12.5)
  expect(readNumber("12.5", percent)).toBe(12.5)
  expect(readNumber("★★★☆☆", rating)).toBe(3)
  expect(readNumber("9", rating)).toBe(5)
  expect(readNumber("bagus", rating)).toBeUndefined()
})

test("yang disalin dan yang diketik ulang terbaca sama", () => {
  for (const format of [undefined, rupiah, dollar, percent, duration, rating]) {
    for (const value of [0, 3, 1.5]) {
      if (format === rating && value % 1) continue
      expect(readNumber(plainNumber(value, format), format)).toBe(value)
      expect(readNumber(editNumber(value, format), format)).toBe(value)
    }
  }
})
