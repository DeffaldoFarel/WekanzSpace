import { expect, test } from "vitest"
import { delayNeeded, pushLater, wouldLoop } from "./dependencies"
import type { Page } from "./page-tree"
import type { Column, Row } from "./table"

const names = ["a", "b", "c", "d", "e"]
const date: Column = { id: "t", name: "Date", type: "date" }
const link: Column = {
  id: "w",
  name: "Blocked by",
  type: "relation",
  relation: { table: "db" },
  options: names.map((id) => ({ id, name: id, color: "gray" })),
}
const row = (id: string, t: string | null, w: string[] = []): Row => ({
  page: { id, title: id, position: id } as Page,
  values: { t, w },
})

test("yang menunggu dimulai sehari setelah yang ditunggu selesai", () => {
  expect(delayNeeded("2026-12-01/2026-12-05", "2026-12-06")).toBe(0)
  expect(delayNeeded("2026-12-01/2026-12-05", "2026-12-05")).toBe(1)
  expect(delayNeeded("2026-12-05", "2026-12-01/2026-12-09")).toBe(5)
  // Dengan jam, hari yang sama masih bisa dipakai.
  expect(delayNeeded("2026-12-05T10:00", "2026-12-05T10:00")).toBe(0)
  expect(delayNeeded("2026-12-05T10:00", "2026-12-05T09:00")).toBe(1)
  expect(delayNeeded("2026-12-05T10:00", "2026-12-05")).toBe(1)
  expect(delayNeeded(null, "2026-12-05")).toBe(0)
})

test("pergeseran merambat hanya sejauh yang diperlukan", () => {
  const rows = [
    row("a", "2026-12-01/2026-12-03"),
    row("b", "2026-12-04/2026-12-05", ["a"]),
    row("c", "2026-12-08", ["b"]),
    // Menunggu dua baris: yang paling akhir menentukan.
    row("d", "2026-12-06", ["a", "b"]),
    row("e", null, ["a"]),
  ]
  const push = (value: string) => pushLater(rows, date, link, "a", value)
  expect(push("2026-12-02/2026-12-04")).toEqual([
    ["b", "2026-12-05/2026-12-06"],
    ["d", "2026-12-07"],
  ])
  expect(Object.fromEntries(push("2026-12-05/2026-12-07"))).toEqual({
    b: "2026-12-08/2026-12-09",
    c: "2026-12-10",
    d: "2026-12-10",
  })
  // Dimajukan: tidak ada yang bertabrakan, jadi tidak ada yang ikut.
  expect(push("2026-11-01/2026-11-03")).toEqual([])
})

test("kaitan yang melingkar dikenali dan tidak membuat hitungannya macet", () => {
  const rows = [
    row("a", "2026-12-01", ["c"]),
    row("b", "2026-12-02", ["a"]),
    row("c", "2026-12-03", ["b"]),
  ]
  expect(wouldLoop(rows, link, "a", "b")).toBe(true)
  expect(wouldLoop([row("a", null), row("b", null)], link, "a", "b")).toBe(
    false
  )
  expect(wouldLoop(rows, link, "a", "a")).toBe(true)
  expect(pushLater(rows, date, link, "a", "2026-12-05")).toEqual([
    ["b", "2026-12-06"],
    ["c", "2026-12-07"],
  ])
})
