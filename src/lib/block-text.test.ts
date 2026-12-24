import { expect, test } from "vitest"
import { blocksToText, countText, snippet } from "./block-text"

const text = (value: string) => [{ type: "text", text: value, styles: {} }]

test("mengumpulkan teks dari blok, tautan, tabel, anak, dan keterangan gambar", () => {
  expect(
    blocksToText([
      {
        type: "paragraph",
        content: [
          ...text("Lihat "),
          { type: "link", href: "https://x.id", content: text("situs ini") },
        ],
        children: [{ type: "bulletListItem", content: text("anak") }],
      },
      {
        type: "table",
        content: {
          type: "tableContent",
          rows: [
            {
              cells: [
                text("satu"),
                { type: "tableCell", content: text("dua") },
              ],
            },
          ],
        },
      },
      { type: "image", props: { name: "foto.png", caption: "Liburan" } },
      { type: "divider" },
    ])
  ).toBe("Lihat situs ini\nanak\nsatu dua\nfoto.png Liburan")
  expect(blocksToText(null)).toBe("")
})

test("cuplikan menampilkan bagian yang cocok", () => {
  const long = `${"awal ".repeat(30)}anggaran rapat ${"akhir ".repeat(30)}`
  expect(snippet(long, "Anggaran")).toContain("anggaran rapat")
  expect(snippet("pendek", "xyz")).toBe("pendek")
})

test("jumlah kata tidak menghitung tanda baca yang berdiri sendiri", () => {
  expect(countText("Anak-anak bermain – di taman.\nSelesai 👍")).toEqual({
    words: 5,
    characters: 38,
  })
  expect(countText("")).toEqual({ words: 0, characters: 0 })
})
