import { describe, expect, it } from "vitest"
import { Guard } from "./guard"

const BASE = "http://server"
const page = (id: string) => ({ id, title: id, parent: null })
const json = (body: object) => new Response(JSON.stringify(body))

/** Penjaga yang tidak boleh melihat halaman `rahasia`. */
function guarded() {
  const sent: string[] = []
  const guard = new Guard(async (input, init) => {
    const url = String(input)
    if (init?.method === "POST") {
      sent.push(String(init.body))
      return json({ results: [] })
    }
    if (url.includes("/agent_access/")) {
      return json({ record: { mode: "except", pages: ["rahasia"] } })
    }
    const items = [page("rahasia"), page("biasa")]
    return json({ items, page: 1, totalPages: 1 })
  })
  guard.open({ baseUrl: BASE, projectId: "p", key: "k", keyId: "id" })
  const batch = (...requests: object[]) =>
    guard.fetch(`${BASE}/api/p/p/batch`, {
      method: "POST",
      body: JSON.stringify({ requests }),
    })
  return { batch, sent }
}

const create = (collection: string, id: string, data: object) => ({
  action: "create",
  collection,
  id,
  data,
})

describe("penjaga halaman untuk agen", () => {
  it("halaman dan tabelnya boleh dibuat dalam satu permintaan", async () => {
    const { batch, sent } = guarded()
    const response = await batch(
      create("pages", "baru", { parent: "biasa" }),
      create("databases", "baru", { page: "baru" })
    )
    expect(response.status).toBe(200)
    expect(sent).toHaveLength(1)
  })

  it("ID di samping isinya juga diperiksa", async () => {
    const { batch, sent } = guarded()
    for (const request of [
      create("databases", "rahasia", { page: "biasa" }),
      create("databases", "rahasia", { page: "biasa", id: "biasa" }),
      create("databases", "biasa", { page: "rahasia" }),
      create("pages", "baru", { parent: "rahasia" }),
    ]) {
      expect((await batch(request)).status).toBe(403)
    }
    expect(sent).toHaveLength(0)
  })
})
