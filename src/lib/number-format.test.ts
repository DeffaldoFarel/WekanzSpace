import { expect, test } from "vitest"
import {
  editNumber,
  filledPart,
  formatNumber,
  plainNumber,
  readNumber,
  sliderRange,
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

test("desimal, pemisah ribuan, dan letak lambang uangnya", () => {
  expect(shown(1234.5, { style: "plain", decimals: 2 })).toBe("1,234.50")
  expect(shown(2026, { style: "plain", ungrouped: true })).toBe("2026")
  expect(shown(1234.5, { ...rupiah, decimals: 0 })).toBe("Rp 1,235")
  expect(shown(15000, { ...rupiah, symbol: "after" })).toBe("15,000 Rp")
  expect(shown(-2500, { ...rupiah, symbol: "after" })).toBe("-2,500 Rp")
  expect(shown(15000, { ...rupiah, symbol: "code" })).toBe("IDR 15,000")
  expect(shown(12.5, { ...percent, decimals: 0 })).toBe("13%")
  for (const symbol of ["after", "code"] as const) {
    const format = { ...rupiah, symbol }
    expect(readNumber(formatNumber(-2500, format), format)).toBe(-2500)
  }
})

test("kemajuan dari angka penuhnya sendiri", () => {
  const books: NumberFormat = { style: "progress", max: 12 }
  expect(shown(3, books)).toBe("3/12")
  expect(filledPart(3, books)).toBe(25)
  expect(filledPart(30, books)).toBe(100)
  expect(filledPart(40, { style: "progress" })).toBe(40)
  expect(readNumber("3", books)).toBe(3)
  expect(readNumber("3/12", books)).toBe(3)
  expect(readNumber("50%", books)).toBe(6)
  expect(plainNumber(3, books)).toBe("3")
})

test("penggeser berhenti di kedua ujungnya", () => {
  const slider: NumberFormat = { style: "slider", min: 10, max: 20 }
  expect(readNumber("15", slider)).toBe(15)
  expect(readNumber("99", slider)).toBe(20)
  expect(readNumber("1", slider)).toBe(10)
  expect(readNumber("banyak", slider)).toBeUndefined()
  expect(filledPart(15, slider)).toBe(50)
  // Ujung yang terbalik tidak membuat penggesernya rusak.
  expect(sliderRange({ style: "slider", min: 5, max: 1, step: 0 })).toEqual({
    min: 5,
    max: 6,
    step: 1,
  })
})

test("ikon peringkat dan penulisan durasi", () => {
  expect(shown(2, { style: "rating", max: 3, icon: "heart" })).toBe("♥♥♡")
  expect(shown(2, { style: "rating", max: 7, icon: "fire" })).toBe("2/7")
  expect(readNumber("♥♥♡", { ...rating, icon: "heart" })).toBe(2)
  expect(readNumber("2/7", { style: "rating", max: 7 })).toBe(2)
  const long = 26 * 60 + 30.5
  expect(shown(long, { ...duration, units: "clock" })).toBe("26:30:30")
  expect(shown(long, { ...duration, units: "days" })).toBe("1d 2h 30m 30s")
  expect(shown(1590, { ...duration, units: "hours" })).toBe("26.5h")
  expect(shown(long, { ...duration, round: "minute" })).toBe("26h 31m")
  expect(shown(long, { ...duration, round: "hour" })).toBe("27h")
  expect(shown(5, { ...duration, round: "hour" })).toBe("0h")
})
