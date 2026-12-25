import { createServer, get as getPlain, type Server } from "node:http"
import type { get } from "node:https"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { download, isPublicAddress, isPublicUrl } from "./download"

describe("alamat yang boleh dihubungi", () => {
  it("jaringan server ini tidak bisa dihubungi", () => {
    for (const address of ["160.79.104.10", "2607:6bc0::10"]) {
      expect(isPublicAddress(address), address).toBe(true)
    }
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.100.100.200",
      "0.0.0.0",
      "255.255.255.255",
      "::1",
      "::",
      "fe80::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "64:ff9b::7f00:1",
      "2002:7f00:1::",
      "localhost",
    ]) {
      expect(isPublicAddress(address), address).toBe(false)
    }
  })

  it("hanya https, tanpa kata sandi, dan bukan alamat angka", () => {
    expect(isPublicUrl("https://contoh.id/a.png")).toBe(true)
    for (const text of [
      "http://contoh.id/a.png",
      "file:///etc/passwd",
      "https://a:b@contoh.id/",
      "https://127.0.0.1/",
      "https://2130706433/",
      "https://[::1]/",
      "bukan alamat",
    ]) {
      expect(isPublicUrl(text), text).toBe(false)
    }
  })

  it("nama yang menunjuk ke komputer sendiri ditolak", async () => {
    await expect(
      download("https://localhost/", { most: 10, timeout: 5000 })
    ).rejects.toThrow("Only public")
  })
})

describe("mengunduh", () => {
  let server: Server
  /** Seperti `https.get`, tetapi contoh.id adalah server uji ini. */
  const fake = ((url: string, options: object, done: never) =>
    getPlain(
      url.replace(
        "https://contoh.id",
        `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      ),
      { ...options, lookup: undefined },
      done
    )) as unknown as typeof get
  const fetchFrom = (path: string, redirects = 3) =>
    download(
      `https://contoh.id${path}`,
      { most: 1000, timeout: 5000, redirects },
      fake
    )

  beforeAll(async () => {
    server = createServer((request, response) => {
      const to = (location: string) =>
        response.writeHead(302, { location }).end()
      switch (request.url) {
        case "/pindah":
          return to("/berkas")
        case "/dalam":
          return to("https://169.254.169.254/latest")
        case "/berputar":
          return to("/berputar")
        case "/besar":
          return response.end("x".repeat(2000))
        case "/berkas":
          return response.end("isi")
        default:
          return response.writeHead(404).end()
      }
    })
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  })
  afterAll(() => server.close())

  it("mengikuti pengalihan, tetapi tidak ke jaringan sendiri", async () => {
    const { url, body } = await fetchFrom("/pindah")
    expect(url).toBe("https://contoh.id/berkas")
    expect(body.toString()).toBe("isi")
    await expect(fetchFrom("/dalam")).rejects.toThrow("Only public")
    await expect(fetchFrom("/berputar")).rejects.toThrow("answered 302")
    await expect(fetchFrom("/pindah", 0)).rejects.toThrow("answered 302")
  })

  it("yang terlalu besar atau tidak ada ditolak", async () => {
    await expect(fetchFrom("/besar")).rejects.toThrow("Too big")
    await expect(fetchFrom("/tidak-ada")).rejects.toThrow("answered 404")
  })
})
