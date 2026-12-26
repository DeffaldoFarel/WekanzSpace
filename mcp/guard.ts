import {
  EVERYTHING,
  allowedPages,
  readAccess,
  type Access,
} from "../src/lib/agent-access"
import { ancestors, type Page } from "../src/lib/page-tree"

// Batas halaman untuk agen, diterapkan pada setiap permintaan ke BaseForge.
// Bagi kode di atasnya, halaman yang tidak boleh dipakai sama sekali tidak ada,
// jadi pencarian, rumus, relasi, dan tombol ikut mematuhinya dengan sendirinya.
// Permintaan yang tidak dikenali ditolak.

type Fetch = typeof globalThis.fetch
type Item = { id: string; page?: string; content?: unknown }
type Operation = {
  action: "create" | "update" | "delete"
  collection: string
  id?: string
  data?: Record<string, unknown>
}

export type Connection = {
  baseUrl: string
  projectId: string
  key: string
  /** ID kunci itu; batasnya disimpan dengan ID yang sama. */
  keyId: string
}

/** Record dengan ID yang sama dengan halamannya. */
const SAME_ID = new Set([
  "pages",
  "page_contents",
  "databases",
  "page_properties",
  "favorites",
])
/** Record yang menyebut halamannya di kolom `page`. */
const OF_PAGE = new Set(["page_snapshots", "page_versions", "page_files"])

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
const missing = () =>
  json(404, { error: { code: "NOT_FOUND", message: "Record not found" } })

class Refused extends Error {}
const NOT_ALLOWED = "The user hasn’t given this app access to that page."
const TOP_LEVEL =
  "This app can only add pages inside the pages the user has given it access to."
const HIDDEN_INSIDE =
  "It contains pages this app has no access to, so it can’t go to the Trash. The user can do that in the app."

/**
 * Halaman yang punya sesuatu yang tersembunyi di dalamnya, atau di sebelahnya.
 * Yang berjalan nanti dengan akses penuh tidak boleh menyalinnya: salinannya
 * tidak lagi ikut tersembunyi.
 */
export type AgentPage = Page & { guarded?: "inside" | "beside" }

/** Isi akun yang boleh dilihat, selama satu alat berjalan. */
class Scope {
  readonly pages: Page[]
  readonly access: Access
  private readonly allowed: Set<string>
  private readonly synced: Set<string>
  private readonly shown = new Map<string, Promise<boolean>>()
  private readonly hosts: (synced: string) => Promise<string[]>

  constructor(
    pages: Page[],
    access: Access,
    hosts: (synced: string) => Promise<string[]>
  ) {
    this.pages = pages
    this.access = access
    this.hosts = hosts
    this.allowed = allowedPages(pages, access)
    this.synced = new Set(pages.flatMap((p) => (p.synced ? [p.id] : [])))
    // Synced block tidak punya induk; yang menentukan halaman pemakainya.
    for (const id of this.synced) this.allowed.delete(id)
  }

  async has(id: string | null | undefined): Promise<boolean> {
    if (!id) return false
    if (this.allowed.has(id)) return true
    if (!this.synced.has(id)) return false
    let shown = this.shown.get(id)
    if (!shown) {
      // Synced block bisa saling memuat; yang sedang diperiksa belum terhitung.
      this.shown.set(id, Promise.resolve(false))
      shown = this.isShown(id)
      this.shown.set(id, shown)
    }
    return shown
  }
  private async isShown(id: string) {
    for (const host of await this.hosts(id)) {
      if (host !== id && (await this.has(host))) return true
    }
    return false
  }

  add = (id: string) => this.allowed.add(id)
  isSynced = (id: string) => this.synced.has(id)
  /** Boleh ada di tingkat teratas tanpa hilang dari pandangan agennya. */
  mayBeTop = (id: string | undefined) =>
    this.access.mode === "except" ||
    (id !== undefined && this.access.pages.includes(id))

  /** Ada halaman di dalam `id` yang tidak boleh dilihat. */
  hides = (id: string) =>
    this.pages.some(
      (page) =>
        !this.allowed.has(page.id) &&
        ancestors(this.pages, page.id).some((p) => p.id === id)
    )

  /** Record halaman, tanpa yang tidak boleh dilihat. */
  async visible(): Promise<AgentPage[]> {
    const list: AgentPage[] = []
    const hiding = new Set(
      this.pages
        .filter(({ id, synced }) => !synced && !this.allowed.has(id))
        .flatMap(({ id }) => ancestors(this.pages, id).map((p) => p.id))
    )
    for (const page of this.pages) {
      if (this.allowed.has(page.id)) {
        const isEdge = page.parent
          ? !this.allowed.has(page.parent)
          : this.access.mode === "only"
        const guarded = hiding.has(page.id) ? "inside" : isEdge && "beside"
        list.push(guarded ? { ...page, guarded } : page)
      } else if (this.synced.has(page.id)) {
        // Pemakainya hanya dicari bila ada isinya yang ikut terbaca di sini.
        const open = !page.reminders || (await this.has(page.id))
        list.push(open ? page : { ...page, reminders: null })
      }
    }
    return list
  }
}

export class Guard {
  private readonly send: Fetch
  private connection?: Connection
  private access?: Promise<Access>
  private scope?: Promise<Scope>
  /** Terakhir kali dibaca, ada batasnya. */
  private limited = false
  /** Daftar halaman di `scope` belum dipakai oleh siapa pun. */
  private fresh = false
  /** Record milik halaman yang sudah lolos saringan. */
  private readonly seen = new Set<string>()

  constructor(send: Fetch) {
    this.send = send
  }

  open(connection: Connection) {
    this.connection = connection
    this.begin()
  }
  /** Sebuah alat mulai berjalan: batasnya dibaca lagi. */
  begin() {
    this.access = this.scope = undefined
  }

  private request(path: string) {
    const { baseUrl, projectId, key } = this.connection!
    return this.send(`${baseUrl}/api/p/${projectId}/${path}`, {
      headers: { Authorization: `Bearer ${key}` },
    })
  }
  private async list<T>(collection: string, query: string): Promise<T[]> {
    const items: T[] = []
    for (let page = 1; ; page++) {
      const response = await this.request(
        `collections/${collection}/records?perPage=500&sort=created&page=${page}${query}`
      )
      if (!response.ok) throw new Failed(response)
      const body = (await response.json()) as {
        items: T[]
        totalPages: number
      }
      items.push(...body.items)
      if (page >= body.totalPages || body.items.length === 0) return items
    }
  }

  private async loadAccess(): Promise<Access> {
    const response = await this.request(
      `collections/agent_access/records/${this.connection!.keyId}`
    )
    // Belum pernah dibatasi, atau servernya belum mengenal batas.
    if (response.status === 404) {
      this.limited = false
      return EVERYTHING
    }
    if (!response.ok) throw new Failed(response)
    const { record } = (await response.json()) as { record: object }
    const access = readAccess(record)
    this.limited = access.mode !== "all"
    return access
  }

  private getAccess = () => (this.access ??= this.loadAccess())
  private getScope(again = false): Promise<Scope> {
    if (!this.scope || again) {
      this.fresh = true
      this.scope = Promise.all([
        this.list<Page>("pages", ""),
        this.getAccess(),
      ]).then(
        ([pages, access]) =>
          new Scope(pages, access, async (synced) => {
            const filter = encodeURIComponent(`content ~ "${synced}"`)
            const uses = await this.list<Item>(
              "page_contents",
              `&fields=id&filter=${filter}`
            )
            return uses.map(({ id }) => id)
          })
      )
    }
    return this.scope
  }

  /** Pengganti `fetch` untuk semua kode aplikasi. */
  fetch: Fetch = async (input, init) => {
    const { connection } = this
    const url = String(input instanceof Request ? input.url : input)
    if (!connection) return this.send(input, init)
    const { baseUrl, projectId } = connection
    if (!url.startsWith(`${baseUrl}/`)) {
      throw new Error("Only the WekanzSpace server can be reached from here.")
    }
    const method = (init?.method ?? "GET").toUpperCase()
    try {
      if (method === "GET" && !this.limited) {
        // Kebanyakan agen tidak dibatasi, jadi keduanya sekaligus.
        const [response, access] = await Promise.all([
          this.send(input, init),
          this.getAccess(),
        ])
        if (access.mode === "all" || !response.ok) return response
      } else if ((await this.getAccess()).mode === "all") {
        return await this.send(input, init)
      }
      const { pathname, searchParams } = new URL(url)
      const file = pathname.match(
        new RegExp(`/api/files/${projectId}/page_files/([^/]+)/`)
      )
      if (file && method === "GET") {
        const allowed = await this.ownsRecord("page_files", file[1])
        return allowed ? await this.send(input, init) : missing()
      }
      const path = pathname.split(`/api/p/${projectId}/`)[1]
      if (path === "auth/me" && method === "GET") {
        return await this.send(input, init)
      }
      const [, collection, id] =
        path?.match(/^collections\/(\w+)\/records(?:\/([^/]+))?$/) ?? []
      if (method === "GET" && collection) {
        return id
          ? await this.readOne(collection, decodeURIComponent(id), input, init)
          : await this.readList(collection, searchParams, input, init)
      }
      const operations = readOperations(
        method,
        path,
        collection,
        id && decodeURIComponent(id),
        init?.body
      )
      return await this.write(operations, input, init)
    } catch (error) {
      if (error instanceof Failed) return error.response.clone()
      if (!(error instanceof Refused)) throw error
      return json(403, {
        error: { code: "AGENT_LIMITED", message: error.message },
      })
    }
  }

  private async allows(scope: Scope, collection: string, item: Item) {
    if (SAME_ID.has(collection)) return scope.has(item.id)
    if (OF_PAGE.has(collection)) return scope.has(item.page)
    return false
  }

  private async readList(
    collection: string,
    params: URLSearchParams,
    input: Parameters<Fetch>[0],
    init: Parameters<Fetch>[1]
  ) {
    if (collection === "pages" && !params.get("filter")) {
      const scope = await this.getScope(!this.fresh)
      this.fresh = false
      const items = await scope.visible()
      return json(200, {
        items,
        page: 1,
        perPage: Math.max(items.length, 1),
        totalItems: items.length,
        totalPages: 1,
      })
    }
    const response = await this.send(input, init)
    if (!response.ok) return response
    const body = (await response.json()) as { items: Item[] }
    const scope = await this.getScope()
    const items: Item[] = []
    for (const item of body.items) {
      if (!(await this.allows(scope, collection, item))) continue
      this.seen.add(item.id)
      items.push(item)
    }
    return json(200, { ...body, items })
  }

  private async readOne(
    collection: string,
    id: string,
    input: Parameters<Fetch>[0],
    init: Parameters<Fetch>[1]
  ) {
    const scope = await this.getScope()
    if (SAME_ID.has(collection) && !(await scope.has(id))) {
      // Tempatnya terdaftar, jadi jangan sampai tampak seperti isi yang kosong.
      if (scope.isSynced(id)) throw new Refused(NOT_ALLOWED)
      return missing()
    }
    const response = await this.send(input, init)
    if (!response.ok) return response
    const body = (await response.json()) as { record: Item }
    if (!(await this.allows(scope, collection, body.record))) return missing()
    this.seen.add(id)
    return json(200, body)
  }

  private async ownsRecord(collection: string, id: string) {
    if (this.seen.has(id)) return true
    const response = await this.request(
      `collections/${collection}/records/${encodeURIComponent(id)}`
    )
    if (!response.ok) return false
    const { record } = (await response.json()) as { record: Item }
    return this.allows(await this.getScope(), collection, record)
  }

  private async write(
    operations: Operation[],
    input: Parameters<Fetch>[0],
    init: Parameters<Fetch>[1]
  ) {
    const scope = await this.getScope()
    /** Baru dibuat oleh permintaan ini. */
    const added = new Set<string>()
    const has = async (id: unknown) =>
      typeof id === "string" && (added.has(id) || (await scope.has(id)))

    for (const { action, collection, id, data = {} } of operations) {
      const refuse = (reason = NOT_ALLOWED) => {
        throw new Refused(reason)
      }
      if (!SAME_ID.has(collection) && !OF_PAGE.has(collection)) refuse()
      const creating = action === "create"
      // Di BaseForge, ID di samping isinya menang atas yang di dalamnya.
      const newId = id ?? data.id
      if (collection === "pages") {
        if (!creating && !(await has(id))) refuse()
        if (data.parent) {
          if (!(await has(data.parent))) refuse()
        } else if (creating || data.parent !== undefined) {
          if (!data.synced && !scope.mayBeTop(id)) refuse(TOP_LEVEL)
        }
        const removing = action === "delete" || Boolean(data.trashedAt)
        if (id && removing && scope.hides(id)) refuse(HIDDEN_INSIDE)
      } else if (creating) {
        if (!(await has(data.page))) refuse()
        const same = SAME_ID.has(collection)
        if (same && newId !== undefined && !(await has(newId))) refuse()
        if (data.database !== undefined && !(await has(data.database))) refuse()
      } else if (SAME_ID.has(collection)) {
        if (!(await has(id))) refuse()
      } else if (!id || !(await this.ownsRecord(collection, id))) refuse()
      if (creating && collection === "pages" && typeof newId === "string") {
        added.add(newId)
      }
    }

    const response = await this.send(input, init)
    if (!response.ok) return response
    added.forEach(scope.add)
    // Halaman yang ID-nya baru diberikan server.
    if (operations.length === 1 && operations[0].collection === "pages") {
      const body = (await response.clone().json()) as { record?: Item }
      if (operations[0].action === "create" && body.record) {
        scope.add(body.record.id)
      }
    }
    return response
  }
}

/** Jawaban gagal dari server, untuk diteruskan apa adanya. */
class Failed extends Error {
  readonly response: Response
  constructor(response: Response) {
    super(`BaseForge menjawab ${response.status}`)
    this.response = response
  }
}

function readOperations(
  method: string,
  path: string | undefined,
  collection: string | undefined,
  id: string | undefined,
  body: BodyInit | null | undefined
): Operation[] {
  const data =
    body instanceof FormData
      ? Object.fromEntries(body)
      : typeof body === "string"
        ? JSON.parse(body)
        : undefined
  if (path === "batch" && method === "POST" && Array.isArray(data?.requests)) {
    return data.requests
  }
  const action = (
    { POST: "create", PATCH: "update", DELETE: "delete" } as const
  )[method]
  const complete = action === "create" ? !id : id
  if (collection && action && complete)
    return [{ action, collection, id, data }]
  throw new Refused("This app can’t do that.")
}
