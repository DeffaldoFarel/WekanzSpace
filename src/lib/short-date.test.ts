import { expect, test } from "vitest"
import { shortDate } from "./short-date"

test("tanggal singkat menurut jaraknya dari hari ini", () => {
  const now = new Date(2026, 0, 1, 8)
  const at = (...parts: [number, number, number]) =>
    shortDate(new Date(...parts, 23).toISOString(), now)
  expect(shortDate(new Date(2026, 0, 1, 1).toISOString(), now)).toBe("Today")
  expect(at(2025, 11, 31)).toBe("Yesterday")
  expect(at(2025, 11, 20)).toBe("Dec 20, 2025")
  expect(
    shortDate(new Date(2026, 2, 5).toISOString(), new Date(2026, 11, 26))
  ).toBe("Mar 5")
})
