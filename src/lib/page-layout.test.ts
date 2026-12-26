import { expect, test } from "vitest"
import { layoutOf, lockOf, withLock } from "./page-layout"

test("jenis kunci halaman, dan tampilannya tetap", () => {
  const page = { layout: { width: "wide" as const } }
  expect(lockOf({})).toBeUndefined()
  // Yang dikunci sebelum ada jenisnya tetap terkunci semuanya.
  expect(lockOf({ ...page, locked: true })).toBe("all")

  const text = withLock(page, "text")
  expect(text.locked).toBe(true)
  expect(lockOf(text)).toBe("text")
  expect(layoutOf(text)).toEqual({ width: "wide", lock: "text" })
  // Versi lama hanya membaca `locked`.
  const all = withLock(text, "all")
  expect(lockOf(all)).toBe("all")
  const open = withLock(text, undefined)
  expect(open.locked).toBe(false)
  expect(layoutOf(open)).toEqual({ width: "wide" })
  // Sisa jenis kunci tidak berarti apa pun selama kuncinya terbuka.
  expect(lockOf({ layout: { lock: "text" }, locked: false })).toBeUndefined()
})
