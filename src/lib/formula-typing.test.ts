import { expect, test } from "vitest"
import {
  FUNCTIONS,
  columnLabels,
  compile,
  namedTables,
  toStored,
  type FormulaTable,
} from "./formula"
import {
  accept,
  pairTyped,
  piecesOf,
  suggestionsFor,
  typingAt,
  type Change,
  type Sources,
} from "./formula-typing"
import type { Column } from "./table"

const column = (id: string, name: string, type: Column["type"] = "number") =>
  ({ id, name, type }) as Column
const columns = [
  column("p", "Price"),
  column("u", "Unit price"),
  column("b", "Run", "button"),
]
const others: FormulaTable[] = [
  { id: "o", name: "Orders", columns: [column("t", "Total")] },
]
const sources: Sources = {
  columns,
  tables: namedTables(others),
  labels: columnLabels(columns, others),
}

/** Teks dengan "|" sebagai kursor. */
const at = (marked: string) => {
  const caret = marked.indexOf("|")
  return { text: marked.replace("|", ""), caret }
}
const typing = (marked: string) => {
  const { text, caret } = at(marked)
  return typingAt(text, caret)
}
const labels = (marked: string) =>
  suggestionsFor(typing(marked), sources).map((s) => s.label)
const show = (text: string, { from, to, insert, caret }: Change) => {
  const next = text.slice(0, from) + insert + text.slice(to)
  return `${next.slice(0, caret)}|${next.slice(caret)}`
}
const choose = (marked: string, label: string) => {
  const { text, caret } = at(marked)
  const now = typingAt(text, caret)
  const found = suggestionsFor(now, sources).find((s) => s.label === label)!
  return show(text, accept(text, [caret, caret], now, found))
}
const press = (marked: string, key: string) => {
  const { text, caret } = at(marked)
  const change = pairTyped(text, [caret, caret], key)
  return change && show(text, change)
}

test("potongannya menutup seluruh rumus, juga yang belum selesai", () => {
  for (const text of [
    'round([Price] * 1.5, 2) + "a ) b"',
    '[Unit pri + "belum',
    "“x” ≥ Orders.Total\n+ 2",
    "",
  ]) {
    expect(
      piecesOf(text)
        .map(({ from, to }) => text.slice(from, to))
        .join("")
    ).toBe(text)
  }
})

test("tahu isian fungsi yang sedang ditulis", () => {
  const call = (marked: string) => {
    const { call } = typing(marked)
    return call && `${call.info.names[0]} ${call.argument}`
  }
  expect(call("round(|)")).toBe("round 0")
  expect(call("round([Price], |)")).toBe("round 1")
  expect(call("round(sum(1, 2, |3), 2)")).toBe("sum 2")
  expect(call("round(sum(1, 2), |2)")).toBe("round 1")
  expect(call('round((1 + 2|), ",")')).toBe("round 0")
  expect(call("round(1, 2)|")).toBeUndefined()
  expect(typing("a + (1 + (2)|)").pair).toEqual([4, 12])
  expect(typing("map([Orders.Total], |)").items).toBe(true)
  expect(typing("map(|)").items).toBe(false)
})

test("saran mengikuti kata di kursor", () => {
  expect(labels("pri|").slice(0, 2)).toEqual(["Price", "Unit price"])
  expect(labels("rou|")[0]).toBe("round")
  // Tombol tidak punya isi, dan kolom tabel lain ikut dicari.
  expect(labels("run|")).not.toContain("Run")
  expect(labels("tot|")).toContain("Orders.Total")
  expect(labels("[Orders.|]")).toEqual(["Orders.Total"])
  expect(labels("[|]")).toEqual(["Price", "Unit price", "Orders"])
  expect(labels("decimals|")).toEqual(["round"])
  // Sesudah sebuah nilai hanya penghubung yang masuk akal.
  expect(labels("[Price] an|")).toEqual(["and"])
  expect(labels("map([Orders.Total], it|)")[0]).toBe("item")
  expect(typing('"pri|"').word).toBeUndefined()
})

test("saran menggantikan kata yang ditulis", () => {
  expect(choose("1 + pri|", "Price")).toBe("1 + [Price]|")
  expect(choose("[pri|] * 2", "Unit price")).toBe("[Unit price]| * 2")
  expect(choose("rou|", "round")).toBe("round(|)")
  expect(choose("rou|(1.23)", "round")).toBe("round(|1.23)")
  expect(choose("tod|", "today")).toBe("today()|")
  expect(choose("sum(ord|)", "Orders")).toBe("sum([Orders.|])")
  expect(choose("sum([Orders.|])", "Orders.Total")).toBe("sum([Orders.Total]|)")
})

test("kurung dan kutip menutup sendiri", () => {
  expect(press("round|", "(")).toBe("round(|)")
  expect(press("round(1|)", ")")).toBe("round(1)|")
  // Yang ini masih kurang satu kurung.
  expect(press("round((1|)", ")")).toBeUndefined()
  expect(press("|", '"')).toBe('"|"')
  expect(press('"a|"', '"')).toBe('"a"|')
  expect(press('"a (|"', "(")).toBeUndefined()
  expect(press("[Price|]", "]")).toBe("[Price]|")
  expect(press("|123", "(")).toBeUndefined()
  expect(press("round(|)", "Backspace")).toBe("round|")
  expect(press('"|"', "Backspace")).toBe("|")
  expect(press('"a"|"b"', "Backspace")).toBeUndefined()
  const wrapped = pairTyped("1 + 2", [0, 5], "(")!
  expect(show("1 + 2", wrapped)).toBe("(1 + 2)|")
})

test("nama tanpa kurung siku juga dikenal", () => {
  const { labels } = sources
  expect(toStored("price * 2", labels)).toBe("{p} * 2")
  expect(toStored("sum(Orders.Total)", labels)).toBe("sum({o/t})")
  expect(toStored('"price" + [Price]', labels)).toBe('"price" + {p}')
  const own = columnLabels([column("r", "Round"), column("i", "Item")])
  expect(toStored("round(Round, 1)", own)).toBe("round({r}, 1)")
  // Kata yang punya arti sendiri tetap memerlukan kurung.
  expect(toStored("item + [Item]", own)).toBe("item + {i}")
})

test("setiap fungsi punya contoh yang benar", () => {
  const orders = ["Total", "Status", "Name"]
  const example = columnLabels(
    [column("period", "Period", "date")],
    [
      {
        id: "orders",
        name: "Orders",
        columns: orders.map((name) =>
          column(name, name, name === "Total" ? "number" : "text")
        ),
      },
    ]
  )
  for (const { names, example: source } of FUNCTIONS) {
    expect(source).toContain(`${names[0]}(`)
    const stored = toStored(source, example)
    expect(() =>
      compile(stored, (id) => ({
        type:
          id === "period" ? "date" : id === "orders/Total" ? "number" : "text",
      }))
    ).not.toThrow()
  }
})
