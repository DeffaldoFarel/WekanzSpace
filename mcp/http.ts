import { createHash, randomUUID, timingSafeEqual } from "node:crypto"
import { mkdirSync } from "node:fs"
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http"
import { join } from "node:path"
import { iconText } from "../src/lib/icons"
import { EVERYTHING, type Access } from "../src/lib/agent-access"
import { version } from "../package.json"
import { byPosition } from "../src/lib/page-tree"
import { BaseForgeApi, LoginError, type Session } from "./gateway/baseforge"
import {
  ClientError,
  fetchClient,
  isDocumentId,
  mayReturnTo,
  readClient,
  type Client,
} from "./gateway/clients"
import {
  consentPage,
  errorPage,
  loginPage,
  type Html,
  type TopPage,
} from "./gateway/pages"
import {
  ACCESS_MS,
  Store,
  newSecret,
  type Grant,
  type Tokens,
} from "./gateway/store"
import { Fcm } from "./gateway/fcm"
import { Reminders } from "./gateway/reminders"
import { Schedules, wallTime } from "./gateway/schedules"
import { Busy, Workers } from "./gateway/workers"

// Gerbang untuk agen di luar komputer ini: login, izin, dan MCP lewat HTTP.
// Dijalankan di belakang Caddy, jadi hanya mendengarkan di komputernya sendiri.

const setting = (name: string, usual?: string) => {
  const value = process.env[name] ?? usual
  if (!value) throw new Error(`${name} belum diisi.`)
  return value
}
const PORT = Number(setting("PORT", "5121"))
const PUBLIC_URL = new URL(setting("PUBLIC_URL")).origin
const BASEFORGE_URL = new URL(setting("BASEFORGE_URL")).origin
const BASEFORGE_PROJECT = setting("BASEFORGE_PROJECT")
const DATA_DIR = setting("DATA_DIR")

const RESOURCE = `${PUBLIC_URL}/mcp`
const METADATA = `${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp`
const SCOPES = ["read", "write"]
const COOKIE = "ws_connect"

mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 })
const store = new Store(join(DATA_DIR, "connections.db"))
const workers = new Workers()
const baseforge = new BaseForgeApi(BASEFORGE_URL, BASEFORGE_PROJECT)
const SERVER = { baseUrl: BASEFORGE_URL, projectId: BASEFORGE_PROJECT }
const schedules = new Schedules(store, baseforge, SERVER, DATA_DIR)
const fcm = new Fcm(
  setting("FCM_KEY", "fcm-key.json"),
  setting("FCM_URL", "https://fcm.googleapis.com")
)
const reminders = new Reminders(store, baseforge, schedules, SERVER, fcm)

const MINUTE = 60_000

// ── Menjawab ─────────────────────────────────────────────────────────────────

type Exchange = {
  request: IncomingMessage
  response: ServerResponse
  url: URL
  ip: string
}

/** Kesalahan yang bentuknya ditentukan OAuth. */
class OAuthError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, message: string, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

function send(
  { response }: Exchange,
  status: number,
  body: string,
  headers: Record<string, string>
) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  })
  response.end(body)
}
const sendJson = (
  exchange: Exchange,
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
) =>
  send(exchange, status, JSON.stringify(body), {
    "Content-Type": "application/json",
    ...headers,
  })
const sendPage = (
  exchange: Exchange,
  status: number,
  { html, nonce }: Html,
  headers: Record<string, string> = {}
) =>
  send(exchange, status, html, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; img-src 'self'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
    "Referrer-Policy": "same-origin",
    "X-Frame-Options": "DENY",
    ...headers,
  })

async function readBody(request: IncomingMessage, most: number) {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length
    if (size > most) {
      throw new OAuthError("invalid_request", "Too much data.", 413)
    }
    parts.push(part)
  }
  return Buffer.concat(parts).toString("utf8")
}
const readForm = async ({ request }: Exchange) =>
  new URLSearchParams(await readBody(request, 64 * 1024))

// ── Pembatas laju ────────────────────────────────────────────────────────────

const counts = new Map<string, { count: number; until: number }>()
function limit(name: string, ip: string, most: number, period: number) {
  const id = `${name} ${ip}`
  const now = Date.now()
  let entry = counts.get(id)
  if (!entry || entry.until < now) {
    entry = { count: 0, until: now + period }
    counts.set(id, entry)
  }
  if (++entry.count > most) {
    throw new OAuthError(
      "temporarily_unavailable",
      "Too many attempts. Please wait a moment.",
      429
    )
  }
}

// ── Meminta izin ─────────────────────────────────────────────────────────────

type Pending = {
  id: string
  /** Hanya browser yang memulainya yang boleh melanjutkan. */
  browser: string
  client: Client
  redirect: string
  state: string | null
  challenge: string
  mayWrite: boolean
  until: number
  login?: { session: Session; pages: TopPage[] }
}
type Code = {
  client: string
  redirect: string
  challenge: string
  tokens: Tokens
  grant: Grant
  key: string
  until: number
}
const pending = new Map<string, Pending>()
const codes = new Map<string, Code>()
const MAX_PENDING = 1000

const findClient = async (id: string): Promise<Client> => {
  const client = isDocumentId(id) ? await fetchClient(id) : store.client(id)
  if (!client) {
    throw new ClientError("This app isn’t registered here anymore.")
  }
  return client
}

function browserOf({ request }: Exchange) {
  const cookies = (request.headers.cookie ?? "").split(/;\s*/)
  const found = cookies.find((text) => text.startsWith(`${COOKIE}=`))
  return found?.slice(COOKIE.length + 1)
}

function goBack(
  exchange: Exchange,
  { redirect, state }: Pick<Pending, "redirect" | "state">,
  result: Record<string, string>
) {
  const url = new URL(redirect)
  for (const [name, value] of Object.entries(result)) {
    url.searchParams.set(name, value)
  }
  if (state !== null) url.searchParams.set("state", state)
  url.searchParams.set("iss", PUBLIC_URL)
  send(exchange, 303, "", { Location: url.href })
}

async function authorize(exchange: Exchange) {
  limit("authorize", exchange.ip, 60, 10 * MINUTE)
  const { searchParams: params } = exchange.url
  const client = await findClient(params.get("client_id") ?? "")
  const redirect = params.get("redirect_uri") ?? client.redirects[0]
  if (!mayReturnTo(client, redirect)) {
    throw new ClientError("The app asked to return to an unknown address.")
  }
  const state = params.get("state")
  const refuse = (error: string, description: string) =>
    goBack(
      exchange,
      { redirect, state },
      { error, error_description: description }
    )
  if (params.get("response_type") !== "code") {
    return refuse("unsupported_response_type", "Only code is supported.")
  }
  const challenge = params.get("code_challenge") ?? ""
  if (
    params.get("code_challenge_method") !== "S256" ||
    !/^[\w-]{43}$/.test(challenge)
  ) {
    return refuse("invalid_request", "PKCE with S256 is required.")
  }
  if (!isThisServer(params.get("resource"))) {
    return refuse("invalid_target", "Unknown resource.")
  }
  const scopes = (params.get("scope") ?? "").split(" ").filter(Boolean)

  if (pending.size >= MAX_PENDING) {
    throw new OAuthError("temporarily_unavailable", "Try again later.", 503)
  }
  const browser = browserOf(exchange) ?? newSecret()
  const entry: Pending = {
    id: newSecret(),
    browser,
    client,
    redirect,
    state,
    challenge,
    // Tanpa keterangan, penggunanya yang memilih.
    mayWrite: scopes.length === 0 || scopes.includes("write"),
    until: Date.now() + 15 * MINUTE,
  }
  pending.set(entry.id, entry)
  const secure = PUBLIC_URL.startsWith("https:") ? "; Secure" : ""
  sendPage(exchange, 200, loginPage(shown(entry)), {
    "Set-Cookie": `${COOKIE}=${browser}; Path=/oauth; HttpOnly; SameSite=Lax; Max-Age=900${secure}`,
  })
}

const isThisServer = (resource: string | null) =>
  resource === null || resource === RESOURCE || resource === `${RESOURCE}/`

const shown = ({ id, client, redirect }: Pending) => ({
  nonce: newSecret(),
  request: id,
  client,
  redirect,
})

function continuePending(exchange: Exchange, form: URLSearchParams): Pending {
  const { origin } = exchange.request.headers
  const entry = pending.get(form.get("request") ?? "")
  const valid =
    entry &&
    entry.until > Date.now() &&
    entry.browser === browserOf(exchange) &&
    (origin === undefined || origin === PUBLIC_URL)
  if (!valid) throw new ClientError("This page has expired.")
  return entry
}

function close(entry: Pending) {
  pending.delete(entry.id)
  if (entry.login) void baseforge.logout(entry.login.session)
}

async function login(exchange: Exchange) {
  const form = await readForm(exchange)
  const entry = continuePending(exchange, form)
  const email = (form.get("email") ?? "").trim()
  try {
    limit("login", exchange.ip, 20, 10 * MINUTE)
    const session = await baseforge.login(
      email,
      form.get("password") ?? "",
      exchange.ip
    )
    if (entry.login) void baseforge.logout(entry.login.session)
    const pages = (await baseforge.pages(session))
      .filter((page) => !page.parent && !page.trashedAt && !page.synced)
      .sort(byPosition)
      .map(({ id, icon, title }) => ({
        id,
        title: `${iconText(icon) && `${iconText(icon)} `}${title || "Untitled"}`,
      }))
    entry.login = { session, pages }
  } catch (error) {
    if (!(error instanceof LoginError || error instanceof OAuthError)) {
      throw error
    }
    const { message } = error
    return sendPage(
      exchange,
      400,
      loginPage(shown(entry), { email, error: message })
    )
  }
  sendConsent(exchange, 200, entry)
}

const sendConsent = (
  exchange: Exchange,
  status: number,
  entry: Pending,
  error = ""
) =>
  sendPage(
    exchange,
    status,
    consentPage(
      shown(entry),
      entry.login!.session.email,
      entry.login!.pages,
      entry.mayWrite,
      error
    )
  )

function readZone(zone: string | null) {
  try {
    return new Intl.DateTimeFormat("en", {
      timeZone: zone || "UTC",
    }).resolvedOptions().timeZone
  } catch {
    return "UTC"
  }
}

async function consent(exchange: Exchange) {
  const form = await readForm(exchange)
  const entry = continuePending(exchange, form)
  const { client, redirect, challenge } = entry
  if (!entry.login) throw new ClientError("This page has expired.")
  if (form.get("answer") !== "allow") {
    close(entry)
    return goBack(exchange, entry, {
      error: "access_denied",
      error_description: "The user didn’t allow it.",
    })
  }
  const { session, pages } = entry.login
  const scope =
    entry.mayWrite && form.get("scope") === "write" ? "write" : "read"
  const chosen = new Set(form.getAll("page"))
  const hidden = pages.flatMap(({ id }) => (chosen.has(id) ? [] : [id]))
  if (pages.length > 0 && hidden.length === pages.length) {
    return sendConsent(exchange, 400, entry, "Choose at least one page.")
  }
  const access: Access =
    hidden.length > 0 ? { mode: "except", pages: hidden } : EVERYTHING

  // Dua klik tidak membuat dua kunci.
  pending.delete(entry.id)
  let created: { id: string; key: string }
  try {
    // Sisa sambungan lama yang aksesnya sudah kedaluwarsa.
    for (const old of store.unusedKeys(session.userId)) {
      await baseforge.revokeKey(session.access, old)
      store.forgetKey(old)
    }
    created = await baseforge.createKey(session, client.name, scope, access)
  } catch (error) {
    if (!(error instanceof LoginError)) throw error
    pending.set(entry.id, entry)
    return sendConsent(exchange, 400, entry, error.message)
  }
  const grant: Grant = {
    id: randomUUID(),
    userId: session.userId,
    keyId: created.id,
    clientId: client.id,
    scope,
    zone: readZone(form.get("zone")),
  }
  const code = newSecret("ws_code_")
  codes.set(code, {
    client: client.id,
    redirect,
    challenge,
    tokens: store.addGrant(grant, created.key),
    grant,
    key: created.key,
    until: Date.now() + 5 * MINUTE,
  })
  void baseforge.logout(session)
  goBack(exchange, entry, { code })
}

// ── Token ────────────────────────────────────────────────────────────────────

/** Akses yang tidak akan dipakai lagi, beserta kuncinya di BaseForge. */
async function end(grant: Grant, key: string) {
  store.removeGrant(grant.id)
  workers.stop(grant.id)
  await baseforge.retire(key).catch(console.error)
}

const matches = (challenge: string, verifier: string) => {
  const made = createHash("sha256").update(verifier).digest("base64url")
  return (
    made.length === challenge.length &&
    timingSafeEqual(Buffer.from(made), Buffer.from(challenge))
  )
}

const invalidGrant = () =>
  new OAuthError("invalid_grant", "This access has expired or was revoked.")

async function token(exchange: Exchange) {
  limit("token", exchange.ip, 120, 10 * MINUTE)
  const form = await readForm(exchange)
  const field = (name: string) => form.get(name) ?? ""
  if (!isThisServer(form.get("resource"))) {
    throw new OAuthError("invalid_target", "Unknown resource.")
  }
  let tokens: Tokens
  let grant: Grant
  switch (field("grant_type")) {
    case "authorization_code": {
      const text = field("code")
      const code = codes.get(text)
      // Sekali pakai, juga bila yang lainnya salah.
      codes.delete(text)
      if (!code) throw invalidGrant()
      const valid =
        code.until > Date.now() &&
        code.client === field("client_id") &&
        (!form.has("redirect_uri") ||
          code.redirect === field("redirect_uri")) &&
        matches(code.challenge, field("code_verifier"))
      if (!valid) {
        await end(code.grant, code.key)
        throw invalidGrant()
      }
      ;({ tokens, grant } = code)
      break
    }
    case "refresh_token": {
      const old = field("refresh_token")
      const opened = store.open(old, "refresh")
      if (
        !opened ||
        (form.has("client_id") && opened.grant.clientId !== field("client_id"))
      ) {
        throw invalidGrant()
      }
      if (!(await baseforge.isAccepted(opened.key))) {
        store.removeGrant(opened.grant.id)
        workers.stop(opened.grant.id)
        throw invalidGrant()
      }
      const next = store.refresh(old)
      if (next === "stolen") await end(opened.grant, opened.key)
      if (!next || next === "stolen") throw invalidGrant()
      tokens = next
      grant = opened.grant
      break
    }
    default:
      throw new OAuthError("unsupported_grant_type", "Unknown grant type.")
  }
  sendJson(exchange, 200, {
    access_token: tokens.access,
    refresh_token: tokens.refresh,
    token_type: "Bearer",
    expires_in: ACCESS_MS / 1000,
    scope: grant.scope === "write" ? "read write" : "read",
  })
}

async function revoke(exchange: Exchange) {
  limit("token", exchange.ip, 120, 10 * MINUTE)
  const opened = store.open((await readForm(exchange)).get("token") ?? "")
  if (opened) await end(opened.grant, opened.key)
  sendJson(exchange, 200, {})
}

async function register(exchange: Exchange) {
  limit("register", exchange.ip, 30, 60 * MINUTE)
  let about: object | null
  try {
    about = JSON.parse(await readBody(exchange.request, 64 * 1024))
  } catch (error) {
    if (error instanceof OAuthError) throw error
    about = null
  }
  let client: Client
  try {
    client = readClient(newSecret("ws_app_"), about ?? {})
  } catch (error) {
    if (!(error instanceof ClientError)) throw error
    throw new OAuthError("invalid_client_metadata", error.message)
  }
  store.addClient(client)
  sendJson(exchange, 201, {
    client_id: client.id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: client.name,
    redirect_uris: client.redirects,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  })
}

// ── MCP ──────────────────────────────────────────────────────────────────────

const MAX_MESSAGE = 4 * 1024 * 1024
/** Kunci diperiksa sesering ini, juga bila agen tidak membaca apa pun. */
const CHECK_MS = MINUTE
const checked = new Map<string, number>()

function challenge(exchange: Exchange, known: boolean) {
  const error = known
    ? `error="invalid_token", error_description="The access has expired or was revoked", `
    : ""
  sendJson(
    exchange,
    401,
    { error: known ? "invalid_token" : "unauthorized" },
    {
      "WWW-Authenticate": `Bearer ${error}resource_metadata="${METADATA}", scope="${SCOPES.join(" ")}"`,
    }
  )
}

/** Situs lain tidak boleh memakai gerbang ini lewat browser pengguna. */
const mayCall = (origin: string | undefined) =>
  origin === undefined ||
  origin === PUBLIC_URL ||
  /^https:\/\/([\w-]+\.)?claude\.(ai|com)$/.test(origin)

async function mcp(exchange: Exchange) {
  const { request } = exchange
  if (!mayCall(request.headers.origin)) {
    return sendJson(exchange, 403, { error: "forbidden_origin" })
  }
  const [, bearer] =
    request.headers.authorization?.match(/^Bearer ([\w-]+)$/i) ?? []
  const opened = bearer && store.open(bearer, "access")
  if (!opened) return challenge(exchange, Boolean(bearer))
  const { grant, key } = opened
  const drop = () => {
    store.removeGrant(grant.id)
    workers.stop(grant.id)
    checked.delete(grant.id)
    challenge(exchange, true)
  }
  if (request.method !== "POST") {
    return sendJson(
      exchange,
      405,
      { error: "method_not_allowed" },
      { Allow: "POST" }
    )
  }
  const body = await readBody(request, MAX_MESSAGE)
  if (Date.now() - (checked.get(grant.id) ?? 0) > CHECK_MS) {
    if (!(await baseforge.isAccepted(key))) return drop()
    checked.set(grant.id, Date.now())
  }
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(request.headers)) {
    if (typeof value !== "string") continue
    if (/^(accept|content-type|mcp-.+)$/.test(name)) headers[name] = value
  }
  const reply = await workers.ask(grant, { ...SERVER, key }, headers, body)
  if (reply === "rejected") return drop()
  send(exchange, reply.status, reply.body, reply.headers)
}

// ── Jadwal ───────────────────────────────────────────────────────────────────

/** Pemilik sesi login yang dikirim websitenya. */
async function sessionUser({ request }: Exchange): Promise<string | undefined> {
  const [, token] =
    request.headers.authorization?.match(/^Bearer ([\w.-]+)$/i) ?? []
  // Agen memegang kunci, bukan sesi; ia tidak boleh mengatur ini.
  return token && !token.startsWith("bfp_") ? baseforge.owner(token) : undefined
}

async function readJson({
  request,
}: Exchange): Promise<Record<string, unknown>> {
  const body = await readBody(request, 4096)
  try {
    return JSON.parse(body) ?? {}
  } catch {
    return {}
  }
}

/** Dipanggil websitenya, dengan sesi login penggunanya. */
async function scheduling(exchange: Exchange) {
  limit("schedules", exchange.ip, 200, 10 * MINUTE)
  const { request } = exchange
  const user = await sessionUser(exchange)
  if (!user) return sendJson(exchange, 401, { error: "unauthorized" })

  if (request.method === "POST") {
    const sent = await readJson(exchange)
    const key = String(sent.key ?? "")
    const [info, owner] = /^bfp_[\w-]+$/.test(key)
      ? await Promise.all([baseforge.keyInfo(key), baseforge.owner(key)])
      : []
    if (info?.scope !== "write" || owner !== user) {
      throw new OAuthError("invalid_request", "This key can’t be used.")
    }
    const zone = readZone(typeof sent.zone === "string" ? sent.zone : null)
    await schedules.turnOn(
      { userId: user, keyId: info.id, zone, since: wallTime(zone) },
      key
    )
  } else if (request.method === "DELETE") await schedules.turnOff(user)
  sendJson(exchange, 200, await schedules.status(user))
}

// ── Ponsel yang menerima pengingat ───────────────────────────────────────────

async function devices(exchange: Exchange) {
  limit("devices", exchange.ip, 100, 10 * MINUTE)
  const user = await sessionUser(exchange)
  if (!user) return sendJson(exchange, 401, { error: "unauthorized" })
  const { device } = await readJson(exchange)
  if (typeof device !== "string" || !/^[\w-]{10,200}$/.test(device)) {
    throw new OAuthError("invalid_request", "This phone can’t be used.")
  }
  const known = store.devices(user).includes(device)
  if (exchange.request.method === "DELETE") {
    if (known) store.removeDevice(device)
  } else if (!fcm.available) {
    throw new OAuthError(
      "temporarily_unavailable",
      "Notifications aren’t available on this server.",
      503
    )
  } else if (exchange.url.pathname.endsWith("/test")) {
    limit("test", user, 10, 10 * MINUTE)
    if (!known || !(await reminders.test(device))) {
      throw new OAuthError(
        "invalid_request",
        "This phone can’t be reached. Turn reminders off and on again."
      )
    }
  } else reminders.add(device, user)
  sendJson(exchange, 200, { ok: true })
}

// ── Alamat ───────────────────────────────────────────────────────────────────

const resourceMetadata = (exchange: Exchange) =>
  sendJson(exchange, 200, {
    resource: RESOURCE,
    authorization_servers: [PUBLIC_URL],
    scopes_supported: SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "WekanzSpace",
  })
const serverMetadata = (exchange: Exchange) =>
  sendJson(exchange, 200, {
    issuer: PUBLIC_URL,
    authorization_endpoint: `${PUBLIC_URL}/oauth/authorize`,
    token_endpoint: `${PUBLIC_URL}/oauth/token`,
    registration_endpoint: `${PUBLIC_URL}/oauth/register`,
    revocation_endpoint: `${PUBLIC_URL}/oauth/revoke`,
    scopes_supported: SCOPES,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  })

const ROUTES: Record<string, (exchange: Exchange) => unknown> = {
  "GET /.well-known/oauth-protected-resource": resourceMetadata,
  "GET /.well-known/oauth-protected-resource/mcp": resourceMetadata,
  "GET /.well-known/oauth-authorization-server": serverMetadata,
  "GET /oauth/authorize": authorize,
  "POST /oauth/login": login,
  "POST /oauth/consent": consent,
  "POST /oauth/token": token,
  "POST /oauth/revoke": revoke,
  "POST /oauth/register": register,
  "GET /oauth/schedules": scheduling,
  "POST /oauth/schedules": scheduling,
  "DELETE /oauth/schedules": scheduling,
  "POST /oauth/devices": devices,
  "DELETE /oauth/devices": devices,
  "POST /oauth/devices/test": devices,
  "GET /oauth/health": (exchange) =>
    sendJson(exchange, 200, { ok: true, version }),
}
/** Yang dibuka di browser, jadi kesalahannya berupa halaman. */
const PAGES = new Set(["/oauth/authorize", "/oauth/login", "/oauth/consent"])

async function handle(exchange: Exchange) {
  const { request, url } = exchange
  const { pathname } = url
  if (pathname === "/mcp") return mcp(exchange)
  const route = ROUTES[`${request.method} ${pathname}`]
  if (route) return route(exchange)
  sendJson(exchange, 404, { error: "not_found" })
}

function fail(exchange: Exchange, error: unknown) {
  const { response, url } = exchange
  if (response.headersSent) return response.end()
  const expected = error instanceof OAuthError || error instanceof ClientError
  if (!expected && !(error instanceof Busy)) console.error(error)
  const status =
    error instanceof OAuthError
      ? error.status
      : error instanceof ClientError
        ? 400
        : error instanceof Busy
          ? 503
          : 500
  const message = expected
    ? error.message
    : "Something went wrong. Please try again."
  if (PAGES.has(url.pathname)) {
    return sendPage(exchange, status, errorPage(newSecret(), message))
  }
  sendJson(exchange, status, {
    error: error instanceof OAuthError ? error.code : "server_error",
    error_description: message,
  })
}

const LOCAL = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"])
const server = createServer((request, response) => {
  const url = URL.parse(request.url ?? "/", PUBLIC_URL)
  if (!url) {
    response.writeHead(400).end()
    return
  }
  const peer = request.socket.remoteAddress ?? ""
  // Alamat terakhir ditambahkan Caddy; yang sebelumnya bisa dikarang.
  const forwarded = String(request.headers["x-forwarded-for"] ?? "")
    .split(",")
    .at(-1)!
    .trim()
  const exchange: Exchange = {
    request,
    response,
    url,
    ip: LOCAL.has(peer) && forwarded ? forwarded : peer,
  }
  handle(exchange).catch((error: unknown) => fail(exchange, error))
})
server.listen(PORT, "127.0.0.1", () => {
  console.log(`MCP WekanzSpace: ${RESOURCE}`)
  schedules.start()
  reminders.start()
})

function cleanUp() {
  const now = Date.now()
  for (const [id, { until }] of counts) if (until < now) counts.delete(id)
  for (const entry of pending.values()) if (entry.until < now) close(entry)
  for (const [text, { until, grant, key }] of codes) {
    if (until > now) continue
    codes.delete(text)
    void end(grant, key)
  }
}
const timers = [
  setInterval(cleanUp, MINUTE),
  setInterval(() => store.cleanUp(), 60 * MINUTE),
]
store.cleanUp()

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    timers.forEach(clearInterval)
    workers.stopAll()
    schedules.stop()
    reminders.stop()
    server.close(() => {
      store.close()
      process.exit()
    })
    server.closeIdleConnections()
    setTimeout(() => process.exit(), 5000).unref()
  })
}
