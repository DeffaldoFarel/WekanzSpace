import { expect, test } from "vitest"
import {
  daysBetween,
  formatRange,
  isDay,
  joinRange,
  monthDays,
  parseRange,
  readRange,
  shiftMonth,
  shiftRange,
  today,
  type DateFormat,
} from "./calendar"

test("bulan disusun dalam minggu penuh mulai hari Minggu", () => {
  const december = monthDays("2026-12")
  expect(december[0]).toBe("2026-11-29")
  expect(december.at(-1)).toBe("2027-01-02")
  expect(december).toHaveLength(35)
  // Februari 2026 pas empat minggu, Agustus 2026 butuh enam.
  expect(monthDays("2026-02")).toHaveLength(28)
  expect(monthDays("2026-08")).toHaveLength(42)
  expect(monthDays("2028-02")).toContain("2028-02-29")
})

test("pindah bulan melewati pergantian tahun", () => {
  expect(shiftMonth("2026-12", 1)).toBe("2027-01")
  expect(shiftMonth("2026-01", -1)).toBe("2025-12")
})

test("hari ini mengikuti jam perangkat", () => {
  expect(today(new Date(2026, 11, 24, 0, 5))).toBe("2026-12-24")
  expect(today(new Date(2026, 11, 24, 23, 55))).toBe("2026-12-24")
})

test("tanggal yang tidak ada dianggap tidak sah", () => {
  expect(isDay("2026-12-24")).toBe(true)
  for (const value of ["2026-02-30", "2026-13-01", "besok", null, 5]) {
    expect(isDay(value), String(value)).toBe(false)
  }
})

test("rentang tanggal dan jam", () => {
  expect(parseRange("2026-12-24")).toEqual({ start: "2026-12-24", end: null })
  for (const bad of ["", "2026-02-30", "2026-12-24T25:00", "a/b", null, 5]) {
    expect(parseRange(bad)).toBeNull()
  }
  expect(parseRange("2026-12-24/2026-12-25/2026-12-26")).toBeNull()
  expect(joinRange({ start: "2026-12-24", end: "2026-12-20" })).toBe(
    "2026-12-20/2026-12-24"
  )
  expect(joinRange({ start: "2026-12-24", end: "2026-12-24" })).toBe(
    "2026-12-24"
  )
  expect(shiftRange("2026-12-30T09:00/2027-01-02T10:00", 3)).toBe(
    "2027-01-02T09:00/2027-01-05T10:00"
  )
  expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3)
  // Pemisahnya bisa berupa spasi khusus, tergantung versi ICU.
  const shown = (value: string) => formatRange(value).replace(/\s/g, " ")
  expect(shown("2026-12-24T09:05")).toMatch(/^Dec 24, 2026, 9:05 AM$/)
  expect(shown("2026-12-24/2026-12-26")).toMatch(/^Dec 24 ?[–-] ?26, 2026$/)
})

test("tanggal yang diketik dibaca dengan bulan di depan", () => {
  for (const text of [
    "12/24/2026",
    "24/12/2026",
    "Dec 24, 2026",
    "December 24 2026",
    "24 Dec 2026",
    "24 Des 2026",
  ]) {
    expect(readRange(text), text).toBe("2026-12-24")
  }
  expect(readRange("1/2/2026")).toBe("2026-01-02")
  expect(readRange("Dec 24, 2026, 9:05 PM")).toBe("2026-12-24T21:05")
  expect(readRange("Dec 24, 2026 12:00 AM")).toBe("2026-12-24T00:00")
  // Yang ditampilkan bisa dibaca lagi.
  expect(readRange(formatRange("2026-12-24T14:30"))).toBe("2026-12-24T14:30")
})

test("tanggal ditulis menurut format kolomnya", () => {
  const day = "2026-12-05"
  const shown = (date?: DateFormat["date"], value = day) =>
    formatRange(value, { date }, "2026-12-03")
  expect(shown()).toBe("Dec 5, 2026")
  expect(shown("long")).toBe("December 5, 2026")
  expect(shown("weekday")).toBe("Sat, Dec 5, 2026")
  expect(shown("day")).toBe("5 Dec 2026")
  expect(shown("dayLong")).toBe("5 December 2026")
  expect(shown("dmy")).toBe("05/12/2026")
  expect(shown("mdy")).toBe("12/05/2026")
  expect(shown("ymd")).toBe("2026-12-05")
  expect(shown("short")).toBe("Dec 5")
  expect(shown("relative")).toBe("In 2 days")
  expect(shown("relative", "2026-12-03")).toBe("Today")
  expect(shown("relative", "2026-12-02")).toBe("Yesterday")
  expect(shown("relative", "2026-11-25")).toBe("8 days ago")
  expect(shown("relative", "2027-12-03")).toBe("Dec 3, 2027")
})

test("jam ditulis 24 jam atau disembunyikan, juga di rentang", () => {
  const meeting = "2026-12-05T14:30/2026-12-05T16:00"
  expect(formatRange(meeting, { date: "dmy", time: "24" })).toBe(
    "05/12/2026, 14:30 – 16:00"
  )
  expect(formatRange(meeting, { time: "none" })).toBe("Dec 5, 2026")
  expect(formatRange("2026-12-05T14:30", { date: "day" })).toBe(
    "5 Dec 2026, 2:30 PM"
  )
  expect(formatRange("2026-12-05/2026-12-07", { date: "short" })).toBe(
    "Dec 5 – Dec 7"
  )
})

test("tanggal angka dibaca hari dulu bila kolomnya menulis begitu", () => {
  expect(readRange("05/12/2026")).toBe("2026-05-12")
  expect(readRange("05/12/2026", true)).toBe("2026-12-05")
  expect(readRange("31/12/2026", true)).toBe("2026-12-31")
  expect(readRange("12/31/2026", true)).toBe("2026-12-31")
})
