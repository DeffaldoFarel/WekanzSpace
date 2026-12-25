import { setTimeout } from "node:timers/promises"
import { bf, connect } from "../src/lib/baseforge"
import { Guard } from "./guard"
import type { Account } from "./server"

// Akun yang isinya dibuka proses ini. Satu proses hanya untuk satu kunci.

/** Catatan perubahan agen disimpan selama ini. */
const KEEP_LOG_MS = 90 * 24 * 60 * 60 * 1000
const MAX_SUMMARY = 2000

/**
 * BaseForge menerima 300 permintaan semenit dari satu kunci. Yang kelebihan
 * ditolak sebelum dikerjakan, jadi aman ditunggu lalu dikirim lagi.
 */
const LIMIT_MS = 70_000
const original = globalThis.fetch
const send: typeof fetch = async (...request) => {
  const end = Date.now() + LIMIT_MS
  for (;;) {
    const response = await original(...request)
    if (response.status !== 429 || Date.now() > end) return response
    await setTimeout(2000)
  }
}

export type Settings = { baseUrl: string; projectId: string; key: string }
type KeyInfo = { id: string; name: string; scope: "read" | "write" }

export function openAccount({
  settings,
  onRejected,
  ...about
}: {
  settings: () => Settings
  onRejected?: () => void
} & Pick<Account, "local" | "mostImage" | "help" | "readOnly">): Account {
  const guard = new Guard(send)
  globalThis.fetch = guard.fetch
  let key: KeyInfo | undefined

  const call = (path: string, body?: object) => {
    const { baseUrl, projectId, key } = settings()
    return send(`${baseUrl}/api/p/${projectId}/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
    })
  }

  async function start() {
    const server = settings()
    await connect(server)
    const response = await call("auth/api-keys/current")
    // BaseForge versi lama belum mengenal batas halaman maupun catatannya.
    if (response.status === 404) return
    if (!response.ok) throw new Error(`BaseForge: ${response.status}`)
    key = ((await response.json()) as { apiKey: KeyInfo }).apiKey
    guard.open({ ...server, keyId: key.id })
    if (key.scope === "write") void forget().catch(console.error)
  }

  /** Hapus catatan yang sudah lama. */
  async function forget() {
    const before = new Date(Date.now() - KEEP_LOG_MS).toISOString()
    const filter = encodeURIComponent(`created < "${before}"`)
    const response = await call(
      `collections/agent_changes/records?perPage=200&filter=${filter}`
    )
    if (!response.ok) return
    const { items } = (await response.json()) as { items: { id: string }[] }
    if (items.length === 0) return
    await call("batch", {
      requests: items.map(({ id }) => ({
        action: "delete",
        collection: "agent_changes",
        id,
      })),
    })
  }

  let started: Promise<void> | undefined
  const reset = () => {
    started = undefined
  }
  return {
    async connect() {
      await (started ??= start().catch((error: unknown) => {
        reset()
        throw error
      }))
      guard.begin()
    },
    rejected() {
      reset()
      onRejected?.()
    },
    async log(action, summary) {
      // Kunci yang hanya membaca tidak mungkin mengubah apa pun.
      if (key?.scope !== "write") return
      const response = await call("collections/agent_changes/records", {
        userId: bf.auth.user!.id,
        key: key.id,
        app: key.name,
        action,
        summary: summary.slice(0, MAX_SUMMARY),
      })
      if (!response.ok) {
        console.error(`Perubahan tidak tercatat: ${response.status}`)
      }
    },
    ...about,
  }
}
