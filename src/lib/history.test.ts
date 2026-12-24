import { expect, test, vi } from "vitest"
import { shouldRecord } from "./history"

// Koneksi server butuh browser; yang diuji di sini hanya aturannya.
vi.mock("./baseforge", () => ({ bf: {} }))

const blocks = (text: string) => [{ type: "paragraph" as const, content: text }]
const at = (minute: number) => new Date(minute * 60_000).toISOString()
const long = "kalimat yang cukup panjang ".repeat(5)
const saved = (text: string, minute: number) => ({
  value: text ? blocks(text) : [],
  version: at(minute),
  created: at(0),
})

test("mencatat paling sering sekali per 10 menit", () => {
  const next = (minute: number) => ({
    value: blocks(`${long} lagi`),
    version: at(minute),
  })
  expect(shouldRecord(saved(long, 5), next(9), undefined)).toBe(false)
  expect(shouldRecord(saved(long, 5), next(10), undefined)).toBe(true)
  const latest = { savedAt: at(9), created: at(10) }
  expect(shouldRecord(saved(long, 18), next(19), latest)).toBe(false)
  expect(shouldRecord(saved(long, 18), next(20), latest)).toBe(true)
})

test("isi yang mendadak hilang langsung dicatat", () => {
  const latest = { savedAt: at(0), created: at(1) }
  const cleared = { value: blocks(""), version: at(2) }
  expect(shouldRecord(saved(long, 1), cleared, latest)).toBe(true)
  expect(shouldRecord(saved("pendek", 1), cleared, latest)).toBe(false)
})

test("isi kosong dan isi yang sudah tercatat dilewati", () => {
  const next = { value: blocks("x"), version: at(60) }
  expect(shouldRecord(saved("", 1), next, undefined)).toBe(false)
  const latest = { savedAt: at(1), created: at(2) }
  expect(shouldRecord(saved(long, 1), next, latest)).toBe(false)
})
