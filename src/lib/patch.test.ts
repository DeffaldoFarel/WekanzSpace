import { describe, expect, it } from "vitest"
import { changedText, patch, same } from "./patch"

const config = (...columns: object[]) => ({
  columns: columns as { id: string }[],
  views: [{ id: "v", name: "All", hidden: ["b"] }],
})
const a = { id: "a", name: "A" }
const b = { id: "b", name: "B" }
const c = { id: "c", name: "C" }

describe("patch", () => {
  it("menerapkan dan mengurungkan perubahan yang sama", () => {
    const before = config(a, b)
    const after = config({ ...b, name: "B2" }, c, a)
    expect(patch(before, after, before)).toEqual(after)
    expect(patch(after, before, after)).toEqual(before)
  })

  it("membiarkan yang diubah pengguna setelahnya", () => {
    const before = config(a, b)
    const after = config({ ...a, name: "A2" }, { ...b, name: "B2" }, c)
    const now = config(
      { ...a, name: "Punyaku" },
      { ...b, name: "B2", format: "x" },
      { ...c, name: "Dipakai" },
      { id: "d", name: "D" }
    )
    expect(patch(after, before, now).columns).toEqual([
      { ...a, name: "Punyaku" },
      { ...b, format: "x" },
      { ...c, name: "Dipakai" },
      { id: "d", name: "D" },
    ])
  })

  it("membuang yang ditambahkan, walau nomornya sudah berjalan", () => {
    const before = config(a)
    const after = config(a, { id: "s", name: "No", next: 1 })
    const now = config(a, { id: "s", name: "No", next: 7 }, b)
    expect(patch(after, before, now).columns).toEqual([a, b])
  })

  it("mengembalikan yang dihapus ke tempatnya", () => {
    const before = config(a, b, c)
    const after = config(a, c)
    const now = { ...config(a, c), views: [{ id: "v", name: "Baru" }] }
    const back = patch(after, before, now as typeof before)
    expect(back.columns).toEqual([a, b, c])
    expect(back.views).toEqual([{ id: "v", name: "Baru" }])
  })

  it("membandingkan tanpa melihat urutan dan yang kosong", () => {
    expect(same({ x: 1, y: undefined }, { x: 1 })).toBe(true)
    expect(same({ x: [1, 2] }, { x: [2, 1] })).toBe(false)
  })
})

describe("changedText", () => {
  it("mengenali satu tulisan yang sedang diketik", () => {
    const before = config(a, b)
    const typed = (name: string) => config(a, { ...b, name })
    const place = changedText(before, typed("Be"))
    expect(place).toBe("columns/b/name/")
    expect(changedText(typed("Be"), typed("Besar"))).toBe(place)
    expect(changedText(before, config({ ...a, name: "Ah" }, b))).not.toBe(place)
  })

  it("bukan untuk perubahan lain", () => {
    expect(changedText(config(a), config(a, b))).toBeNull()
    expect(changedText({ n: 1 }, { n: 2 })).toBeNull()
    expect(changedText({ x: "a", y: "a" }, { x: "b", y: "b" })).toBeNull()
  })
})
