import { expect, test } from "vitest"
import { isDay, monthDays, shiftMonth, today } from "./calendar"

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
