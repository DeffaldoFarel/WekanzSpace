import { describe, expect, test } from "vitest"
import type { Blocks } from "./documents"
import type { Page } from "./page-tree"
import {
  dueTextReminders,
  findReminders,
  friendlyDate,
  markSeen,
  mergeReminders,
  suggestDates,
} from "./text-dates"

const NOW = "2026-12-24T10:00" // Kamis
const titles = (query: string) => suggestDates(query, NOW).map((d) => d.title)
const dates = (query: string) => suggestDates(query, NOW).map((d) => d.date)

describe("tanggal setelah @", () => {
  test("tanpa ketikan menawarkan yang paling sering", () => {
    expect(titles("")).toEqual(["Today", "Tomorrow", "Remind tomorrow 9:00 AM"])
  })
  test("nama hari, dengan atau tanpa jam", () => {
    expect(dates("tom")).toEqual(["2026-12-25"])
    expect(dates("thursday")).toEqual(["2026-12-31"])
    expect(dates("monday 2:30pm")).toEqual(["2026-12-28T14:30"])
    expect(dates("tomorrow at 9")).toEqual(["2026-12-25T09:00"])
  })
  test("tanggal yang ditulis lengkap atau tanpa tahun", () => {
    expect(dates("8/17/2027")).toEqual(["2027-08-17"])
    expect(dates("17 aug")).toEqual(["2026-08-17"])
    expect(dates("aug 17")).toEqual(["2026-08-17"])
    expect(dates("aug 17, 2027 8:15")).toEqual(["2027-08-17T08:15"])
  })
  test("pengingat memakai jam sembilan bila jamnya tidak ditulis", () => {
    expect(suggestDates("remind tomorrow", NOW)).toEqual([
      {
        title: "Remind tomorrow 9:00 AM",
        date: "2026-12-25T09:00",
        remind: "0",
      },
    ])
    expect(suggestDates("remind saturday 3pm", NOW)).toEqual([
      {
        title: "Remind Saturday 3:00 PM",
        date: "2026-12-26T15:00",
        remind: "0",
      },
    ])
    expect(titles("remi")).toHaveLength(3)
  })
  test("ketikan lain bukan tanggal", () => {
    for (const text of ["meeting", "project 99", "in", "32/13", "25"]) {
      expect(suggestDates(text, NOW)).toEqual([])
    }
  })
})

test("hari yang dekat ditulis dengan namanya", () => {
  expect(friendlyDate("2026-12-25T09:00", "2026-12-24")).toBe(
    "Tomorrow 9:00 AM"
  )
  expect(friendlyDate("2026-12-24", "2026-12-24")).toBe("Today")
  expect(friendlyDate("2026-12-30", "2026-12-24")).toBe("Dec 30, 2026")
  expect(friendlyDate("", "2026-12-24")).toBe("Date")
})

const mention = (date: string, remind: string) => ({
  type: "dateMention",
  props: { date, remind },
})
const paragraph = (id: string, ...content: unknown[]) => ({
  id,
  type: "paragraph",
  props: {},
  content,
  children: [],
})
const text = (value: string) => ({ type: "text", text: value, styles: {} })

describe("pengingat dalam tulisan", () => {
  const blocks = [
    {
      ...paragraph("a", text("Bayar pajak "), mention("2026-12-24T09:00", "0")),
      children: [paragraph("b", mention("2026-12-30", "7"))],
    },
    paragraph("c", mention("2026-12-24", "")),
  ] as unknown as Blocks
  const found = findReminders(blocks)

  test("diambil dari semua blok, tanpa yang tidak minta diingatkan", () => {
    expect(found).toEqual([
      { block: "a", date: "2026-12-24T09:00", days: 0, text: "Bayar pajak" },
      { block: "b", date: "2026-12-30", days: 7, text: "" },
    ])
  })
  test("yang sudah ditandai tetap ditandai setelah tulisannya diubah", () => {
    expect(mergeReminders(found, blocks)).toBeUndefined()
    expect(mergeReminders(null, [])).toBeUndefined()
    const seen = markSeen(found, found[0])
    expect(mergeReminders(seen, blocks)).toBeUndefined()
    const [first, second] = blocks as unknown as object[]
    const renamed = [
      { ...first, content: [text("Lunas "), mention("2026-12-24T09:00", "0")] },
      second,
    ] as unknown as Blocks
    expect(mergeReminders(seen, renamed)?.[0]).toMatchObject({
      text: "Lunas",
      seen: true,
    })
  })
  test("muncul saat waktunya tiba", () => {
    const page = { id: "p", reminders: found } as Page
    const due = (now: string) =>
      dueTextReminders([page], now).map((d) => [d.reminder.block, d.late])
    expect(due("2026-12-22T10:00")).toEqual([])
    expect(due("2026-12-23T10:00")).toEqual([["b", false]])
    expect(due("2026-12-24T09:00")).toEqual([
      ["a", false],
      ["b", false],
    ])
    expect(due("2026-12-24T09:01")).toContainEqual(["a", true])
    const done = { ...page, reminders: markSeen(found, found[0]) } as Page
    expect(dueTextReminders([done], NOW)).toHaveLength(1)
  })
})
