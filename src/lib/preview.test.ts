import { expect, test } from "vitest"
import type { Blocks } from "./documents"
import { previewOf } from "./preview"

const text = (value: string) => [{ type: "text", text: value, styles: {} }]

test("pratinjau memuat tulisan, daftar, dan gambar sesuai urutannya", () => {
  const blocks = [
    { type: "heading", content: text("Judul") },
    { type: "paragraph", content: [] },
    { type: "numberedListItem", content: text("satu") },
    {
      type: "numberedListItem",
      content: text("dua"),
      children: [
        {
          type: "checkListItem",
          props: { checked: true },
          content: text("beres"),
        },
      ],
    },
    { type: "image", props: { url: "wekanz-file:a/b.png", name: "b.png" } },
    { type: "image", props: { url: "" } },
  ] as unknown as Blocks
  expect(previewOf(blocks)).toEqual([
    { kind: "heading", text: "Judul" },
    { kind: "number", text: "satu", number: 1 },
    { kind: "number", text: "dua", number: 2 },
    { kind: "check", text: "beres", checked: true },
    { kind: "image", url: "wekanz-file:a/b.png" },
  ])
})

test("pratinjau halaman panjang hanya awalnya", () => {
  const blocks = Array.from({ length: 100 }, () => ({
    type: "paragraph",
    content: text("a".repeat(1000)),
  })) as unknown as Blocks
  const items = previewOf(blocks)
  expect(items).toHaveLength(14)
  expect(items[0]).toEqual({ kind: "text", text: "a".repeat(300) })
})
