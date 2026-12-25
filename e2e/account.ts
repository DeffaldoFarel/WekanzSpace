import {
  test as base,
  expect,
  type BrowserContext,
  type Page,
  type Route,
} from "@playwright/test"
import {
  API,
  WEB,
  deletePages,
  noteCreated,
  project,
  randomIp,
  testAccount,
} from "./server"

type Item = { id: string }
const RECORDS =
  /\/api\/p\/[^/]+\/collections\/(\w+)\/records(?:\/([^/?]+))?(?:\?|$)/

const BATCH = /\/api\/p\/[^/]+\/batch$/
type BatchRequest = {
  action: "create" | "update" | "delete"
  collection: string
  id?: string
}

/** Record yang dibuat di tiap jendela uji. */
const created = new WeakMap<
  BrowserContext,
  { records: Set<string>; pages: string[]; strayed: string[] }
>()

/**
 * Akun uji dipakai bersama catatan sungguhan dan uji lain yang sedang berjalan.
 * Satu jendela hanya melihat dan mengubah yang dibuatnya sendiri.
 */
async function isolate(context: BrowserContext) {
  const own = {
    records: new Set<string>(),
    pages: [] as string[],
    strayed: [] as string[],
  }
  created.set(context, own)

  /** Daftar dari server, tanpa record yang bukan buatan jendela ini. */
  const list = async (route: Route) => {
    const url = new URL(route.request().url())
    const page = Number(url.searchParams.get("page") ?? 1)
    const perPage = Number(url.searchParams.get("perPage") ?? 20)
    url.searchParams.set("perPage", "500")
    const items: Item[] = []
    for (let next = 1; ; next++) {
      url.searchParams.set("page", String(next))
      const response = await route.fetch({ url: url.href })
      if (!response.ok()) return route.fulfill({ response })
      const body = await response.json()
      items.push(...body.items.filter(({ id }: Item) => own.records.has(id)))
      if (next < body.totalPages) continue
      return route.fulfill({
        response,
        json: {
          ...body,
          items: items.slice((page - 1) * perPage, page * perPage),
          page,
          perPage,
          totalItems: items.length,
          totalPages: Math.max(1, Math.ceil(items.length / perPage)),
        },
      })
    }
  }

  const note = (collection: string, id: string) => {
    own.records.add(id)
    if (collection === "pages") {
      own.pages.push(id)
      noteCreated(id)
    }
  }

  /** Yang sedang dibuat belum diketahui miliknya sampai dijawab server. */
  const creating = new Set<Promise<void>>()
  const whileCreating = (run: () => Promise<void>) => {
    const done = run().finally(() => creating.delete(done))
    creating.add(done)
    return done
  }

  // Kabar realtime uji lain juga tidak sampai ke jendela ini.
  await context.exposeFunction("isOwnRecord", async (id: string) => {
    await Promise.allSettled(creating)
    return own.records.has(id)
  })
  await context.addInitScript(() => {
    const { isOwnRecord } = window as unknown as {
      isOwnRecord: (id: string) => Promise<boolean>
    }
    window.EventSource = class extends EventSource {
      #last = Promise.resolve()
      addEventListener(type: string, listener: never) {
        const send = listener as (event: Event) => void
        super.addEventListener(type, (event) => {
          if (!/^PB_(CREATE|UPDATE|DELETE)$/.test(type)) return send(event)
          const { record } = JSON.parse((event as MessageEvent<string>).data)
          // Berurutan, seperti saat datangnya.
          this.#last = this.#last.then(async () => {
            if (await isOwnRecord(record.id)) send(event)
          })
        })
      }
    }
  })

  await context.route(BATCH, (route) => whileCreating(() => batch(route)))
  const batch = async (route: Route) => {
    const { requests } = route.request().postDataJSON() as {
      requests: BatchRequest[]
    }
    const added = new Set(
      requests.filter((r) => r.action === "create").map((r) => r.id)
    )
    const strayed = requests.filter(
      (r) =>
        r.action !== "create" && !own.records.has(r.id!) && !added.has(r.id)
    )
    if (strayed.length > 0) {
      own.strayed.push(
        ...strayed.map((r) => `${r.action} ${r.collection}/${r.id}`)
      )
      return route.abort()
    }
    const response = await route.fetch()
    if (response.ok()) {
      const { results } = await response.json()
      requests.forEach((r, i) => {
        if (r.action === "create") note(r.collection, results[i].record.id)
      })
    }
    return route.fulfill({ response })
  }

  await context.route(RECORDS, async (route) => {
    const request = route.request()
    const [, collection, id] = request.url().match(RECORDS)!
    const method = request.method()
    if (method === "GET") return id ? route.fallback() : list(route)
    if (method === "POST") {
      // File terhapus bersama halamannya, jadi tidak perlu dicatat.
      if (collection === "page_files") return route.fallback()
      return whileCreating(async () => {
        const response = await route.fetch()
        if (response.ok()) {
          const { record } = await response.json()
          note(collection, record.id)
        }
        await route.fulfill({ response })
      })
    }
    if (id && !own.records.has(id)) {
      own.strayed.push(`${method} ${collection}/${id}`)
      return route.abort()
    }
    return route.fallback()
  })
}

export const test = base.extend({
  context: async ({ context }, run) => {
    await run(context)
    const own = created.get(context)
    if (!own) return
    await Promise.all(context.pages().map((page) => page.close()))
    await context.unrouteAll({ behavior: "wait" })
    await deletePages(own.pages)
    expect(own.strayed, "mengubah catatan yang bukan buatan uji").toEqual([])
  },
})

/**
 * Tanpa kabar realtime, seperti saat sambungannya terputus. Tab lain baru tahu
 * ada perubahan saat ikut menyimpan. Panggil sebelum masuk.
 */
export const withoutLive = (context: BrowserContext) =>
  context.route(/\/realtime(\?|$)/, (route) => route.abort())

/** Masuk dengan akun uji. Yang mengubah akunnya sendiri memakai `register`. */
export async function signIn(page: Page) {
  const account = testAccount()
  const { id } = await project()
  const response = await fetch(`${API}/api/p/${id}/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": randomIp(),
    },
    body: JSON.stringify(account),
  })
  if (!response.ok) {
    throw new Error(`Akun uji gagal masuk: ${await response.text()}`)
  }
  const { user, accessToken: token, refreshToken } = await response.json()
  const context = page.context()
  await isolate(context)
  await context.setStorageState({
    cookies: [],
    origins: [
      {
        origin: WEB,
        localStorage: [
          {
            name: "wekanzspace_auth",
            value: JSON.stringify({ token, refreshToken, user }),
          },
        ],
      },
    ],
  })
  await page.goto("/")
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible()
  return account
}
