import { expect, test } from "vitest"
import { findHeadings } from "./headings"

const text = (value: string) => ({ type: "text", text: value, styles: {} })
const heading = (id: string, level: number, content: unknown[]) => ({
  id,
  type: "heading",
  props: { level },
  content,
  children: [] as unknown[],
})

test("judul dikumpulkan berurutan, termasuk yang ada di dalam blok lain", () => {
  const nested = { ...heading("b", 3, [text("Dalam")]) }
  const found = findHeadings([
    { ...heading("a", 1, [text("Satu "), text("tebal")]), children: [nested] },
    {
      id: "p",
      type: "paragraph",
      content: [text("bukan judul")],
      children: [],
    },
    {
      id: "c",
      type: "callout",
      content: [],
      children: [heading("d", 2, [text("Di sorotan")])],
    },
  ])
  expect(found.map((h) => [h.id, h.level])).toEqual([
    ["a", 1],
    ["b", 3],
    ["d", 2],
  ])
})

test("judul kosong dilewati; tautan halaman tetap terbaca", () => {
  const link = { type: "pageLink", props: { pageId: "x" } }
  const href = {
    type: "link",
    href: "https://a.test",
    content: [text("situs")],
  }
  expect(
    findHeadings([
      heading("a", 1, []),
      heading("b", 1, [text("  ")]),
      heading("c", 1, [link, href]),
    ])
  ).toEqual([
    {
      id: "c",
      level: 1,
      parts: [
        { type: "pageLink", pageId: "x" },
        { type: "text", text: "situs" },
      ],
    },
  ])
})
