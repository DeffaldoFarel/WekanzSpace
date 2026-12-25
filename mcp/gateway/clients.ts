import { isIP } from "node:net"
import { download } from "../download"

// Aplikasi yang boleh meminta akses. Alamat kembalinya harus terdaftar, supaya
// kode login tidak bisa dikirim ke tempat lain.

export type Client = { id: string; name: string; redirects: string[] }

export class ClientError extends Error {}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"])
export const isLoopback = (uri: string) => LOOPBACK.has(new URL(uri).hostname)

const MAX_REDIRECTS = 20
const MAX_NAME = 80

function readRedirect(value: unknown): string {
  if (typeof value !== "string" || !URL.canParse(value)) {
    throw new ClientError("A redirect address isn’t valid.")
  }
  const url = new URL(value)
  const secure =
    url.protocol === "https:" ||
    (url.protocol === "http:" && LOOPBACK.has(url.hostname))
  if (!secure || url.hash || url.username || url.password) {
    throw new ClientError("Redirect addresses have to use https.")
  }
  return value
}

type About = { client_name?: unknown; redirect_uris?: unknown }

/** Keterangan yang ditulis aplikasinya sendiri, jadi belum tentu benar. */
export function readClient(id: string, about: About): Client {
  const { client_name: name, redirect_uris: redirects } = about
  if (
    !Array.isArray(redirects) ||
    redirects.length === 0 ||
    redirects.length > MAX_REDIRECTS
  ) {
    throw new ClientError("The app has to list its redirect addresses.")
  }
  const text =
    typeof name === "string"
      ? name
          .replace(/[\p{C}\s]+/gu, " ")
          .trim()
          .slice(0, MAX_NAME)
      : ""
  return {
    id,
    name: text || "Unnamed app",
    redirects: redirects.map(readRedirect),
  }
}

/** Aplikasi di komputer pengguna memakai port yang berbeda-beda. */
const withoutPort = (uri: string) => {
  const url = new URL(uri)
  if (LOOPBACK.has(url.hostname)) url.port = ""
  return url.href
}
export const mayReturnTo = (client: Client, uri: string) =>
  URL.canParse(uri) &&
  client.redirects.some(
    (known) =>
      known === uri ||
      (isLoopback(known) && withoutPort(known) === withoutPort(uri))
  )

// ── CIMD: ID aplikasinya adalah alamat keterangannya ─────────────────────────

const MAX_DOCUMENT = 64 * 1024
const TIMEOUT_MS = 5000
const CACHE_MS = 10 * 60 * 1000
const MAX_CACHED = 200

export const isDocumentId = (id: string) => {
  if (!id.startsWith("https://") || !URL.canParse(id)) return false
  const { pathname, hash, username, password, port, hostname } = new URL(id)
  return (
    pathname !== "/" &&
    !hash &&
    !username &&
    !password &&
    !port &&
    isIP(hostname.replace(/^\[|\]$/g, "")) === 0
  )
}

const readDocument = async (address: string) =>
  (
    await download(address, {
      accept: "application/json",
      most: MAX_DOCUMENT,
      timeout: TIMEOUT_MS,
    })
  ).body.toString("utf8")

const cache = new Map<string, { client: Client; until: number }>()

export async function fetchClient(
  id: string,
  read: (address: string) => Promise<string> = readDocument
): Promise<Client> {
  const known = cache.get(id)
  if (known && known.until > Date.now()) return known.client
  let about: (About & { client_id?: unknown }) | null
  try {
    about = JSON.parse(await read(id))
  } catch (error) {
    console.error(`Keterangan aplikasi ${id} tidak terbaca:`, error)
    throw new ClientError("The app’s description couldn’t be loaded.")
  }
  if (about?.client_id !== id) {
    throw new ClientError("The app’s description is for another app.")
  }
  const client = readClient(id, about)
  if (cache.size >= MAX_CACHED) cache.clear()
  cache.set(id, { client, until: Date.now() + CACHE_MS })
  return client
}
