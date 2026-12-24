import { expect, test } from "vitest"
import {
  FILE_SCHEME,
  inlineSynced,
  plainBlocks,
  rewriteBlocks,
  syncedRefs,
} from "./blocks"
import type { Blocks } from "./documents"

const blocks = [
  {
    type: "callout",
    props: { icon: "💡" },
    content: [{ type: "text", text: "Day {day}", styles: {} }],
    children: [
      { type: "database", props: { databaseId: "a", viewId: "v" } },
      { type: "image", props: { url: `${FILE_SCHEME}1/x.png` } },
    ],
  },
] as unknown as Blocks

test("hanya bagian yang diminta yang diganti", () => {
  expect(rewriteBlocks(blocks, {})).toEqual(blocks)
  const [callout] = rewriteBlocks(blocks, {
    text: (text) => text.replace("{day}", "Monday"),
    database: (id) => `${id}-salinan`,
  }) as unknown as (typeof blocks)[number][]
  expect(callout.content).toEqual([
    { type: "text", text: "Day Monday", styles: {} },
  ])
  expect(callout.children).toEqual([
    { type: "database", props: { databaseId: "a-salinan", viewId: "v" } },
    { type: "image", props: { url: `${FILE_SCHEME}1/x.png` } },
  ])
})

test("di luar aplikasi, isi kolom berurutan dan tanggal menjadi tulisan", () => {
  const paragraph = (text: string) => ({
    type: "paragraph",
    props: {},
    content: [
      { type: "text", text, styles: {} },
      { type: "dateMention", props: { date: "2026-12-24", remind: "0" } },
    ],
    children: [],
  })
  const column = (text: string) => ({
    type: "column",
    props: { width: 1 },
    children: [paragraph(text)],
  })
  const plain = plainBlocks([
    { type: "columnList", props: {}, children: [column("a "), column("b ")] },
  ] as unknown as Blocks) as unknown as ReturnType<typeof paragraph>[]
  expect(plain.map((b) => b.content.map((c) => "text" in c && c.text))).toEqual(
    [
      ["a ", "Dec 24, 2026"],
      ["b ", "Dec 24, 2026"],
    ]
  )
})

test("tautan ke sebuah blok tetap dikenali sebagai tautan halaman", () => {
  const ids: string[] = []
  rewriteBlocks(
    [{ content: [{ type: "link", href: "/p/a1#b2" }] }] as unknown as Blocks,
    {
      page: (id, original) => {
        ids.push(id)
        return original
      },
    }
  )
  expect(ids).toEqual(["a1"])
})

const line = (text: string) => ({
  type: "paragraph",
  props: {},
  content: [{ type: "text", text, styles: {} }],
  children: [],
})
const texts = (blocks: Blocks) =>
  (blocks as unknown as ReturnType<typeof line>[]).map(
    (block) => block.content[0].text
  )

test("di luar aplikasi, tiap tab menjadi judul bagian", () => {
  const tab = (title: string, text: string) => ({
    type: "tab",
    props: { title },
    children: [line(text)],
  })
  const plain = plainBlocks([
    { type: "tabs", props: {}, children: [tab("A", "a"), tab("", "b")] },
  ] as unknown as Blocks)
  expect(texts(plain)).toEqual(["A", "a", "Untitled", "b"])
})

test("synced block diganti isinya, tanpa berputar pada dirinya sendiri", () => {
  const synced = (syncedId: string) => ({
    type: "syncedBlock",
    props: { syncedId },
    children: [],
  })
  const page = [
    line("awal"),
    { type: "tabs", props: {}, children: [synced("s1")] },
    synced("s1"),
    synced("hilang"),
  ] as unknown as Blocks
  expect(syncedRefs(page)).toEqual(["s1", "hilang"])
  const contents = new Map<string, Blocks>([
    ["s1", [line("satu"), synced("s2")] as unknown as Blocks],
    ["s2", [line("dua"), synced("s1")] as unknown as Blocks],
  ])
  const [first, tabs, ...rest] = inlineSynced(page, contents) as unknown as [
    ReturnType<typeof line>,
    { children: Blocks },
    ...ReturnType<typeof line>[],
  ]
  expect(texts([first] as unknown as Blocks)).toEqual(["awal"])
  expect(texts(tabs.children)).toEqual(["satu", "dua"])
  expect(texts(rest as unknown as Blocks)).toEqual(["satu", "dua"])
})
