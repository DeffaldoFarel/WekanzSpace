import { describe, expect, it } from "vitest"
import { allowedPages, readAccess } from "./agent-access"
import type { Page } from "./page-tree"

const page = (id: string, parent: string | null = null) =>
  ({ id, parent, position: id, title: id }) as Page

const pages = [
  page("home"),
  page("finance"),
  page("bills", "finance"),
  page("rent", "bills"),
  page("notes", "home"),
]
const allowed = (mode: "all" | "except" | "only", ...chosen: string[]) =>
  [...allowedPages(pages, { mode, pages: chosen })].sort()

describe("halaman yang boleh dipakai agen", () => {
  it("semua, semua kecuali, atau hanya yang dipilih, beserta isinya", () => {
    expect(allowed("all")).toHaveLength(5)
    expect(allowed("except", "finance")).toEqual(["home", "notes"])
    expect(allowed("only", "bills")).toEqual(["bills", "rent"])
    expect(allowed("only")).toEqual([])
  })

  it("pilihan yang halamannya sudah tidak ada diabaikan", () => {
    expect(allowed("except", "gone")).toHaveLength(5)
    expect(allowed("only", "gone")).toEqual([])
  })

  it("batas yang rusak berarti tidak boleh apa pun", () => {
    const nothing = { mode: "only", pages: [] }
    expect(readAccess({})).toEqual(nothing)
    expect(readAccess({ mode: "semua", pages: [] })).toEqual(nothing)
    expect(readAccess({ mode: "except", pages: "finance" })).toEqual(nothing)
    expect(readAccess({ mode: "except", pages: ["a"] })).toEqual({
      mode: "except",
      pages: ["a"],
    })
  })
})
