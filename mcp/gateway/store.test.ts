import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Store, type Grant, type Tokens } from "./store"

const KEY = "bfp_kunci-uji"
const DAY = 24 * 60 * 60 * 1000
const grant: Grant = {
  id: "g",
  userId: "u",
  keyId: "k",
  clientId: "c",
  scope: "write",
  zone: "Asia/Jakarta",
}

let folder: string
let store: Store
beforeEach(() => {
  vi.useFakeTimers()
  folder = mkdtempSync(join(tmpdir(), "ws-store-"))
  store = new Store(join(folder, "a.db"))
})
afterEach(() => {
  store.close()
  rmSync(folder, { recursive: true })
  vi.useRealTimers()
})

describe("akses aplikasi", () => {
  it("token membuka kuncinya, sesuai jenisnya, sampai kedaluwarsa", () => {
    const { access, refresh } = store.addGrant(grant, KEY)
    expect(store.open(access, "access")).toEqual({ grant, key: KEY })
    expect(store.open(refresh, "access")).toBeUndefined()
    expect(store.open(access, "refresh")).toBeUndefined()
    expect(store.open(`${access}x`)).toBeUndefined()
    vi.advanceTimersByTime(61 * 60 * 1000)
    expect(store.open(access)).toBeUndefined()
    expect(store.open(refresh, "refresh")?.key).toBe(KEY)
  })

  it("berkasnya tidak memuat kunci maupun token", () => {
    const { access, refresh } = store.addGrant(grant, KEY)
    const files = readdirSync(folder)
      .map((name) => readFileSync(join(folder, name), "latin1"))
      .join("")
    expect(files).toContain("Asia/Jakarta")
    for (const secret of [KEY, access, refresh]) {
      expect(files).not.toContain(secret)
    }
  })

  it("token penyegar diganti; yang lama hanya boleh diulang sebentar", () => {
    const { refresh } = store.addGrant(grant, KEY)
    const next = store.refresh(refresh) as Tokens
    expect(store.open(next.access, "access")?.key).toBe(KEY)
    vi.advanceTimersByTime(30_000)
    expect(store.refresh(refresh)).toHaveProperty("access")
    vi.advanceTimersByTime(31_000)
    expect(store.refresh(refresh)).toBe("stolen")
    expect(store.refresh(next.refresh)).toHaveProperty("access")
    expect(store.refresh(next.access)).toBeUndefined()
  })

  it("yang diputus langsung mati, beserta semua tokennya", () => {
    const { access, refresh } = store.addGrant(grant, KEY)
    store.removeGrant(grant.id)
    expect(store.open(access)).toBeUndefined()
    expect(store.refresh(refresh)).toBeUndefined()
    store.cleanUp()
    expect(store.unusedKeys("u")).toEqual([])
  })

  it("yang lama tidak dipakai dibersihkan, dan kuncinya diingat", () => {
    const app = { id: "c", name: "App", redirects: ["https://example.com/"] }
    store.addClient(app)
    store.addClient({ ...app, id: "lain" })
    store.addGrant(grant, KEY)
    vi.advanceTimersByTime(2 * DAY)
    store.cleanUp()
    expect(store.client("c")).toEqual(app)
    expect(store.client("lain")).toBeUndefined()
    expect(store.unusedKeys("u")).toEqual([])
    vi.advanceTimersByTime(60 * DAY)
    store.cleanUp()
    expect(store.client("c")).toBeUndefined()
    expect(store.unusedKeys("u")).toEqual(["k"])
    expect(store.unusedKeys("orang lain")).toEqual([])
    store.forgetKey("k")
    expect(store.unusedKeys("u")).toEqual([])
  })
})

describe("jadwal", () => {
  const scheduled = {
    userId: "u",
    keyId: "k",
    zone: "Asia/Jakarta",
    since: "2026-12-26T07:00",
  }

  it("kuncinya hanya terbuka dengan rahasianya, dan tidak tertulis di berkas", () => {
    store.saveScheduled(scheduled, KEY, "rahasia")
    expect(store.scheduled("rahasia")).toEqual([{ ...scheduled, key: KEY }])
    expect(store.scheduled("lain")).toEqual([{ ...scheduled, key: undefined }])
    for (const name of readdirSync(folder)) {
      expect(readFileSync(join(folder, name), "latin1")).not.toContain(KEY)
    }
    store.saveScheduled({ ...scheduled, keyId: "k2" }, KEY, "rahasia")
    expect(store.scheduled("rahasia")).toHaveLength(1)
    store.removeScheduled("u")
    expect(store.scheduled("rahasia")).toEqual([])
  })
})

describe("ponsel", () => {
  it("dipakai akun terakhir, dan yang terlewat dilupakan bersamanya", () => {
    store.saveDevice("ponsel", "u")
    store.saveDevice("tablet", "u")
    store.setReminded("u", "2026-12-29T07:00")
    store.saveDevice("tablet", "lain")
    expect(store.devices("u")).toEqual(["ponsel"])
    expect(store.devices("lain")).toEqual(["tablet"])
    expect(store.reminded("u")).toBe("2026-12-29T07:00")
    store.removeDevice("ponsel")
    expect(store.reminded("u")).toBeUndefined()
    vi.advanceTimersByTime(271 * DAY)
    store.cleanUp()
    expect(store.devices("lain")).toEqual([])
  })
})
