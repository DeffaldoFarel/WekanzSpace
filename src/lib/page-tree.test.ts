import { describe, expect, test } from "vitest"
import {
  ancestors,
  buildTree,
  isInTrash,
  lastPosition,
  resolveDrop,
  type Page,
  type PageNode,
} from "./page-tree"

const page = (id: string, parent: string | null, position: string): Page => ({
  id,
  parent,
  position,
  title: id,
  trashedAt: null,
  created: "",
  updated: "",
})

const shape = (nodes: PageNode[]): unknown =>
  nodes.map((n) => (n.children.length ? [n.id, shape(n.children)] : n.id))

const pages = [
  page("b", null, "a1"),
  page("a", null, "a0"),
  page("a2", "a", "a1"),
  page("a1", "a", "a0"),
  page("deep", "a1", "a0"),
]
const move = (
  list: Page[],
  id: string,
  target: string,
  zone: "before" | "inside" | "after"
) => {
  const drop = resolveDrop(list, id, target, zone)
  return drop && list.map((p) => (p.id === id ? { ...p, ...drop } : p))
}

describe("buildTree", () => {
  test("menyusun dan mengurutkan halaman bertingkat", () => {
    expect(shape(buildTree(pages))).toEqual([
      ["a", [["a1", ["deep"]], "a2"]],
      "b",
    ])
  })

  test("sub-halaman ikut tersembunyi saat induknya di sampah", () => {
    const list = pages.map((p) => (p.id === "a" ? { ...p, trashedAt: "x" } : p))
    expect(shape(buildTree(list))).toEqual(["b"])
    expect(isInTrash(list, "deep")).toBe(true)
  })

  test("halaman yatim dan induk melingkar tidak pernah hilang", () => {
    const list = [
      page("orphan", "hilang", "a0"),
      page("x", "y", "a1"),
      page("y", "x", "a2"),
    ]
    expect(shape(buildTree(list))).toEqual(["orphan", ["x", ["y"]]])
    expect(ancestors(list, "x").map((p) => p.id)).toEqual(["x", "y"])
  })
})

test("baris tabel dan isinya tidak muncul di sidebar", () => {
  const list = [...pages, page("row", "b", "a0"), page("sub", "row", "a0")]
  expect(shape(buildTree(list, new Set(["b"])))).toEqual([
    ["a", [["a1", ["deep"]], "a2"]],
    "b",
  ])
})

test("tabel tinggal di halamannya, bukan di sidebar", () => {
  const list = [
    ...pages,
    page("tabel", "a", "a9"),
    page("baris", "tabel", "a0"),
    page("lepas", null, "z0"),
    page("yatim", "hilang", "z1"),
  ]
  const tables = new Set(["tabel", "lepas", "yatim"])
  expect(shape(buildTree(list, tables))).toEqual([
    ["a", [["a1", ["deep"]], "a2"]],
    "b",
    // Tanpa halaman induk, sidebar satu-satunya jalan ke sana.
    "lepas",
    "yatim",
  ])
})

test("ribuan halaman tetap cepat", () => {
  const list = Array.from({ length: 5000 }, (_, i) =>
    page(`p${i}`, i % 50 ? `p${i - 1}` : null, "a0")
  )
  const start = performance.now()
  expect(buildTree(list)).toHaveLength(100)
  expect(performance.now() - start).toBeLessThan(500)
})

describe("resolveDrop", () => {
  test("memindahkan ke sebelum, ke dalam, dan ke sesudah", () => {
    expect(shape(buildTree(move(pages, "b", "a", "before")!))).toEqual([
      "b",
      ["a", [["a1", ["deep"]], "a2"]],
    ])
    expect(shape(buildTree(move(pages, "b", "a", "inside")!))).toEqual([
      ["a", [["a1", ["deep"]], "a2", "b"]],
    ])
    expect(shape(buildTree(move(pages, "b", "a1", "after")!))).toEqual([
      ["a", [["a1", ["deep"]], "b", "a2"]],
    ])
  })

  test("menolak pindah ke diri sendiri atau ke keturunannya", () => {
    expect(resolveDrop(pages, "a", "a", "inside")).toBeNull()
    expect(resolveDrop(pages, "a", "deep", "after")).toBeNull()
  })

  test("tetap bekerja saat ada posisi kembar", () => {
    const list = [
      page("p", null, "a0"),
      page("q", null, "a0"),
      page("r", null, "a5"),
    ]
    for (const zone of ["before", "after"] as const) {
      expect(resolveDrop(list, "r", "p", zone)).not.toBeNull()
      expect(resolveDrop(list, "r", "q", zone)).not.toBeNull()
    }
  })
})

test("lastPosition selalu di urutan akhir", () => {
  expect(lastPosition(pages, null) > "a1").toBe(true)
  expect(lastPosition([], null)).toBeTruthy()
})
