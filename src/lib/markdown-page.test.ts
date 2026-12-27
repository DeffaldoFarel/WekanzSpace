import { describe, expect, it } from "vitest"
import { readControl } from "./controls"
import type { Blocks } from "./documents"
import { applyMarkdown } from "./markdown-merge"
import {
  MarkdownError,
  blocksToMarkdown,
  comparable,
  markdownToBlocks,
} from "./markdown-page"
import { readText, writeText, type Node } from "./markdown-text"

const text = (value: string, styles: Node = {}): Node => ({
  type: "text",
  text: value,
  styles,
})
const block = (type: string, content?: unknown, more: Node = {}): Node => ({
  type,
  props: {},
  content: typeof content === "string" ? [text(content)] : content,
  children: [],
  ...more,
})
const back = (blocks: Node[]) => {
  const list = blocks as unknown as Blocks
  return comparable(markdownToBlocks(blocksToMarkdown(list), list))
}
const read = (...lines: string[]) =>
  markdownToBlocks(lines.join("\n")) as unknown as Node[]
const write = (...blocks: Node[]) =>
  blocksToMarkdown(blocks as unknown as Blocks)

describe("menulis Markdown", () => {
  it("memakai bentuk yang biasa untuk isi yang biasa", () => {
    const markdown = write(
      block("heading", "Belanja", { props: { level: 2 } }),
      block("paragraph", [
        text("Harga "),
        text("naik", { bold: true }),
        text(" 5 * 3 = 15, lihat nama_file_ini & "),
        {
          type: "link",
          href: "https://a.id/x_y",
          content: [text("sini")],
        },
      ]),
      block("bulletListItem", "Satu", {
        children: [
          block("checkListItem", "Dalam", { props: { checked: true } }),
        ],
      }),
      block("numberedListItem", "Tiga", { props: { start: 3 } }),
      block("numberedListItem", "Empat"),
      block("quote", "Kata orang", { props: { textColor: "red" } }),
      block("divider"),
      block("divider", "", { props: { line: "wavy" } }),
      block("codeBlock", "a\n\tb", { props: { language: "ts" } })
    )
    expect(markdown.split("\n")).toEqual([
      "## Belanja",
      "Harga **naik** 5 * 3 = 15, lihat nama_file_ini & [sini](https://a.id/x_y)",
      "- Satu",
      "\t- [x] Dalam",
      "3. Tiga",
      "4. Empat",
      '> Kata orang {color="red"}',
      "---",
      '--- {style="wavy"}',
      "```ts",
      "a",
      "\tb",
      "```",
    ])
  })

  it("menulis blok buatan sendiri sebagai tag, dengan judul yang ditautkan", () => {
    const blocks = [
      block("callout", "Ingat", {
        props: { icon: "💡", backgroundColor: "blue" },
        children: [block("paragraph", "Isi")],
      }),
      block("database", undefined, {
        props: { databaseId: "t1", viewId: "v1", viewType: "table" },
      }),
      block("paragraph", [
        { type: "pageLink", props: { pageId: "p1" } },
        text(" "),
        { type: "dateMention", props: { date: "2026-12-25", remind: "1" } },
      ]),
      block("actionButton", undefined, {
        id: "b1",
        props: { label: "Bayar", steps: '[{"kind":"page"}]' },
      }),
    ]
    const title = (id: string) => ({ t1: "Tagihan", p1: "Rumah" })[id]
    expect(
      blocksToMarkdown(blocks as unknown as Blocks, { title }).split("\n")
    ).toEqual([
      '<callout icon="💡" background="blue">',
      "\tIngat",
      "\tIsi",
      "</callout>",
      '<database table="t1" view="v1" title="Tagihan"/>',
      '<page id="p1">Rumah</page> <date value="2026-12-25" remind="1"/>',
      '<button label="Bayar" id="b1"/>',
    ])
    expect(back(blocks)).toEqual(comparable(blocks as unknown as Blocks))
  })

  it("menulis tabel biasa seperti tabel Markdown", () => {
    const cell = (value: string, props: Node = {}) => ({
      type: "tableCell",
      props,
      content: [text(value)],
    })
    const table = block("table", {
      type: "tableContent",
      columnWidths: [120, null],
      headerRows: 1,
      rows: [
        { cells: [cell("Nama"), cell("a|b")] },
        { cells: [cell("x", { colspan: 2, backgroundColor: "red" })] },
      ],
    })
    expect(write(table).split("\n")).toEqual([
      "| Nama | a\\|b |",
      "| --- | --- |",
      '| x {background="red" colspan="2"} |',
      '{widths="120,"}',
    ])
    expect(back([table])).toEqual(comparable([table] as unknown as Blocks))
    const plain = block("table", {
      type: "tableContent",
      columnWidths: [null],
      rows: [{ cells: [cell("Satu")] }],
    })
    expect(write(plain, plain)).toBe("| Satu |\n\n| Satu |")
    expect(back([plain, plain])).toHaveLength(2)
  })
})

describe("membaca Markdown", () => {
  it("menerima gaya penulisan yang umum", () => {
    const blocks = read(
      "# Judul",
      "",
      "Kalimat __biasa__ dan _miring_, `kode *x*`, ~~coret~~.",
      "* satu",
      "  * dalam",
      "    lanjutan",
      "+ [ ] tugas",
      "1) pertama",
      "~~~js",
      "let a",
      "~~~",
      "| a | b |",
      "|:--|--:|",
      "| 1 |"
    )
    expect(blocks.map(({ type }) => type)).toEqual([
      "heading",
      "paragraph",
      "bulletListItem",
      "checkListItem",
      "numberedListItem",
      "codeBlock",
      "table",
    ])
    expect(blocks[1].content).toEqual([
      text("Kalimat __biasa__ dan "),
      text("miring", { italic: true }),
      text(", "),
      text("kode *x*", { code: true }),
      text(", "),
      text("coret", { strike: true }),
      text("."),
    ])
    const [inner] = blocks[2].children as Node[]
    expect((inner.children as Node[])[0].type).toBe("paragraph")
    const { rows } = blocks[6].content as { rows: { cells: Node[] }[] }
    expect(rows.map((row) => row.cells.length)).toEqual([2, 2])
    expect(rows[0].cells[1].props).toEqual({ textAlignment: "right" })
  })

  it("penanda yang tidak ditutup tetap menjadi tulisan", () => {
    for (const plain of ["2 * 3", "a ** b", "**buka", "[x] y", "a < b", "$5"]) {
      expect(readText(plain)).toEqual([text(plain)])
    }
  })

  it("menolak yang tidak sah dan menyebut barisnya", () => {
    const wrong: [string[], string][] = [
      [["a", "<callout>", "b"], "Line 2: <callout> is never closed."],
      [["```", "x"], "Line 1: This code block is never closed."],
      [["a", '--- {style="double"}'], "Line 2: There is no divider style"],
      [["</tab>"], "Line 1: </tab> has no matching opening tag."],
      [["<columns>", "<column>", "</column>", "</columns>"], "at least two"],
      [["<tabs>", "halo", "</tabs>"], "Only <tab>"],
      [["a", "<columns><column>b</column></columns>"], "Line 2: Put <columns>"],
      [["<tabs>", '<tab title="A">isi</tab>', "</tabs>"], "separate lines"],
      [['<button label="x" id="tidak-ada"/>'], "no <button> with the ID"],
    ]
    for (const [lines, message] of wrong) {
      expect(() => read(...lines)).toThrow(MarkdownError)
      expect(() => read(...lines)).toThrow(message)
    }
  })

  it("tidak lambat untuk penanda yang tidak pernah ditutup", () => {
    const start = performance.now()
    readText("*a **b [c <b> `d ".repeat(2000))
    expect(performance.now() - start).toBeLessThan(2000)
  })
})

describe("mengganti sebagian halaman", () => {
  const page = [
    block("heading", "Rencana", { id: "h", props: { level: 1 } }),
    block("bookmark", undefined, {
      id: "k",
      props: { url: "https://a.id", title: "A", image: "x.png", loaded: true },
    }),
    block("bulletListItem", "Satu", {
      id: "s",
      children: [block("paragraph", "Dalam", { id: "d" })],
    }),
    block("actionButton", undefined, {
      id: "b",
      props: { label: "Bayar", steps: "[1]" },
    }),
    block("paragraph", [], { id: "akhir" }),
  ]
  const change = (edit: (markdown: string) => string) => {
    const blocks = page as unknown as Blocks
    return applyMarkdown(
      blocks,
      edit(blocksToMarkdown(blocks))
    ) as unknown as Node[]
  }

  it("tanpa perubahan mengembalikan isi yang persis sama", () => {
    expect(change((markdown) => markdown)).toEqual(page)
  })

  it("yang tidak disentuh tetap utuh, yang diubah tetap memakai ID-nya", () => {
    const next = change(
      (markdown) =>
        markdown.replace("Satu", "Dua").replace("Bayar", "Lunasi") + "\nBaru"
    )
    expect(next.map(({ id }) => id).slice(0, 4)).toEqual(["h", "k", "s", "b"])
    expect(next[1]).toEqual(page[1])
    expect(next[2].children).toEqual(page[2].children)
    expect(next[3].props).toEqual({ label: "Lunasi", steps: "[1]" })
    expect(next[4].content).toEqual([text("Baru")])
    expect(next[5]).toEqual(page[4])
  })

  it("blok yang dipindah tetap blok yang sama, yang disalin mendapat ID baru", () => {
    const next = change((markdown) => {
      const lines = markdown.split("\n")
      return [lines[1], lines[0], ...lines.slice(2), lines.at(-1)].join("\n")
    })
    expect(next[0]).toEqual(page[1])
    expect(next[1]).toEqual(page[0])
    const buttons = next.filter(({ type }) => type === "actionButton")
    expect(buttons.map(({ props }) => props)).toEqual([
      page[3].props,
      page[3].props,
    ])
    expect(new Set(next.map(({ id }) => id)).size).toBe(next.length)
  })
})

// ── Halaman acak ─────────────────────────────────────────────────────────────

/** Acak tetapi selalu sama, supaya kegagalannya bisa diulang. */
function randomizer(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T>(items: readonly T[]) =>
    items[Math.floor(next() * items.length)]
  const chance = (part: number) => next() < part
  const many = <T>(max: number, make: () => T) =>
    Array.from({ length: Math.floor(next() * (max + 1)) }, make)
  return { pick, chance, many }
}
type Random = ReturnType<typeof randomizer>

const PIECES = [
  ..."*_`~$<>[](){}|\\#-+!&\"'.:=/ \t",
  ..."abç漢😀19",
  ..."  ",
  "\n",
  "\u00a0",
  "**",
  "~~",
  "$$",
  "---",
  "```",
  "- ",
  "1. ",
  "> ",
  "# ",
  "- [ ] ",
  "&lt;",
  "&#32;",
  "</b>",
  "<br>",
  "<callout>",
  "<empty-block/>",
  "![a](b)",
  "[a](b)",
  '{color="red"}',
  "kata",
  "https://a.id/?x=1&y=2",
]
const STYLES: [string, unknown[]][] = [
  ["bold", [true]],
  ["italic", [true]],
  ["strike", [true]],
  ["underline", [true]],
  ["code", [true]],
  ["textColor", ["red", "blue"]],
  ["backgroundColor", ["yellow"]],
]

function randomContent(random: Random, custom = true): Node[] {
  const { pick, chance, many } = random
  const string = () => many(7, () => pick(PIECES)).join("")
  const styled = () =>
    text(
      string(),
      Object.fromEntries(
        STYLES.filter(() => chance(0.15)).map(([key, values]) => [
          key,
          pick(values),
        ])
      )
    )
  return many(5, (): Node => {
    if (!custom || chance(0.75)) return styled()
    return pick([
      () => ({
        type: "link",
        href: pick(["/p/x", "https://a.id/(b)", 'a b|c"<', "x_y*z*"]),
        content: [text("t"), ...many(2, styled)],
      }),
      () => ({ type: "pageLink", props: { pageId: "p-1" } }),
      () => ({
        type: "dateMention",
        props: { date: "2026-01-02", remind: "" },
      }),
      () => ({ type: "math", content: [text(string() || "x")] }),
      () => ({
        type: "formula",
        props: { formula: `{a/b} > 1 & "${string()}"`, format: '{"a":1}' },
      }),
      () => ({
        type: "control",
        props: readControl({
          id: "c",
          name: string(),
          kind: "select",
          value: string(),
          initial: "",
          options: "a\nb",
          targets: chance(0.5)
            ? '[{"table":"t","column":"c","operator":"is"}]'
            : "",
          max: 5,
          step: 0.5,
          hideName: chance(0.5),
        }),
      }),
    ])()
  })
}

function randomBlock(random: Random, depth: number): Node {
  const { pick, chance, many } = random
  const id = crypto.randomUUID()
  const string = () => many(6, () => pick(PIECES)).join("")
  const children = (inside = depth) =>
    inside > 0 && chance(0.5)
      ? many(3, () => randomBlock(random, inside - 1))
      : []
  const look = {
    ...(chance(0.15) && { textColor: "red" }),
    ...(chance(0.15) && { backgroundColor: "blue" }),
  }
  const align = chance(0.1) ? { textAlignment: "center" } : {}
  const make = (type: string, props: Node = {}, content?: unknown): Node => ({
    id,
    type,
    props,
    content,
    children: children(),
  })
  const words = (type: string, props: Node = {}) =>
    make(type, { ...look, ...align, ...props }, randomContent(random))
  const parts = (type: string, min: number, props: () => Node) =>
    Array.from({ length: min + (chance(0.3) ? 1 : 0) }, () => ({
      id: crypto.randomUUID(),
      type,
      props: props(),
      children: children(depth - 1),
    }))
  const file = (type: string) =>
    make(type, {
      url: pick(["", "wekanz-file:a/b.png", "https://a.id/x (1).png"]),
      name: string(),
      caption: string(),
      ...(chance(0.3) && type !== "file" && { previewWidth: 320 }),
    })
  return pick([
    () => words("paragraph"),
    () => words("paragraph"),
    () => words("bulletListItem"),
    () => words("numberedListItem", chance(0.3) ? { start: 4 } : {}),
    () => words("checkListItem", { checked: chance(0.5) }),
    () => words("toggleListItem"),
    () =>
      words("heading", { level: pick([1, 3, 6]), isToggleable: chance(0.3) }),
    () => make("quote", look, randomContent(random)),
    () => make("callout", { icon: "🎯", ...look }, randomContent(random)),
    () => make("divider", { line: pick(["thin", "thick", "dots"]) }),
    () => make("toc"),
    () =>
      make("codeBlock", { language: pick(["text", "ts", "mermaid"]) }, [
        text(string()),
      ]),
    () => make("diagram", {}, [text(string())]),
    () => make("mathBlock", {}, [text(string())]),
    () => file(pick(["image", "video", "audio", "file"])),
    () =>
      make("bookmark", { url: "https://a.id", title: string(), loaded: true }),
    () => make("embed", { url: string(), height: pick([0, 300]) }),
    () => make("syncedBlock", { syncedId: "s1" }),
    () => make("database", { databaseId: "t", viewId: "", viewType: "board" }),
    () =>
      make("actionButton", { label: string(), steps: string(), look: "{}" }),
    () => make("dashboard", { cards: string() }),
    () =>
      make("dashboard", {
        cards: JSON.stringify(
          Array.from({ length: pick([1, 2]) }, (_, i) => ({
            id: `c${i}`,
            table: string(),
            view: string(),
            ...(chance(0.5) && { wide: true }),
          }))
        ),
      }),
    () => ({
      ...make("columnList"),
      children: parts("column", 2, () => ({ width: pick([1, 1.5]) })),
    }),
    () => ({
      ...make("tabs"),
      children: parts("tab", 1, () => ({ title: string() })),
    }),
    () => {
      const columns = pick([1, 3])
      const cell = () => ({
        type: "tableCell",
        props: { ...look, ...align, colspan: 1, rowspan: 1 },
        content: randomContent(random),
      })
      const row = () => ({ cells: Array.from({ length: columns }, cell) })
      return make("table", look, {
        type: "tableContent",
        columnWidths: Array.from({ length: columns }, () => pick([null, 80])),
        ...(chance(0.5) && { headerRows: pick([1, 2]) }),
        ...(chance(0.2) && { headerCols: 1 }),
        rows: [row(), ...many(3, row)],
      })
    },
  ])()
}

describe("isi acak", () => {
  it("tulisan terbaca kembali persis sama", () => {
    for (let seed = 0; seed < 6000; seed++) {
      const content = randomContent(randomizer(seed))
      for (const cell of [false, true]) {
        const line = writeText(content, { cell })
        expect(line).not.toMatch(/[\n\t]/)
        expect(
          comparable([block("paragraph", readText(line))] as never)
        ).toEqual(comparable([block("paragraph", content)] as never))
      }
    }
  })

  it("halaman terbaca kembali persis sama", () => {
    for (let seed = 0; seed < 3000; seed++) {
      const random = randomizer(seed)
      const blocks = [
        ...random.many(5, () => randomBlock(random, 2)),
        block("paragraph", "akhir"),
      ]
      const expected = comparable(blocks as unknown as Blocks)
      try {
        expect(back(blocks)).toEqual(expected)
      } catch (error) {
        throw new Error(`benih ${seed}: ${write(...blocks)}`, { cause: error })
      }
    }
  })
})
