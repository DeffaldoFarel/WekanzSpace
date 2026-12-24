import { describe, expect, test } from "vitest"
import { plainBlocks, rewriteBlocks } from "./blocks"
import { resizeRange } from "./calendar"
import {
  chartCalculations,
  chartData,
  chartOf,
  niceTicks,
  timelineSpan,
} from "./chart"
import { moveCard, parseCards } from "./dashboard"
import type { Blocks } from "./documents"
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
  { id: "title", name: "Nama", type: "title" },
  {
    id: "s",
    name: "Status",
    type: "select",
    options: [
      { id: "b", name: "Belum", color: "gray" },
      { id: "x", name: "Selesai", color: "green" },
    ],
  },
  { id: "d", name: "Tanggal", type: "date" },
  { id: "n", name: "Harga", type: "number" },
  { id: "t", name: "Toko", type: "text" },
  { id: "tombol", name: "Beres", type: "button" },
]
const row = (values: Values, title = ""): Row => ({
  page: { id: "r", title } as Page,
  values,
})
const view = (column?: string, chart: Partial<ChartSettings> = {}) => ({
  ...newView("chart", { columns: [], views: [] }),
  column,
  chart: {
    kind: "bar",
    interval: "month",
    calculation: "count",
    ...chart,
  } as ChartSettings,
})
const draw = (
  rows: Row[],
  column?: string,
  settings: Partial<ChartSettings> = {}
) => {
  const chart = chartOf(view(column, settings), columns)
  const { points, notes } = chartData(rows, chart)
  return { list: points.map((p) => [p.label, p.value]), notes, chart, points }
}
const sum = { measure: "n", calculation: "sum" }

describe("grafik", () => {
  test("bawaannya jumlah baris per pilihan, menurut urutan pilihannya", () => {
    const { list, chart } = draw([
      row({ s: "x" }),
      row({ s: "x" }),
      row({}),
      row({ s: "b" }),
    ])
    expect(list).toEqual([
      ["Belum", 1],
      ["Selesai", 2],
      ["Tanpa Status", 1],
    ])
    expect(chart.title).toBe("Jumlah baris per Status")
  })

  test("waktu yang kosong tetap ada, dan yang tanpa tanggal disebutkan", () => {
    const rows = [
      row({ d: "2026-10-31/2026-11-05", n: 5 }),
      row({ d: "2026-12-24T09:00", n: 2.5 }),
      row({ d: "2026-12-01", n: 1 }),
      row({ n: 100 }),
    ]
    const monthly = draw(rows, "d", sum)
    expect(monthly.list).toEqual([
      ["Oktober 2026", 5],
      ["November 2026", 0],
      ["Desember 2026", 3.5],
    ])
    expect(monthly.notes).toEqual(["1 baris tanpa Tanggal."])
    expect(monthly.chart.title).toBe("Total Harga per bulan")
    const average = draw(rows, "d", { ...sum, calculation: "average" })
    expect(average.list[1]).toEqual(["November 2026", null])
    expect(draw(rows, "d", { interval: "year" }).list).toEqual([["2026", 3]])
    // Minggu dimulai hari Minggu, seperti di kalender.
    expect(
      draw(rows.slice(1, 2), "d", { interval: "week" }).points[0].key
    ).toBe("2026-12-20")
  })

  test("rentang yang sangat panjang dipotong ke yang terakhir", () => {
    const { points, notes } = draw(
      [row({ d: "0001-01-01" }), row({ d: "2026-12-24" })],
      "d",
      { interval: "day" }
    )
    expect(points).toHaveLength(120)
    expect(points.at(-1)!.key).toBe("2026-12-24")
    expect(notes).toEqual(["Hanya 120 hari terakhir."])
  })

  test("teks diurutkan menurut besarnya, dan sisanya digabung", () => {
    const rows = Array.from({ length: 8 }, (_, i) =>
      row({ t: `Toko ${i}`, n: i })
    )
    const pie = draw(rows, "t", { ...sum, kind: "pie" })
    // "Toko 0" bernilai nol, jadi tidak punya potongan.
    expect(pie.list).toEqual([
      ["Toko 7", 7],
      ["Toko 6", 6],
      ["Toko 5", 5],
      ["Toko 4", 4],
      ["Toko 3", 3],
      ["Lainnya (2)", 3],
    ])
    // Garis mengikuti urutan barisnya.
    const line = draw(rows, "t", { ...sum, kind: "line" })
    expect(line.list[0]).toEqual(["Toko 0", 0])
    const negative = draw([row({ t: "A", n: -1 })], "t", {
      ...sum,
      kind: "pie",
    })
    expect(negative.list).toEqual([])
    expect(negative.notes).toHaveLength(1)
  })

  test("satu angka, juga persentase", () => {
    const rows = [row({ s: "x" }), row({ s: "b" })]
    const { chart, list } = draw(rows, undefined, {
      kind: "number",
      measure: "s",
      calculation: "percentIs:x",
    })
    expect(chart.title).toBe("Persen Selesai")
    expect(chart.format(list[0][1])).toBe("50%")
  })

  test("pengaturan yang sudah tidak berlaku diganti yang masuk akal", () => {
    expect(chartOf(view("hilang"), columns).group.id).toBe("s")
    expect(chartOf(view("tombol"), columns).group.id).toBe("s")
    expect(
      chartOf(view("s", { measure: "hilang" }), columns).measure
    ).toBeUndefined()
    // Rata-rata tidak bisa menjadi potongan lingkaran.
    const pie = view("s", { ...sum, calculation: "average", kind: "pie" })
    expect(chartOf(pie, columns).calculation).toBe("sum")
    const ids = chartCalculations("bar", columns[2]).map(([id]) => id)
    expect(ids).not.toContain("earliest")
  })

  test("kolom yang berganti jenis tetap dipakai grafiknya", () => {
    const original = view("n", sum)
    const next = replaceColumn("n", { ...columns[3], id: "baru" })({
      columns,
      views: [original],
    }).views[0]
    expect(next.column).toBe("baru")
    expect(next.chart!.measure).toBe("baru")
    expect(original.column).toBe("n")
  })
})

test("angka di sumbu bulat dan memuat semua nilai", () => {
  expect(niceTicks([3, 1])).toEqual([0, 1, 2, 3])
  expect(niceTicks([97])).toEqual([0, 50, 100])
  expect(niceTicks([0.3])).toEqual([0, 0.1, 0.2, 0.3])
  expect(niceTicks([-5, 10])).toEqual([-5, 0, 5, 10])
  expect(niceTicks([])).toEqual([0, 1])
  expect(niceTicks([null, 0])).toEqual([0, 1])
})

test("ujung rentang digeser tanpa melewati ujung lainnya", () => {
  expect(resizeRange("2026-12-24", "end", 3)).toBe("2026-12-24/2026-12-27")
  expect(resizeRange("2026-12-24", "end", -3)).toBe("2026-12-24")
  expect(resizeRange("2026-12-24", "start", -2)).toBe("2026-12-22/2026-12-24")
  const range = "2026-12-24T09:00/2026-12-26T10:00"
  expect(resizeRange(range, "end", 1)).toBe("2026-12-24T09:00/2026-12-27T10:00")
  expect(resizeRange(range, "start", 9)).toBe("2026-12-26T10:00")
})

test("rentang linimasa", () => {
  const month = timelineSpan("2027-02", "month")
  expect(month.marks).toHaveLength(28)
  expect(month.end).toBe("2027-03-01")
  const quarter = timelineSpan("2026-12", "quarter")
  expect(quarter.months).toEqual(["2026-12", "2027-01", "2027-02"])
  expect(quarter.marks[0]).toEqual({ day: "2026-12-06", label: "6" })
  expect(timelineSpan("2026-01", "year").marks).toEqual([])
})

test("kartu ringkasan", () => {
  const cards = [
    { id: "1", table: "a", view: "v" },
    { id: "2", table: "b", view: "w", wide: true },
  ]
  expect(parseCards(JSON.stringify([...cards, { id: 3 }, null]))).toEqual(cards)
  expect(parseCards("rusak{")).toEqual([])
  expect(moveCard(cards, "2", -1).map((c) => c.id)).toEqual(["2", "1"])
  expect(moveCard(cards, "2", 1)).toBe(cards)

  const blocks = [
    { type: "dashboard", props: { cards: JSON.stringify(cards) } },
  ] as unknown as Blocks
  const copy = rewriteBlocks(blocks, { database: (id) => `${id}2` })
  const props = (copy as unknown as { props: { cards: string } }[])[0].props
  expect(parseCards(props.cards).map((c) => c.table)).toEqual(["a2", "b2"])
  expect(plainBlocks(blocks)).toHaveLength(2)
})
