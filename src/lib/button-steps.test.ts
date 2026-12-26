import { describe, expect, test } from "vitest"
import { BUTTON, rewriteBlocks } from "./blocks"
import {
  isStepReady,
  movePageButton,
  pageButtonProps,
  readPageButton,
} from "./button-steps"
import {
  controlPlace,
  controlSource,
  initialSource,
  readControl,
} from "./controls"
import { tableCsv } from "./export-files"
import type { Page } from "./page-tree"
import {
  formulaFilter,
  isOff,
  type Column,
  type Step,
  type Values,
} from "./table"
import { Tables } from "./tables"

const old = { label: "Catat", action: "page", source: "jurnal", target: "p1" }

test("langkah baru: kelengkapannya, dan salinannya", () => {
  const ready = (step: Step) => isStepReady(step, true)
  expect(ready({ kind: "export", table: "" })).toBe(false)
  expect(ready({ kind: "export", table: "a" })).toBe(true)
  expect(ready({ kind: "push", button: "" })).toBe(false)
  expect(ready({ kind: "push", button: "b", table: "" })).toBe(false)
  expect(ready({ kind: "push", button: "b" })).toBe(true)
  expect(ready({ kind: "copyPage", page: "" })).toBe(false)
  expect(ready({ kind: "reset" })).toBe(true)

  const steps: Step[] = [
    { kind: "copyPage", page: "p1" },
    { kind: "export", table: "p1", filters: [formulaFilter("{p1/n} > 1")] },
    { kind: "push", table: "p1", button: "b" },
    { kind: "push", button: "blok" },
    { kind: "reset", control: "c" },
  ]
  const props = pageButtonProps({ label: "Semua", steps, look: {} })
  const move = (id: string) => (id === "p1" ? "p2" : id)
  expect(readPageButton(movePageButton(props, move)).steps).toEqual([
    { kind: "copyPage", page: "p2" },
    {
      kind: "export",
      table: "p2",
      filters: [
        { ...formulaFilter("{p2/n} > 1"), id: expect.any(String) as string },
      ],
    },
    { kind: "push", table: "p2", button: "b" },
    { kind: "push", button: "blok" },
    { kind: "reset", control: "c" },
  ])
})

test("nilai awal kontrol mengikuti jenis dan batasnya", () => {
  const initial = (props: object) => initialSource(readControl(props))
  expect(initial({ kind: "slider", min: 2, max: 9, initial: "50" })).toBe("9")
  expect(initial({ kind: "slider", min: 2, max: 9 })).toBe("2")
  expect(initial({ kind: "checkbox" })).toBe("false")
  expect(initial({ kind: "select", options: "A\nB", initial: "B" })).toBe("B")
  expect(initial({ kind: "select", options: "A", initial: "B" })).toBe("")
  expect(initial({ kind: "text", initial: "halo" })).toBe("halo")
})

test("ekspor baris: kolom tombol tidak ikut, dan koma tetap satu isi", () => {
  const columns: Column[] = [
    { id: "title", name: "Name", type: "title" },
    { id: "n", name: "Stok", type: "number" },
    { id: "b", name: "Tekan", type: "button" },
  ]
  const page = { id: "r", title: "Kopi, bubuk" } as Page
  expect(tableCsv(columns, [{ page, values: { n: 5 } }])).toBe(
    '\ufeffName,Stok\r\n"Kopi, bubuk",5\r\n'
  )
})

describe("pengaturan tombol di halaman", () => {
  test("tombol lama menjadi satu langkah yang membuka hasilnya", () => {
    expect(readPageButton(old).steps).toEqual([
      { kind: "page", parent: "p1", template: "jurnal", open: true },
    ])
    expect(
      readPageButton({ ...old, action: "row", source: "", target: "t1" }).steps
    ).toEqual([{ kind: "add", table: "t1", values: [], open: true }])
  })

  test("yang disimpan terbaca sama, dan yang rusak tidak mengacaukan", () => {
    const button = {
      label: "Catat",
      steps: [{ kind: "open", url: "example.com" } satisfies Step],
      look: { color: "red" as const, confirm: "" },
    }
    expect(readPageButton(pageButtonProps(button))).toEqual(button)
    const cleared = { ...button, steps: [], look: {} }
    expect(readPageButton(pageButtonProps(cleared))).toEqual(cleared)
    expect(readPageButton({ ...old, look: "{", steps: "5" }).look).toEqual({})
    expect(readPageButton({}).steps).toEqual([])
  })

  test("salinan halaman memakai tabel dan rumus salinannya", () => {
    const props = pageButtonProps({
      label: "Ubah",
      steps: [
        {
          kind: "change",
          table: "a",
          filters: [formulaFilter("{x} > sum({a/n})")],
          values: [{ column: "n", kind: "formula", value: "{button:c}" }],
        },
        { kind: "add", table: "a", values: [], template: "tpl" },
        { kind: "page", parent: "p1" },
        { kind: "delete", table: "lain" },
      ],
      look: {
        label: "count({a/n})",
        message: { kind: "formula", value: "sum({a/n})" },
      },
    })
    const ids: Record<string, string> = { a: "b", tpl: "tpl2", p1: "p2" }
    const move = (id: string) => ids[id] ?? id
    const moved = readPageButton(movePageButton(props, move))
    expect(moved.look).toEqual({
      label: "count({b/n})",
      message: { kind: "formula", value: "sum({b/n})" },
    })
    expect(moved.steps).toMatchObject([
      {
        table: "b",
        filters: [{ formula: "{x} > sum({b/n})" }],
        values: [{ value: "{button:c}" }],
      },
      { table: "b", template: "tpl2" },
      { parent: "p2" },
      { table: "lain" },
    ])
    const [block] = rewriteBlocks(
      [{ type: BUTTON, props: old }] as unknown as Parameters<
        typeof rewriteBlocks
      >[0],
      { database: move }
    ) as { props: unknown }[]
    expect(readPageButton(block.props).steps).toMatchObject([{ parent: "p2" }])
  })

  test("langkah yang belum lengkap", () => {
    expect(isStepReady({ kind: "delete" })).toBe(true)
    // Di halaman tidak ada baris yang ditekan.
    expect(isStepReady({ kind: "delete" }, true)).toBe(false)
    expect(isStepReady({ kind: "delete", table: "a" }, true)).toBe(true)
    expect(isStepReady({ kind: "show", table: "" })).toBe(false)
    expect(isStepReady({ kind: "open", formula: "" })).toBe(false)
    expect(
      isStepReady({ kind: "copy", content: { kind: "set", value: null } })
    ).toBe(false)
  })
})

describe("rumus tombol", () => {
  const TODAY = "2026-12-25"
  const page = (id: string, parent: string): Page => ({
    id,
    title: id,
    parent,
    position: "a",
    trashedAt: null,
    created: TODAY,
    updated: TODAY,
  })
  const columns = (look: Column["look"]): Column[] => [
    { id: "title", name: "Name", type: "title" },
    { id: "stok", name: "Stok", type: "number" },
    { id: "jual", name: "Jual", type: "button", steps: [], look },
  ]
  const values: Record<string, Values> = { Kopi: { stok: 2 }, Teh: { stok: 0 } }
  const pages = [
    page("barang", "x"),
    page("Kopi", "barang"),
    page("Teh", "barang"),
  ]
  const tablesOf = (list: Column[]) =>
    new Tables([{ id: "barang", columns: list }], pages)
  const state = (look: Column["look"], row: number) => {
    const tables = tablesOf(columns(look))
    return tables
      .reader((_, id) => values[id], TODAY)
      .row("barang", tables.rowPages("barang")[row]).values.jual
  }

  test("tulisan dan matinya dihitung di tiap baris", () => {
    const look = { label: '"Jual " + {title}', disabled: "{stok} < 1" }
    expect(state(look, 0)).toEqual(["Jual Kopi", ""])
    expect(state(look, 1)).toEqual(["Jual Teh", "disabled"])
    // Tanpa rumus tidak ada yang perlu dihitung.
    expect(state({ color: "red" }, 0)).toBeUndefined()
  })

  test("Disable if yang rusak dilaporkan", () => {
    const error = (disabled: string) =>
      tablesOf(columns({ disabled })).columns("barang")[2].error
    expect(error("{stok} < 1")).toBeUndefined()
    expect(error("{stok} + 1")).toContain("true or false")
    expect(error("{hilang} < 1")).toContain("deleted")
  })

  test("kotak centang mati menurut rumusnya, yang boleh membacanya sendiri", () => {
    const list = (disabled: string): Column[] => [
      { id: "title", name: "Name", type: "title" },
      { id: "stok", name: "Stok", type: "number" },
      { id: "habis", name: "Habis", type: "checkbox", look: { disabled } },
    ]
    const off = (disabled: string) => {
      const tables = tablesOf(list(disabled))
      const reader = tables.reader(
        (_, id) => ({ ...values[id], habis: id === "Teh" }),
        TODAY
      )
      const column = tables.columns("barang")[2]
      // Isinya sendiri tidak pernah rusak karena syaratnya.
      expect(column.error).toBeUndefined()
      return tables
        .rowPages("barang")
        .map((page) => isOff(reader.row("barang", page), column))
    }
    expect(off("{stok} > 0")).toEqual([true, false])
    expect(off("{habis}")).toEqual([false, true])
    expect(off("{hilang} > 0")).toEqual([false, false])
    const problem = (disabled: string) => {
      const columns = list(disabled)
      return tablesOf(columns).off("barang", columns[2])?.error
    }
    expect(problem("{stok} > 0")).toBeUndefined()
    expect(problem("{stok} + 1")).toContain("true or false")
    expect(problem("{hilang} > 0")).toContain("deleted")
  })

  test("tabel lain yang dibaca tulisannya ikut dimuat", () => {
    const tables = new Tables(
      [
        { id: "barang", columns: columns({ label: "count({lain/stok})" }) },
        { id: "lain", columns: columns(undefined) },
      ],
      [...pages, page("lain", "x")]
    )
    expect(tables.needs("barang").sort()).toEqual(["barang", "lain"])
  })

  test("baris yang diubah tombol di halaman membaca kontrolnya", () => {
    const control = readControl({
      id: "c",
      name: "Tambah",
      kind: "slider",
      value: "5",
    })
    const place = controlPlace([control])
    const tables = tablesOf(columns(undefined))
    const reader = tables.reader((_, id) => values[id], TODAY)
    const { formula } = tables.expression(
      "barang",
      "{stok} + {button:c}",
      place.controls
    )
    const row = { table: "barang", page: pages[1] }
    expect(reader.evaluate(row, formula!, place)).toBe(7)
    const own = tables.placed({ button: place.controls }, "{c} * 2")
    expect(reader.evaluate(place, own.formula!)).toBe(10)
    expect(
      tables.placed({ table: "barang", button: [] }, "{button:c}").error
    ).toContain("control")
    expect(controlSource(control, 500)).toBe("100")
    expect(controlSource(control, null)).toBe("0")
  })

  test("langkahnya mengikuti kolom yang jenisnya diganti", () => {
    const [name, stok] = columns(undefined)
    const tables = tablesOf([name, { ...stok, id: "baru", was: ["stok"] }])
    expect(
      tables.currentSteps([
        {
          kind: "change",
          table: "barang",
          filters: [formulaFilter("{stok} > {button:c}")],
          values: [
            { column: "stok", kind: "formula", value: "{stok} + {button:c}" },
          ],
        },
        { kind: "copy", content: { kind: "formula", value: "{c}" } },
      ])
    ).toMatchObject([
      {
        filters: [{ formula: "{baru} > {button:c}" }],
        values: [{ column: "baru", value: "{baru} + {button:c}" }],
      },
      { content: { value: "{c}" } },
    ])
  })
})
