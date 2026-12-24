import { describe, expect, test } from "vitest"
// @ts-expect-error: berkas server, tanpa keterangan jenis.
import { linkPreview, readPreview } from "../../backend/link-preview.mjs"

describe("membaca kepala halaman", () => {
  test("mengutamakan keterangan untuk dibagikan", () => {
    expect(
      readPreview(`<head><title>Cadangan</title>
        <meta content='Kopi &amp; teh &#8211; "enak"' property="og:title">
        <meta name=description content="Isi > ringkas
          dua baris">
        <meta property="og:image" content="/foto.jpg?a=1&amp;b=2" />
        <link rel="stylesheet" href="/gaya.css">
        <link rel="icon" href="data:image/png;base64,AA">
        <link rel="shortcut icon" href=/ikon.png>`)
    ).toEqual({
      title: 'Kopi & teh – "enak"',
      description: "Isi > ringkas dua baris",
      image: "/foto.jpg?a=1&b=2",
      icon: "/ikon.png",
    })
  })
  test("tanpa keterangan memakai judul halamannya", () => {
    expect(
      readPreview("<TITLE>\n Beranda &hellip; </TITLE><meta name='x'>")
    ).toEqual({
      title: "Beranda &hellip;",
      description: "",
      image: "",
      icon: "",
    })
    expect(readPreview("").title).toBe("")
  })
})

describe("permintaan pratinjau", () => {
  const ask = (
    response: object | Error,
    req: object = { auth: { id: "u" }, body: { url: "https://a.id" } }
  ) =>
    linkPreview(
      req,
      {
        send: async () => {
          if (response instanceof Error) throw response
          return response
        },
      },
      readPreview
    )
  const page = (headers: Record<string, string>) => ({
    status: 200,
    headers: { "content-type": "text/html", ...headers },
    body: "<title>A</title>",
  })

  test("hanya untuk yang sudah masuk, dan hanya alamat web", async () => {
    await expect(ask(page({}), { auth: null, body: {} })).rejects.toThrow()
    await expect(
      ask(page({}), { auth: { id: "u" }, body: { url: "file:///etc/passwd" } })
    ).rejects.toThrow()
  })
  test("situs yang gagal dibaca tidak dijelaskan sebabnya", async () => {
    expect(await ask(new Error("blocked: private IP"))).toBeNull()
    expect(await ask({ status: 403, headers: {}, body: "" })).toBeNull()
  })
  test("mengenali situs yang melarang disematkan", async () => {
    const frame = async (headers: Record<string, string>) =>
      (await ask(page(headers))).frame
    const csp = "content-security-policy"
    expect(await frame({})).toBe(true)
    expect(await frame({ "x-frame-options": "SAMEORIGIN" })).toBe(false)
    expect(await frame({ [csp]: "frame-ancestors 'self'; x" })).toBe(false)
    expect(await frame({ [csp]: "default-src 'self'" })).toBe(true)
    expect(
      await frame({ [csp]: "frame-ancestors *", "x-frame-options": "DENY" })
    ).toBe(true)
  })
  test("berkas selain halaman tidak punya judul", async () => {
    const pdf = { ...page({}), headers: { "content-type": "application/pdf" } }
    expect(await ask(pdf)).toMatchObject({ title: "", frame: true })
  })
})
