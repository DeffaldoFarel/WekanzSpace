import { expect, test } from "vitest"
import data from "@/releases.json"

const parts = (version: string) => version.split(".").map(Number)

test("catatan versi urut dari yang terbaru, dan semuanya berisi", () => {
  data.forEach(({ version, date, notes }, index) => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(notes.length).toBeGreaterThan(0)
    for (const note of notes) {
      expect(note).toHaveLength(2)
      expect(note.every((text) => text.trim())).toBe(true)
    }
    // Hanya versi berikutnya yang boleh belum bertanggal.
    if (index > 0) expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const older = data[index + 1]
    if (!older) return
    const [a, b] = [parts(version), parts(older.version)]
    const at = a.findIndex((n, i) => n !== b[i])
    expect(a[at]).toBeGreaterThan(b[at])
  })
})
