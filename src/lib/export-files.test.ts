import { expect, test } from "vitest"
import { FILE_SCHEME } from "./blocks"
import { blocksToText } from "./block-text"
import type { Blocks } from "./documents"
import { exportFiles, relativeLink, safeName, toCsv } from "./export-files"
import { buildTree, type Page } from "./page-tree"
import type { Snapshot } from "./snapshot"
import type { Values } from "./table"

const page = (id: string, title: string, parent: string | null = null) =>
  ({ id, title, parent, position: id, trashedAt: null }) as Page
const text = (value: string) => ({ type: "text", text: value, styles: {} })
const paragraph = (...content: unknown[]) => ({
  type: "paragraph",
  content,
  children: [],
})
const mention = (pageId: string) => ({ type: "pageLink", props: { pageId } })

function snapshot(
  pages: Page[],
  contents: Record<string, unknown[]>,
  root?: string
): Snapshot {
  const tree = buildTree(pages)
  return {
    roots: root ? tree.filter((node) => node.id === root) : tree,
    pages,
    contents: new Map(Object.entries(contents)) as Map<string, Blocks>,
    databases: new Map(),
    values: new Map(),
  }
}

/** Cukup untuk melihat teks dan tujuan tautannya. */
const markdown = (blocks: Blocks) =>
  JSON.stringify(blocks).includes('"href"') ||
  JSON.stringify(blocks).includes('"url"')
    ? JSON.stringify(blocks)
    : blocksToText(blocks)

const byPath = (files: ReturnType<typeof exportFiles>) =>
  Object.fromEntries(
    files.map((file) => [file.path, "text" in file ? file.text : file.url])
  )

test("nama file sah di Windows dan tidak pernah kosong", () => {
  expect(safeName('Rapat 12/10: "final"?')).toBe("Rapat 12 10 final")
  expect(safeName("...")).toBe("Tanpa judul")
  expect(safeName("  ")).toBe("Tanpa judul")
  expect(safeName("CON")).toBe("CON_")
  expect(safeName("titik.")).toBe("titik")
  expect([...safeName("😀".repeat(80))]).toHaveLength(60)
})

test("tautan antar file relatif dan aman untuk Markdown", () => {
  expect(relativeLink("A.md", "A/B c.md")).toBe("A/B%20c.md")
  expect(relativeLink("A/B/C.md", "D (2).md")).toBe("../../D%20%282%29.md")
  expect(relativeLink("A/B.md", "A/C.md")).toBe("C.md")
})

test("CSV mengutip koma, kutip, dan baris baru", () => {
  expect(toCsv([["a", 'b "c"', "d,e", "f\ng"]])).toBe(
    '\ufeffa,"b ""c""","d,e","f\ng"\r\n'
  )
})

test("judul kembar dan lampiran kembar tidak saling menimpa", () => {
  const image = (id: string) => ({
    type: "image",
    props: { url: `${FILE_SCHEME}${id}/foto_x1.png`, name: "foto.png" },
  })
  const files = exportFiles(
    snapshot([page("a", "Ide"), page("b", "ide"), page("c", "", "a")], {
      a: [image("1"), image("2"), image("1")],
    }),
    markdown
  )
  expect(files.map((f) => f.path).sort()).toEqual([
    "Ide.md",
    "Ide/Tanpa judul.md",
    "Ide/foto (2).png",
    "Ide/foto.png",
    "ide (2).md",
  ])
  expect(byPath(files)["Ide.md"]).toContain('"url":"Ide/foto%20%282%29.png"')
})

test("tautan halaman menuju file-nya, atau judulnya bila tidak ikut", () => {
  const pages = [page("a", "Induk"), page("b", "Anak", "a"), page("c", "Lain")]
  const contents = {
    b: [
      paragraph(text("Lihat "), mention("a")),
      paragraph({ type: "link", href: "/p/a", content: [text("ini")] }),
    ],
    a: [paragraph(mention("c"), text(" dan "), mention("hilang"))],
  }
  const all = byPath(exportFiles(snapshot(pages, contents), markdown))
  expect(all["Induk/Anak.md"]).toContain('"href":"../Induk.md"')
  expect(all["Induk/Anak.md"]).not.toContain("/p/a")
  expect(all["Induk.md"]).toContain('"href":"Lain.md"')

  const one = byPath(exportFiles(snapshot(pages, contents, "a"), markdown))
  expect(one["Induk.md"]).toBe("# Induk\n\nLain dan Halaman yang dihapus\n")
})

test("tabel menjadi CSV, baris yang berisi tulisan juga menjadi halaman", () => {
  const pages = [
    page("t", "Tugas"),
    page("r1", "Kosong", "t"),
    page("r2", "Berisi", "t"),
    page("n", "Catatan"),
  ]
  const data = snapshot(pages, {
    r1: [paragraph()],
    r2: [paragraph(text("rincian"))],
    n: [paragraph(mention("r1"))],
  })
  data.databases.set("t", {
    id: "t",
    version: "",
    views: [],
    columns: [
      { id: "title", name: "Nama", type: "title" },
      {
        id: "s",
        name: "Status",
        type: "select",
        options: [{ id: "x", name: "Selesai", color: "green" }],
      },
      { id: "c", name: "Penting", type: "checkbox" },
      { id: "n", name: "Harga", type: "number" },
    ],
  })
  data.values.set("r2", { s: "x", c: true, n: 1500.5 } as Values)
  const files = byPath(exportFiles(data, markdown))
  expect(Object.keys(files).sort()).toEqual([
    "Catatan.md",
    "Tugas.csv",
    "Tugas/Berisi.md",
  ])
  expect(files["Tugas.csv"]).toBe(
    "\ufeffNama,Status,Penting,Harga\r\nKosong,,Tidak,\r\nBerisi,Selesai,Ya,1500.5\r\n"
  )
  expect(files["Tugas/Berisi.md"]).toBe(
    "# Berisi\n\n- Status: Selesai\n- Penting: Ya\n- Harga: 1500.5\n\nrincian\n"
  )
  expect(files["Catatan.md"]).toContain('"href":"Tugas.csv"')
})

test("blok sendiri diekspor sebagai Markdown biasa, tabel sebagai tautan", () => {
  const files = exportFiles(
    snapshot([page("a", "Beranda"), page("b", "Tugas")], {
      a: [
        { type: "toc", props: {}, children: [] },
        {
          type: "callout",
          props: { icon: "🎯" },
          content: [text("Fokus")],
          children: [paragraph(text("rincian"))],
        },
        {
          type: "database",
          props: { databaseId: "b", viewId: "" },
          children: [],
        },
        { type: "database", props: { databaseId: "" }, children: [] },
      ],
    }),
    (blocks) => JSON.stringify(blocks)
  )
  const body = JSON.parse(
    byPath(files)["Beranda.md"].replace("# Beranda\n\n", "")
  )
  expect(body.map((b: { type: string }) => b.type)).toEqual([
    "quote",
    "paragraph",
    "paragraph",
  ])
  expect(blocksToText([body[0]])).toBe("🎯 Fokus")
  expect(body[2].content[0]).toMatchObject({ type: "link", href: "Tugas.md" })
})

test("ikon ada di judul, dan sampul ikut sebagai lampiran", () => {
  const cover = `${FILE_SCHEME}1/laut_x1.png`
  const files = byPath(
    exportFiles(
      snapshot(
        [
          { ...page("a", "Liburan"), icon: "🏖️", cover },
          { ...page("b", "Polos"), cover: "warna:laut" },
        ],
        {}
      ),
      markdown
    )
  )
  expect(files["Liburan.md"]).toBe(
    "![Sampul](Liburan/laut_x1.png)\n\n# 🏖️ Liburan\n"
  )
  expect(files["Liburan/laut_x1.png"]).toBe(cover)
  expect(files["Polos.md"]).toBe("# Polos\n")
})

test("template baris menjadi file sendiri, bukan baris data", () => {
  const pages = [
    page("t", "Acara"),
    page("r1", "Pameran", "t"),
    { ...page("r2", "Pola", "t"), template: true },
  ]
  const data = snapshot(pages, {})
  data.databases.set("t", {
    id: "t",
    version: "",
    views: [],
    columns: [
      { id: "title", name: "Nama", type: "title" },
      {
        id: "l",
        name: "Label",
        type: "multi",
        options: [
          { id: "x", name: "Seni", color: "red" },
          { id: "y", name: "Kota", color: "blue" },
        ],
      },
      { id: "d", name: "Waktu", type: "date" },
      { id: "u", name: "Situs", type: "url" },
    ],
  })
  data.values.set("r1", {
    l: ["x", "y"],
    d: "2026-12-24T09:00/2026-12-25T10:00",
    u: "contoh.com",
  })
  data.values.set("r2", { l: ["x"] })
  const files = byPath(exportFiles(data, markdown))
  expect(files["Acara.csv"]).toBe(
    '\ufeffNama,Label,Waktu,Situs\r\nPameran,"Seni, Kota",2026-12-24 09:00 → 2026-12-25 10:00,contoh.com\r\n'
  )
  expect(files["Acara/Pola.md"]).toBe("# Pola\n\n- Label: Seni\n")
})
