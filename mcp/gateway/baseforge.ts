import { EVERYTHING, type Access } from "../../src/lib/agent-access"
import type { Page } from "../../src/lib/page-tree"
import type { Automations } from "../../src/lib/table"

// Yang dilakukan gerbang di BaseForge: login sekali untuk membuat kunci bagi
// aplikasinya. Sesinya ditutup begitu selesai.

export class LoginError extends Error {}

export type Session = {
  userId: string
  email: string
  password: string
  access: string
  refresh: string
}

type Failure = { error?: { code?: string; message?: string } }

export class BaseForgeApi {
  private readonly root: string
  constructor(baseUrl: string, projectId: string) {
    this.root = `${baseUrl}/api/p/${projectId}/`
  }

  private async call<T>(
    path: string,
    {
      token,
      ip,
      body,
      method = body ? "POST" : "GET",
    }: { token?: string; ip?: string; body?: object; method?: string }
  ): Promise<{ status: number; data: T & Failure }> {
    const response = await fetch(this.root + path, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
        // Percobaan login dibatasi per alamat, bukan per gerbang ini.
        ...(ip && { "X-Forwarded-For": ip }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
    const data = await response.json().catch(() => ({}))
    return { status: response.status, data }
  }

  async login(email: string, password: string, ip: string): Promise<Session> {
    const { status, data } = await this.call<{
      user: { id: string; email: string }
      accessToken: string
      refreshToken: string
      mfaRequired?: boolean
    }>("auth/login", { body: { email, password }, ip })
    if (data.mfaRequired) {
      throw new LoginError(
        "This account uses two-step verification, which isn’t supported yet."
      )
    }
    if (status === 429) {
      throw new LoginError("Too many attempts. Please wait a moment.")
    }
    if (status === 400 || status === 401 || status === 403) {
      throw new LoginError(
        data.error?.code === "USER_DISABLED"
          ? "This account is disabled."
          : "Incorrect email or password."
      )
    }
    if (status !== 200) throw new Error(`Login: ${status}`)
    return {
      userId: data.user.id,
      email: data.user.email,
      password,
      access: data.accessToken,
      refresh: data.refreshToken,
    }
  }

  logout = ({ access, refresh }: Session) =>
    this.call("auth/logout", {
      token: access,
      body: { refreshToken: refresh },
    }).catch(console.error)

  async pages({ access }: Session): Promise<Page[]> {
    const items: Page[] = []
    for (let page = 1; ; page++) {
      const { status, data } = await this.call<{
        items: Page[]
        totalPages: number
      }>(`collections/pages/records?perPage=500&sort=created&page=${page}`, {
        token: access,
      })
      if (status !== 200) throw new Error(`Pages: ${status}`)
      items.push(...data.items)
      if (page >= data.totalPages) return items
    }
  }

  /** Kunci untuk satu aplikasi, beserta batasnya. */
  async createKey(
    { access: token, password, userId }: Session,
    name: string,
    scope: "read" | "write",
    access: Access
  ): Promise<{ id: string; key: string }> {
    const { status, data } = await this.call<{
      apiKey: { id: string }
      key: string
    }>("auth/api-keys", { token, body: { name, scope, password } })
    if (data.error?.code === "API_KEY_LIMIT") {
      throw new LoginError(
        "You’ve connected as many apps as possible. Disconnect one in WekanzSpace, under Settings, and try again."
      )
    }
    if (status !== 201) throw new Error(`Key: ${status}`)
    const { id } = data.apiKey
    if (access.mode !== EVERYTHING.mode) {
      const saved = await this.call("collections/agent_access/records", {
        token,
        body: { id, userId, ...access },
      })
      if (saved.status !== 201) {
        // Tanpa batasnya, kuncinya tidak boleh sampai dipakai.
        await this.revokeKey(token, id)
        throw new Error(`Access: ${saved.status}`)
      }
    }
    return { id, key: data.key }
  }

  /** Pemilik sebuah sesi atau kunci; undefined bila ditolak. */
  async owner(token: string): Promise<string | undefined> {
    const { status, data } = await this.call<{ user: { id: string } }>(
      "auth/me",
      { token }
    )
    if (status === 401 || status === 403) return undefined
    if (status !== 200) throw new Error(`Owner: ${status}`)
    return data.user.id
  }
  async keyInfo(key: string) {
    const { status, data } = await this.call<{
      apiKey: { id: string; scope: "read" | "write" }
    }>("auth/api-keys/current", { token: key })
    return status === 200 ? data.apiKey : undefined
  }

  /** Tabel yang punya jadwal; undefined bila kuncinya sudah dicabut. */
  async automations(
    key: string
  ): Promise<{ id: string; automations: Automations | null }[] | undefined> {
    const filter = encodeURIComponent(
      'automations ~ "schedules" || automations ~ "repeats"'
    )
    const items: { id: string; automations: Automations | null }[] = []
    for (let page = 1; ; page++) {
      const { status, data } = await this.call<{
        items: typeof items
        totalPages: number
      }>(
        `collections/databases/records?perPage=500&sort=created&page=${page}&filter=${filter}`,
        { token: key }
      )
      if (status === 401) return undefined
      if (status !== 200) throw new Error(`Schedules: ${status}`)
      items.push(...data.items)
      if (page >= data.totalPages) return items
    }
  }

  /**
   * Berganti setiap kali halaman, tabel, atau isi barisnya berubah; undefined
   * bila kuncinya sudah dicabut.
   */
  async version(key: string): Promise<string | undefined> {
    const newest = await Promise.all(
      ["pages", "databases", "page_properties"].map((name) =>
        this.call<{ items: { id: string; updated: string }[] }>(
          `collections/${name}/records?perPage=1&sort=-updated&fields=id,updated`,
          { token: key }
        )
      )
    )
    if (newest.some(({ status }) => status === 401)) return undefined
    const failed = newest.find(({ status }) => status !== 200)
    if (failed) throw new Error(`Version: ${failed.status}`)
    return newest
      .map(({ data: { items } }) => `${items[0]?.id} ${items[0]?.updated}`)
      .join(" ")
  }

  revokeKey = (token: string, id: string) =>
    this.call(`auth/api-keys/${id}`, { token, method: "DELETE" })

  /** Kunci mencabut dirinya sendiri. */
  retire = (key: string) =>
    this.call("auth/api-keys/current", { token: key, method: "DELETE" })

  /** False hanya bila kuncinya pasti ditolak. */
  isAccepted = (key: string) =>
    this.call("auth/api-keys/current", { token: key }).then(
      ({ status }) => status !== 401,
      () => true
    )
}
