import { describe, expect, test } from "vitest"
import {
  chartData,
  chartOf,
  dateTicks,
  niceTicks,
  scatterData,
  spansOf,
} from "./chart"
import type { Page } from "./page-tree"
import {
  newView,
  replaceColumn,
  type ChartSettings,
  type Column,
  type Row,
  type Values,
} from "./table"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  {
    id: "k",
    name: "Kategori",
    type: "select",
    options: [
      { id: "m", name: "Makan", color: "green" },
      { id: "r", name: "Rumah", color: "blue" },
    ],
  },
  {
    id: "g",
    name: "Tag",
    type: "multi",
    options: [
      { id: "a", name: "A", color: "red" },
      { id: "b", name: "B", color: "blue" },
    ],
  },
  { id: "d", name: "Date", type: "date" },
  { id: "n", name: "Keluar", type: "number" },
  { id: "i", name: "Masuk", type: "number" },
  { id: "t", name: "Toko", type: "text" },
]
let count = 0
const row = (values: Values): Row => ({
  page: { id: `r${count++}`, title: "" } as Page,
  values,
})
const view = (column: string, chart: Partial<ChartSettings>) => ({
  ...newView("chart", { columns: [], views: [] }),
  column,
  chart: {
    kind: "bar",
    interval: "month",
    measure: "n",
    calculation: "sum",
    ...chart,
  } as ChartSettings,
})
const draw = (
  rows: Row[],
  column: string,
  settings: Partial<ChartSettings> = {},
  day?: string
) => {
  const chart = chartOf(view(column, settings), columns)
  const data = chartData(rows, chart, day)
  return {
    chart,
    ...data,
    list: data.points.map((p) => [p.label, p.value]),
    parts: Object.fromEntries(data.series.map((s) => [s.label, s.values])),
  }
}

const spending = [
  row({ k: "m", d: "2026-10-02", n: 30, i: 100 }),
  row({ k: "r", d: "2026-10-05", n: 50 }),
  row({ k: "m", d: "2026-12-09", n: 20, i: 40 }),
]

test("total lingkaran menghitung tiap baris sekali", () => {
  const rows = [row({ g: ["a", "b"], n: 100 }), row({ g: ["a"], n: 50 })]
  const { list, total, notes } = draw(rows, "g", { kind: "pie" })
  expect(list).toEqual([
    ["A", 150],
    ["B", 100],
  ])
  expect(total).toBe(150)
  expect(notes).toEqual([
    "Rows with several options count in each, but once in the total.",
  ])
  // Yang digabung di "Other" juga tidak terhitung dua kali.
  expect(draw(rows, "g", { kind: "pie", hidden: ["b"] }).total).toBe(150)
})

describe("pembagian kedua", () => {
  test("bertumpuk, dan jumlahnya sama dengan totalnya", () => {
    const data = draw(spending, "d", { split: "k" })
    expect(data.chart.title).toBe("Sum Keluar by month and Kategori")
    expect(data.parts).toEqual({ Makan: [30, 0, 20], Rumah: [50, 0, 0] })
    expect(data.list.map(([, value]) => value)).toEqual([80, 0, 20])
    expect(data.stacked).toBe(true)
    expect(data.series.map((s) => s.color)).toEqual(["green", "blue"])
    expect(spansOf(data)[1][0]).toEqual([30, 80])
    expect(data.series[1].rows.map((rows) => rows.length)).toEqual([1, 0, 0])
  })

  test("rata-rata tidak ditumpuk", () => {
    const data = draw(spending, "d", { split: "k", calculation: "average" })
    expect(data.stacked).toBe(false)
    expect(data.parts.Rumah).toEqual([50, null, null])
  })

  test("yang di bawah nol ditumpuk ke bawah", () => {
    const rows = [
      row({ k: "m", d: "2026-10-02", n: 30 }),
      row({ k: "r", d: "2026-10-02", n: -10 }),
    ]
    const data = draw(rows, "d", { split: "k" })
    expect(spansOf(data).map(([span]) => span)).toEqual([
      [0, 30],
      [0, -10],
    ])
    expect(draw(rows, "d", { split: "k", kind: "area" }).stacked).toBe(false)
  })

  test("yang terlalu banyak digabung", () => {
    const rows = Array.from({ length: 9 }, (_, i) =>
      row({ d: "2026-10-02", t: `Toko ${i}`, n: i + 1 })
    )
    const { series } = draw(rows, "d", { split: "t" })
    expect(series).toHaveLength(7)
    expect(series.at(-1)).toMatchObject({
      label: "Other (3)",
      color: "gray",
      values: [6],
    })
  })
})

test("dua ukuran berdampingan; pembagian lebih didahulukan", () => {
  const second = { measure: "i", calculation: "sum" }
  const data = draw(spending, "d", { second })
  expect(data.chart.title).toBe("Sum Keluar and Sum Masuk by month")
  expect(data.parts).toEqual({
    "Sum Keluar": [80, 0, 20],
    "Sum Masuk": [100, 0, 40],
  })
  expect(data.stacked).toBe(false)
  expect(
    draw(spending, "d", { second, split: "k" }).chart.second
  ).toBeUndefined()
  expect(
    draw(spending, "d", { second: { calculation: "count" } }).parts["Row count"]
  ).toEqual([2, 0, 1])
})

test("jumlah berjalan ikut menghitung yang sudah tidak tergambar", () => {
  const data = draw(spending, "d", { running: true, split: "k" })
  expect(data.chart.title).toBe("Running sum Keluar by month and Kategori")
  expect(data.parts).toEqual({ Makan: [30, 30, 50], Rumah: [50, 50, 50] })
  expect(data.list.at(-1)).toEqual(["December 2026", 100])
  const long = draw(
    [row({ d: "2026-01-01", n: 5 }), row({ d: "2026-12-24", n: 1 })],
    "d",
    { running: true, interval: "day", kind: "line" }
  )
  expect(long.points).toHaveLength(120)
  expect(long.points[0].value).toBe(5)
  expect(long.points.at(-1)!.value).toBe(6)
  // Rata-rata tidak bisa dijumlahkan.
  const average = { running: true, calculation: "average" }
  expect(draw(spending, "d", average).chart.running).toBe(false)
})

test("urutan dan kelompok yang disembunyikan", () => {
  const rows = [
    row({ t: "B", n: 1 }),
    row({ t: "C", n: 3 }),
    row({ t: "A", n: 2 }),
    row({ n: 9 }),
  ]
  const order = (order?: ChartSettings["order"]) =>
    draw(rows, "t", { order }).points.map((p) => p.label)
  expect(order()).toEqual(["C", "A", "B", "No Toko"])
  expect(order("smallest")).toEqual(["B", "A", "C", "No Toko"])
  expect(order("name")).toEqual(["A", "B", "C", "No Toko"])
  const hidden = draw(rows, "t", { hidden: ["=C", ""] })
  expect(hidden.list).toEqual([
    ["A", 2],
    ["B", 1],
  ])
  expect(hidden.notes).toEqual(["2 groups hidden."])
  // Bulan yang diurutkan menurut besarnya tidak memuat bulan kosong.
  expect(draw(spending, "d", { order: "smallest" }).list).toEqual([
    ["December 2026", 20],
    ["October 2026", 80],
  ])
  expect(
    draw(spending, "d", { order: "smallest", kind: "line" }).list
  ).toHaveLength(3)
})

test("kuartal dan hari dalam seminggu", () => {
  const rows = [
    row({ d: "2026-02-10", n: 1 }),
    row({ d: "2026-09-30", n: 2 }),
    row({ d: "2026-10-05", n: 4 }),
    row({ d: "2026-10-12", n: 8 }),
  ]
  expect(draw(rows, "d", { interval: "quarter" }).list).toEqual([
    ["Q1 2026", 1],
    ["Q2 2026", 0],
    ["Q3 2026", 2],
    ["Q4 2026", 12],
  ])
  const week = draw(rows, "d", { interval: "weekday" })
  expect(week.chart.title).toBe("Sum Keluar by day of the week")
  expect(week.list).toEqual([
    ["Sunday", 0],
    ["Monday", 12],
    ["Tuesday", 1],
    ["Wednesday", 2],
    ["Thursday", 0],
    ["Friday", 0],
    ["Saturday", 0],
  ])
  expect(draw([], "d", { interval: "weekday" }).points).toEqual([])
})

test("angka dibandingkan dengan periode sebelumnya sampai hari yang sama", () => {
  const rows = [
    row({ d: "2026-11-05", n: 100 }),
    row({ d: "2026-11-25", n: 900 }),
    row({ d: "2026-12-03", n: 150 }),
    row({ d: "2026-12-30", n: 50 }),
    row({ n: 7 }),
  ]
  const compare = { column: "d", interval: "month" as const }
  const same = draw(rows, "k", { kind: "number", compare }, "2026-12-10")
  expect(same.chart.title).toBe("Sum Keluar this month")
  expect(same.points[0].value).toBe(150)
  expect(same.comparison).toMatchObject({ previous: 100, change: 50 })
  expect(same.comparison!.previousLabel).toMatch(/^Nov 1\s–\s10, 2026$/)
  const whole = draw(
    rows,
    "k",
    { kind: "number", compare: { ...compare, whole: true } },
    "2026-12-10"
  )
  expect(whole.points[0].value).toBe(200)
  expect(whole.comparison).toMatchObject({
    previous: 1000,
    change: -80,
    previousLabel: "November 2026",
  })
  // 31 Maret dibandingkan dengan akhir Februari, bukan awal Maret.
  const march = draw(
    [row({ d: "2026-02-28", n: 10 }), row({ d: "2026-03-01", n: 20 })],
    "k",
    { kind: "number", compare },
    "2026-03-31"
  )
  expect(march.comparison).toMatchObject({ previous: 10, change: 100 })
  const none = draw(rows, "k", { kind: "number", compare }, "2026-11-10")
  expect(none.comparison!.change).toBeNull()
})

test("sebar: satu titik per baris, diwarnai menurut kolom", () => {
  const settings = { kind: "scatter", x: "i", split: "k" } as const
  const chart = chartOf(view("k", settings), columns)
  expect(chart.title).toBe("Keluar by Masuk")
  const { dots, legend, notes } = scatterData(spending, chart)
  expect(dots.map(({ x, y, color }) => [x, y, color])).toEqual([
    [100, 30, "green"],
    [40, 20, "green"],
  ])
  expect(legend.map((l) => l.label)).toEqual(["Makan"])
  expect(notes).toEqual(["1 row without Masuk or Keluar."])
  const text = chartOf(
    view("k", settings),
    columns.filter((c) => c.type !== "number")
  )
  expect(text.axes).toBeUndefined()
  expect(scatterData(spending, text).dots).toEqual([])
  expect(niceTicks([1010, 1040], 3, false)[0]).toBeGreaterThan(900)
})

test("sumbu tanggal memakai awal bulan, dan tidak melewati isinya", () => {
  const day = (date: string) => Date.parse(date) / 86_400_000
  const axis = (...dates: string[]) => {
    const { ticks, text } = dateTicks(dates.map(day), 6)
    return ticks.map(text)
  }
  expect(axis("2026-01-15", "2026-12-20")).toEqual([
    "Mar 2026",
    "May 2026",
    "Jul 2026",
    "Sep 2026",
    "Nov 2026",
  ])
  expect(axis("2026-12-30", "2027-01-02")).toHaveLength(4)
  expect(dateTicks([day("2026-12-30")], 6).ticks).toHaveLength(3)
})

test("warna per kelompok, dan kolom yang diganti tetap dipakai", () => {
  expect(draw(spending, "k", { color: "group" }).colors).toEqual([
    "green",
    "blue",
  ])
  expect(draw(spending, "k", { color: "red" }).series[0].color).toBe("red")
  const original = view("d", {
    split: "k",
    x: "k",
    second: { measure: "k", calculation: "count" },
    compare: { column: "k", interval: "month" },
  })
  const { chart } = replaceColumn("k", { ...columns[1], id: "baru" })({
    columns,
    views: [original],
  }).views[0]
  expect(chart).toMatchObject({
    split: "baru",
    x: "baru",
    second: { measure: "baru" },
    compare: { column: "baru" },
  })
})
