import { afterEach, describe, expect, it, vi } from "vitest"
import {
  ClientError,
  fetchClient,
  isDocumentId,
  mayReturnTo,
  readClient,
} from "./clients"

const client = (...redirects: string[]) =>
  readClient("id", { client_name: "App", redirect_uris: redirects })

afterEach(() => vi.restoreAllMocks())

describe("alamat kembali", () => {
  it("harus https, atau http di komputer sendiri", () => {
    for (const uri of [
      "https://claude.ai/api/mcp/auth_callback",
      "http://localhost:3118/callback",
      "http://127.0.0.1/callback",
    ]) {
      expect(client(uri).redirects).toEqual([uri])
    }
    for (const uri of [
      "http://example.com/callback",
      "javascript:alert(1)",
      "https://user:pass@example.com/",
      "https://example.com/#bagian",
      "bukan alamat",
      7,
    ]) {
      expect(() => client(uri as string), String(uri)).toThrow(ClientError)
    }
    expect(() => client()).toThrow(ClientError)
  })

  it("sama persis dengan yang terdaftar; port hanya bebas di komputer sendiri", () => {
    const web = client("https://claude.ai/callback")
    expect(mayReturnTo(web, "https://claude.ai/callback")).toBe(true)
    for (const uri of [
      "https://claude.ai:8443/callback",
      "https://claude.ai/callback/lain",
      "https://claude.ai/callback?next=x",
      "https://claude.ai.example.com/callback",
      "",
    ]) {
      expect(mayReturnTo(web, uri), uri).toBe(false)
    }
    const local = client("http://localhost/callback")
    expect(mayReturnTo(local, "http://localhost:51234/callback")).toBe(true)
    expect(mayReturnTo(local, "http://localhost:51234/lain")).toBe(false)
    expect(mayReturnTo(local, "http://127.0.0.1:51234/callback")).toBe(false)
  })
})

describe("keterangan aplikasi", () => {
  const id = (name: string) => `https://example.com/${name}.json`
  const about = (client_id: string, more = {}) =>
    JSON.stringify({
      client_id,
      client_name: "  Agen\n\u202eku ",
      redirect_uris: ["https://example.com/back"],
      ...more,
    })

  it("dibaca sekali, namanya dirapikan", async () => {
    const read = vi.fn(async () => about(id("a")))
    expect(await fetchClient(id("a"), read)).toEqual({
      id: id("a"),
      name: "Agen ku",
      redirects: ["https://example.com/back"],
    })
    await fetchClient(id("a"), read)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("milik aplikasi lain, rusak, atau tidak terbaca ditolak", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const refused = (name: string, read: () => Promise<string>) =>
      expect(fetchClient(id(name), read)).rejects.toThrow(ClientError)
    await refused("b", async () => about(id("lain")))
    await refused("c", async () => "<html>")
    await refused("d", async () => "null")
    await refused("e", async () => about(id("e"), { redirect_uris: [] }))
    await refused("f", async () => {
      throw new Error("mati")
    })
  })

  it("alamatnya harus https biasa dengan nama host", () => {
    expect(isDocumentId("https://claude.ai/oauth/metadata")).toBe(true)
    for (const text of [
      "https://claude.ai/",
      "http://claude.ai/oauth",
      "https://127.0.0.1/oauth",
      "https://[::1]/oauth",
      "https://claude.ai:8443/oauth",
      "https://a:b@claude.ai/oauth",
      "ws_app_abc",
    ]) {
      expect(isDocumentId(text), text).toBe(false)
    }
  })
})
