import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto"
import { DatabaseSync } from "node:sqlite"
import type { Client } from "./clients"

// Aplikasi yang terdaftar dan aksesnya. Token hanya disimpan hash-nya, dan
// kunci BaseForge dikunci dengan token itu. Kunci untuk jadwal harus bisa dibuka
// tanpa penggunanya, jadi rahasianya ada di berkas lain (schedules.ts). Isi
// berkas ini saja tidak cukup untuk membuka akun siapa pun.

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
export const ACCESS_MS = HOUR
const REFRESH_MS = 60 * DAY
/** Jawabannya bisa hilang di jalan, jadi aplikasinya boleh mengulang. */
const REPEAT_MS = MINUTE
const UNUSED_CLIENT_MS = DAY
/** Google melupakan ponsel yang aplikasinya tidak dibuka selama ini. */
const DEVICE_MS = 270 * DAY
const MOST_DEVICES = 10

export type Grant = {
  id: string
  userId: string
  keyId: string
  clientId: string
  scope: "read" | "write"
  /** Zona waktu pemiliknya, untuk arti "hari ini". */
  zone: string
}
/** Pengguna yang jadwalnya dijalankan di sini. */
export type Scheduled = {
  userId: string
  keyId: string
  zone: string
  /** Sejak kapan, dalam jam dinding zona itu. */
  since: string
}
export type Opened = { grant: Grant; key: string }
export type Tokens = { access: string; refresh: string }

const hash = (token: string) => createHash("sha256").update(token).digest("hex")
export const newSecret = (prefix = "") =>
  prefix + randomBytes(32).toString("base64url")

const secretOf = (token: string) =>
  createHmac("sha256", token).update("wekanzspace key").digest()
function lock(key: string, token: string): Buffer {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", secretOf(token), iv)
  const body = Buffer.concat([cipher.update(key, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body])
}
function unlock(locked: Uint8Array, token: string): string {
  const data = Buffer.from(locked)
  const cipher = createDecipheriv(
    "aes-256-gcm",
    secretOf(token),
    data.subarray(0, 12)
  )
  cipher.setAuthTag(data.subarray(12, 28))
  return cipher.update(data.subarray(28), undefined, "utf8") + cipher.final()
}

type GrantRow = {
  id: string
  user_id: string
  key_id: string
  client_id: string
  scope: "read" | "write"
  zone: string
}
type TokenRow = GrantRow & {
  kind: "access" | "refresh"
  locked_key: Uint8Array
  replaced: number | null
}

export class Store {
  private readonly db: DatabaseSync

  constructor(file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, redirects TEXT NOT NULL,
        created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS grants (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, key_id TEXT NOT NULL,
        client_id TEXT NOT NULL, scope TEXT NOT NULL, zone TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tokens (
        hash TEXT PRIMARY KEY,
        grant_id TEXT NOT NULL REFERENCES grants(id) ON DELETE CASCADE,
        kind TEXT NOT NULL, locked_key BLOB NOT NULL,
        expires INTEGER NOT NULL, replaced INTEGER
      );
      CREATE INDEX IF NOT EXISTS tokens_grant ON tokens(grant_id);
      CREATE TABLE IF NOT EXISTS unused_keys (
        key_id TEXT PRIMARY KEY, user_id TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS scheduled (
        user_id TEXT PRIMARY KEY, key_id TEXT NOT NULL,
        locked_key BLOB NOT NULL, zone TEXT NOT NULL, since TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS devices (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, seen INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS reminded (
        user_id TEXT PRIMARY KEY, at TEXT NOT NULL
      );
    `)
  }
  close = () => this.db.close()

  // ── Aplikasi yang mendaftar sendiri (DCR) ──────────────────────────────────

  addClient({ id, name, redirects }: Client) {
    this.db
      .prepare("INSERT INTO clients VALUES (?, ?, ?, ?)")
      .run(id, name, JSON.stringify(redirects), Date.now())
  }
  client(id: string): Client | undefined {
    const row = this.db
      .prepare("SELECT id, name, redirects FROM clients WHERE id = ?")
      .get(id) as { id: string; name: string; redirects: string } | undefined
    return row && { ...row, redirects: JSON.parse(row.redirects) }
  }

  // ── Akses ──────────────────────────────────────────────────────────────────

  private transaction<T>(run: () => T): T {
    this.db.exec("BEGIN IMMEDIATE")
    try {
      const result = run()
      this.db.exec("COMMIT")
      return result
    } catch (error) {
      this.db.exec("ROLLBACK")
      throw error
    }
  }

  private issue(grant: string, key: string): Tokens {
    const add = this.db.prepare(
      "INSERT INTO tokens VALUES (?, ?, ?, ?, ?, NULL)"
    )
    const make = (kind: string, lifetime: number) => {
      const token = newSecret(`ws_${kind}_`)
      const expires = Date.now() + lifetime
      add.run(hash(token), grant, kind, lock(key, token), expires)
      return token
    }
    return {
      access: make("access", ACCESS_MS),
      refresh: make("refresh", REFRESH_MS),
    }
  }

  addGrant(grant: Grant, key: string): Tokens {
    const { id, userId, keyId, clientId, scope, zone } = grant
    return this.transaction(() => {
      this.db
        .prepare("INSERT INTO grants VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, userId, keyId, clientId, scope, zone)
      return this.issue(id, key)
    })
  }

  private find(token: string): (Opened & TokenRow) | undefined {
    const row = this.db
      .prepare(
        `SELECT grants.*, kind, locked_key, replaced FROM tokens
         JOIN grants ON grants.id = grant_id
         WHERE hash = ? AND expires > ?`
      )
      .get(hash(token), Date.now()) as TokenRow | undefined
    if (!row) return undefined
    return {
      ...row,
      key: unlock(row.locked_key, token),
      grant: {
        id: row.id,
        userId: row.user_id,
        keyId: row.key_id,
        clientId: row.client_id,
        scope: row.scope,
        zone: row.zone,
      },
    }
  }

  /** Akses di balik sebuah token, yang mana pun. */
  open(token: string, kind?: "access" | "refresh"): Opened | undefined {
    const found = this.find(token)
    if (!found || (kind && found.kind !== kind)) return undefined
    return { grant: found.grant, key: found.key }
  }

  /**
   * Tukar token penyegar dengan sepasang yang baru. Yang sudah lama ditukar
   * tetapi dipakai lagi berarti ada salinannya: `stolen`.
   */
  refresh(token: string): Tokens | "stolen" | undefined {
    return this.transaction(() => {
      const found = this.find(token)
      if (found?.kind !== "refresh") return undefined
      const now = Date.now()
      if (found.replaced !== null && now - found.replaced > REPEAT_MS) {
        return "stolen"
      }
      this.db
        .prepare("UPDATE tokens SET replaced = ? WHERE hash = ?")
        .run(found.replaced ?? now, hash(token))
      return this.issue(found.grant.id, found.key)
    })
  }

  removeGrant(id: string) {
    this.db.prepare("DELETE FROM grants WHERE id = ?").run(id)
  }

  // ── Jadwal ─────────────────────────────────────────────────────────────────

  saveScheduled(
    { userId, keyId, zone, since }: Scheduled,
    key: string,
    secret: string
  ) {
    this.db
      .prepare("INSERT OR REPLACE INTO scheduled VALUES (?, ?, ?, ?, ?)")
      .run(userId, keyId, lock(key, secret), zone, since)
  }
  /** Beserta kuncinya; kosong bila rahasianya sudah lain. */
  scheduled(secret: string): (Scheduled & { key?: string })[] {
    const rows = this.db.prepare("SELECT * FROM scheduled").all() as {
      user_id: string
      key_id: string
      locked_key: Uint8Array
      zone: string
      since: string
    }[]
    return rows.map((row) => {
      let key: string | undefined
      try {
        key = unlock(row.locked_key, secret)
      } catch {
        // Berkas rahasianya hilang atau diganti.
      }
      const { user_id: userId, key_id: keyId, zone, since } = row
      return { userId, keyId, zone, since, key }
    })
  }
  removeScheduled(user: string) {
    this.db.prepare("DELETE FROM scheduled WHERE user_id = ?").run(user)
  }

  // ── Ponsel yang menerima pengingat ─────────────────────────────────────────

  /** Satu ponsel hanya untuk satu akun, yang terakhir menyalakannya. */
  saveDevice(id: string, user: string, now = Date.now()) {
    this.transaction(() => {
      this.db
        .prepare("INSERT OR REPLACE INTO devices VALUES (?, ?, ?)")
        .run(id, user, now)
      this.db
        .prepare(
          `DELETE FROM devices WHERE user_id = ? AND id NOT IN (
             SELECT id FROM devices WHERE user_id = ?
             ORDER BY seen DESC LIMIT ?)`
        )
        .run(user, user, MOST_DEVICES)
    })
  }
  removeDevice(id: string) {
    this.db.prepare("DELETE FROM devices WHERE id = ?").run(id)
    // Bila nanti dinyalakan lagi, yang terlewat tidak disusul.
    this.db.exec(
      "DELETE FROM reminded WHERE user_id NOT IN (SELECT user_id FROM devices)"
    )
  }
  devices = (user: string) =>
    this.db
      .prepare("SELECT id FROM devices WHERE user_id = ? ORDER BY seen")
      .all(user)
      .map(({ id }) => String(id))

  /** Pengingat sampai kapan yang sudah dikirim, dalam jam dindingnya. */
  reminded(user: string): string | undefined {
    const row = this.db
      .prepare("SELECT at FROM reminded WHERE user_id = ?")
      .get(user)
    return row && String(row.at)
  }
  setReminded(user: string, at: string) {
    this.db
      .prepare("INSERT OR REPLACE INTO reminded VALUES (?, ?)")
      .run(user, at)
  }

  // ── Kebersihan ─────────────────────────────────────────────────────────────

  cleanUp(now = Date.now()) {
    this.transaction(() => {
      this.db.prepare("DELETE FROM tokens WHERE expires <= ?").run(now)
      // Kuncinya hanya bisa dicabut oleh pemiliknya; lihat unusedKeys().
      const idle = "id NOT IN (SELECT grant_id FROM tokens)"
      this.db.exec(
        `INSERT OR IGNORE INTO unused_keys SELECT key_id, user_id FROM grants WHERE ${idle}`
      )
      this.db.exec(`DELETE FROM grants WHERE ${idle}`)
      this.db
        .prepare(
          `DELETE FROM clients WHERE created < ?
           AND id NOT IN (SELECT client_id FROM grants)`
        )
        .run(now - UNUSED_CLIENT_MS)
      this.db.prepare("DELETE FROM devices WHERE seen < ?").run(now - DEVICE_MS)
    })
  }

  /** Kunci pengguna ini yang aksesnya sudah kedaluwarsa. */
  unusedKeys = (user: string) =>
    this.db
      .prepare("SELECT key_id FROM unused_keys WHERE user_id = ?")
      .all(user)
      .map(({ key_id: id }) => String(id))
  forgetKey(id: string) {
    this.db.prepare("DELETE FROM unused_keys WHERE key_id = ?").run(id)
  }
}
