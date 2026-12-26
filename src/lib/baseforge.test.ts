import { afterEach, expect, test, vi } from "vitest"
import { loadAll } from "./baseforge"

afterEach(() => vi.unstubAllGlobals())

test("daftar panjang diambil bersamaan, dengan urutan tetap", async () => {
  let open = 0
  let most = 0
  const asked: number[] = []
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    const page = Number(url.searchParams.get("page"))
    asked.push(page)
    most = Math.max(most, ++open)
    // Yang diminta belakangan datang lebih dulu.
    await new Promise((resolve) => setTimeout(resolve, 40 - page * 10))
    open--
    const items = [{ id: `${page}a` }, { id: `${page}b` }]
    return Response.json({
      page,
      perPage: 2,
      totalItems: 6,
      totalPages: 3,
      items,
    })
  })
  const found = await loadAll<{ id: string }>("pages")
  expect(found.map(({ id }) => id).join(" ")).toBe("1a 1b 2a 2b 3a 3b")
  expect(asked).toEqual([1, 2, 3])
  expect(most).toBe(2)
})

test("koleksi kosong cukup satu permintaan", async () => {
  const fetch = vi.fn(async () =>
    Response.json({
      page: 1,
      perPage: 500,
      totalItems: 0,
      totalPages: 0,
      items: [],
    })
  )
  vi.stubGlobal("fetch", fetch)
  expect(await loadAll("pages")).toEqual([])
  expect(fetch).toHaveBeenCalledTimes(1)
})
