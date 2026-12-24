import { expect, test } from "vitest"
import { FILE_SCHEME, plainBlocks, rewriteBlocks } from "./blocks"
import type { Blocks } from "./documents"

const blocks = [
  {
    type: "callout",
    props: { icon: "💡" },
    content: [{ type: "text", text: "Hari {hari}", styles: {} }],
    children: [
      { type: "database", props: { databaseId: "a", viewId: "v" } },
      { type: "image", props: { url: `${FILE_SCHEME}1/x.png` } },
    ],
  },
] as unknown as Blocks

test("hanya bagian yang diminta yang diganti", () => {
  expect(rewriteBlocks(blocks, {})).toEqual(blocks)
  const [callout] = rewriteBlocks(blocks, {
    text: (text) => text.replace("{hari}", "Senin"),
    database: (id) => `${id}-salinan`,
  }) as unknown as (typeof blocks)[number][]
  expect(callout.content).toEqual([
    { type: "text", text: "Hari Senin", styles: {} },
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
      ["a ", "24 Des 2026"],
      ["b ", "24 Des 2026"],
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
