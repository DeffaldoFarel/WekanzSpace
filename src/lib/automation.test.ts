import { describe, expect, test } from "vitest"
import {
  applyRules,
  assign,
  describeRepeat,
  dueDay,
  initialValues,
  dueReminders,
  nextDay,
  startOfRepeat,
} from "./automation"
import { thisMinute } from "./calendar"
import type { Page } from "./page-tree"
import {
  removeColumn,
  replaceColumn,
  type Assignment,
  type Column,
  type DatabaseConfig,
  type Repeat,
  type Rule,
  type Value,
  type Values,
} from "./table"

const TODAY = "2026-12-24" // Kamis
const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  {
    id: "s",
    name: "Status",
    type: "select",
    options: [
      { id: "b", name: "Not started", color: "gray" },
      { id: "x", name: "Done", color: "green" },
    ],
  },
  { id: "d", name: "Selesai pada", type: "date" },
  { id: "n", name: "Kali", type: "number" },
  { id: "c", name: "Beres", type: "checkbox" },
  { id: "f", name: "Formula", type: "formula", formula: "1" },
]
const set = (column: string, value: Value): Assignment => ({
  column,
  kind: "set",
  value,
})
const run = (assignments: Assignment[], values: Values = {}) =>
  assign(assignments, columns, values, TODAY)

test("isian tombol", () => {
  expect(
    run([
      set("s", "x"),
      { column: "d", kind: "today", value: 7 },
      { column: "n", kind: "add", value: 1 },
      set("c", false),
    ])
  ).toEqual({ s: "x", d: "2026-12-31", n: 1, c: false })
  expect(run([{ column: "n", kind: "add", value: -2 }], { n: 5 }).n).toBe(3)
  expect(run([set("d", null)])).toEqual({ d: null })
  const multi = columns.map((c): Column =>
    c.id === "s" ? { ...c, type: "multi" } : c
  )
  expect(assign([set("s", "x")], multi, {}, TODAY)).toEqual({ s: ["x"] })
  // Pilihan dan kolom yang sudah tidak ada, atau hasil hitungan, dilewati.
  expect(run([set("s", "hilang"), set("z", 1), set("f", 2)])).toEqual({})
  expect(run([{ column: "n", kind: "today", value: 0 }])).toEqual({})
})

describe("aturan", () => {
  const rule = (
    column: string,
    value: Value,
    then: Assignment[],
    operator: Rule["when"]["operator"] = "is"
  ): Rule => ({
    id: `${column}${value}`,
    when: { id: "w", column, operator, value },
    then,
  })
  const done = rule("s", "x", [{ column: "d", kind: "today", value: 0 }])
  const apply = (rules: Rule[], before: Values, patch: Values) =>
    applyRules(rules, columns, before, patch, TODAY)

  test("berjalan hanya saat syaratnya baru terpenuhi", () => {
    expect(apply([done], { s: "b" }, { s: "x" })).toEqual({ s: "x", d: TODAY })
    expect(apply([done], { s: "x" }, { s: "x" })).toEqual({ s: "x" })
    expect(apply([done], { s: "x" }, { n: 3 })).toEqual({ n: 3 })
    expect(apply([done], { s: "x" }, { s: "b" })).toEqual({ s: "b" })
  })

  test("saling memicu tanpa berputar selamanya", () => {
    const check = rule("c", true, [set("s", "x")])
    const back = rule("d", null, [set("c", true)], "notEmpty")
    expect(apply([done, check, back], {}, { c: true })).toEqual({
      c: true,
      s: "x",
      d: TODAY,
    })
    const flip = [
      rule("s", "x", [set("s", "b")]),
      rule("s", "b", [set("s", "x")]),
    ]
    expect(apply(flip, {}, { s: "x" })).toEqual({ s: "x" })
  })

  test("aturan yang belum lengkap dilewati", () => {
    expect(apply([rule("s", null, [set("c", true)])], {}, { s: "x" })).toEqual({
      s: "x",
    })
  })
})

describe("baris berulang", () => {
  const repeat = (
    every: Repeat["every"],
    days: number[],
    last: string
  ): Repeat => ({ template: "t", every, days, last })

  test("hanya yang terakhir terlewat yang dibuat", () => {
    expect(dueDay(repeat("day", [], "2026-12-01"), TODAY)).toBe(TODAY)
    expect(dueDay(repeat("day", [], TODAY), TODAY)).toBeNull()
    // Senin dan Rabu; hari ini Kamis.
    const weekly = repeat("week", [1, 3], "2026-12-01")
    expect(dueDay(weekly, TODAY)).toBe("2026-12-23")
    expect(dueDay({ ...weekly, last: "2026-12-23" }, TODAY)).toBeNull()
    expect(nextDay({ ...weekly, last: "2026-12-23" }, TODAY)).toBe("2026-12-28")
    expect(dueDay(repeat("week", [], "2026-01-01"), TODAY)).toBeNull()
  })

  test("tanggal 31 menjadi hari terakhir di bulan pendek", () => {
    const monthly = repeat("month", [31], "2027-01-31")
    expect(nextDay(monthly, "2027-02-01")).toBe("2027-02-28")
    expect(dueDay(monthly, "2027-03-05")).toBe("2027-02-28")
    expect(nextDay({ ...monthly, last: "2027-02-28" }, "2027-03-01")).toBe(
      "2027-03-31"
    )
  })

  test("tiap beberapa minggu atau bulan, dihitung dari hari mulainya", () => {
    // Mulai Kamis; Senin di minggu yang sama sudah lewat.
    const weekly: Repeat = {
      ...repeat("week", [1, 4], "2026-12-23"),
      interval: 2,
      from: TODAY,
    }
    expect(nextDay(weekly, TODAY)).toBe(TODAY)
    const later = { ...weekly, last: TODAY }
    expect(nextDay(later, TODAY)).toBe("2027-01-04")
    expect(dueDay(later, "2027-01-03")).toBeNull()
    expect(dueDay(later, "2027-01-08")).toBe("2027-01-07")

    const monthly: Repeat = {
      ...repeat("month", [31], "2026-12-31"),
      interval: 3,
      from: "2026-08-31",
    }
    expect(nextDay(monthly, "2027-01-01")).toBe("2027-02-28")
    expect(dueDay(monthly, "2027-02-27")).toBeNull()

    const daily: Repeat = {
      ...repeat("day", [], "2026-12-23"),
      interval: 99,
      from: "2027-02-01",
    }
    expect(dueDay(daily, "2027-01-31")).toBeNull()
    expect(nextDay(daily, TODAY)).toBe("2027-02-01")
    expect(nextDay({ ...daily, last: "2027-02-01" }, "2027-02-02")).toBe(
      "2027-05-11"
    )
  })

  test("tiap tahun pada tanggal mulainya", () => {
    const yearly: Repeat = {
      ...repeat("year", [], "2026-12-23"),
      from: "2024-02-29",
    }
    expect(nextDay(yearly, TODAY)).toBe("2027-02-28")
    expect(dueDay(yearly, TODAY)).toBeNull()
    expect(dueDay(yearly, "2027-12-31")).toBe("2027-02-28")
    expect(nextDay({ ...yearly, interval: 4 }, TODAY)).toBe("2028-02-29")
  })

  test("jadwal lama mendapat hari mulai yang tanggalnya sama", () => {
    const start = (date: number, now: string) =>
      startOfRepeat(repeat("month", [date], ""), now)
    expect(start(5, TODAY)).toBe("2026-12-05")
    expect(start(31, "2027-02-10")).toBe("2027-01-31")
    expect(startOfRepeat(repeat("day", [], ""), TODAY)).toBe(TODAY)
  })

  test("jadwalnya dijelaskan", () => {
    expect(describeRepeat(repeat("week", [0, 4, 1], ""))).toBe(
      "Every Monday, Thursday, and Sunday"
    )
    expect(describeRepeat(repeat("month", [5], ""))).toBe("Monthly on day 5")
    const from = "2027-01-05"
    expect(describeRepeat({ ...repeat("year", [], ""), from })).toBe(
      "Yearly on Jan 5"
    )
    expect(
      describeRepeat({ ...repeat("week", [1], ""), from, interval: 2 })
    ).toBe("Every 2 weeks on Monday")
    expect(
      describeRepeat({ ...repeat("month", [5], ""), from, interval: 3 })
    ).toBe("Every 3 months on day 5")
  })
})

test("pengingat muncul pada waktunya dan berhenti bila sudah selesai", () => {
  const due = (values: Values, now: string, days = 0) =>
    dueReminders(
      columns.map((c) =>
        c.id === "d"
          ? { ...c, reminder: { days, unless: { column: "s", value: "x" } } }
          : c
      ),
      [{ page: { id: "r" } as Page, values }],
      now
    ).map(({ late }) => (late ? "terlambat" : "tiba"))

  expect(due({ d: "2026-12-24" }, "2026-12-23T23:59")).toEqual([])
  expect(due({ d: "2026-12-24" }, "2026-12-24T00:00")).toEqual(["tiba"])
  expect(due({ d: "2026-12-24" }, "2026-12-25T00:00")).toEqual(["terlambat"])
  expect(due({ d: "2026-12-24T09:00" }, "2026-12-24T08:59")).toEqual([])
  expect(due({ d: "2026-12-24T09:00" }, "2026-12-24T09:00")).toEqual(["tiba"])
  expect(due({ d: "2026-12-24T09:00" }, "2026-12-23T09:00", 1)).toEqual([
    "tiba",
  ])
  expect(due({ d: "2026-12-24", s: "x" }, "2026-12-24T10:00")).toEqual([])
  expect(due({ d: "2026-10-01" }, "2026-12-24T10:00")).toEqual([])
  // Yang sudah dilihat diam, sampai tanggalnya diubah.
  const seen = { d: "2026-12-24", "seen:d": "2026-12-24" }
  expect(due(seen, "2026-12-24T10:00")).toEqual([])
  expect(due({ ...seen, d: "2026-12-23" }, "2026-12-24T10:00")).toEqual([
    "terlambat",
  ])
  expect(thisMinute(new Date(2026, 11, 24, 7, 5))).toBe("2026-12-24T07:05")
})

test("menghapus dan mengganti kolom ikut merapikan otomatisasinya", () => {
  const config: DatabaseConfig = {
    columns: [
      ...columns,
      {
        id: "tombol",
        name: "Beres",
        type: "button",
        steps: [{ kind: "fill", values: [set("s", "x"), set("c", true)] }],
      },
      {
        id: "tgl",
        name: "Tenggat",
        type: "date",
        reminder: { days: 1, unless: { column: "s", value: "x" } },
      },
    ],
    views: [],
    automations: {
      rules: [
        {
          id: "1",
          when: { id: "w", column: "s", operator: "is", value: "x" },
          then: [set("c", true)],
        },
        {
          id: "2",
          when: { id: "w", column: "c", operator: "is", value: true },
          then: [set("s", "x"), set("n", 1)],
        },
      ],
      repeats: [
        { template: "t", every: "day", days: [], column: "s", last: TODAY },
      ],
    },
  }
  const removed = removeColumn("s")(config)
  expect(removed.columns.at(-2)!.steps).toEqual([
    { kind: "fill", values: [set("c", true)] },
  ])
  expect(removed.columns.at(-1)!.reminder).toEqual({ days: 1 })
  expect(removed.automations!.rules).toMatchObject([
    { id: "2", then: [set("n", 1)] },
  ])
  expect(removed.automations!.repeats![0].column).toBeUndefined()

  const next: Column = { ...columns[1], id: "baru" }
  const replaced = replaceColumn("s", next)(config)
  expect(replaced.automations!.rules![0].when.column).toBe("baru")
  expect(replaced.columns.at(-2)!.steps).toMatchObject([
    { values: [{ column: "baru" }, { column: "c" }] },
  ])
  expect(replaced.columns[1]).toEqual({ ...next, was: ["s"] })
  // Mengurungkannya mengembalikan semuanya.
  expect(replaceColumn("baru", columns[1])(replaced)).toEqual(config)
})

test("isi awal baris baru mengikuti pengaturan kolomnya", () => {
  const columns: Column[] = [
    { id: "a", name: "A", type: "number", initial: { kind: "set", value: 5 } },
    { id: "b", name: "B", type: "date", initial: { kind: "today", value: 2 } },
    // Pilihannya sudah dihapus.
    {
      id: "c",
      name: "C",
      type: "select",
      initial: { kind: "set", value: "x" },
    },
    { id: "d", name: "D", type: "text" },
  ]
  expect(initialValues(columns, "2026-12-30")).toEqual({
    a: 5,
    b: "2027-01-01",
  })
})
