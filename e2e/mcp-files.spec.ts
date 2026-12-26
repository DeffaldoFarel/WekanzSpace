import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect } from "@playwright/test"
import { connect } from "../src/lib/baseforge"
import {
  createDatabase,
  createRow,
  fetchDatabases,
  loadTables,
  updateDatabase,
} from "../src/lib/databases"
import { saveContent, saveEverything, uploadFile } from "../src/lib/documents"
import { createPage, fetchPages, trashPage, updatePage } from "../src/lib/pages"
import { lockTable } from "../src/lib/table"
import { agent, closeAgents, column, imageOf, type Key } from "./agent"
import {
  PNG,
  editor,
  makeKey,
  noise,
  openPage,
  register,
  test,
} from "./helpers"

// Gambar, file, versi lama, dan perintah siap pakai untuk agen.

test.afterEach(closeAgents)

const undoId = (text: string) => text.match(/undo with change: (\S+)/)![1]
const addressIn = (text: string) => text.match(/wekanz-file:[^\s)"]+/)![0]

/** PDF satu halaman yang berisi `text`. */
function pdf(text: string) {
  const stream = `BT /F1 24 Tf 40 100 Td (${text}) Tj ET`
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ]
  let file = "%PDF-1.4\n"
  const places = objects.map((object, i) => {
    const place = file.length
    file += `${i + 1} 0 obj${object}endobj\n`
    return String(place).padStart(10, "0")
  })
  const table = places.map((place) => `${place} 00000 n \n`).join("")
  return Buffer.from(
    `${file}xref\n0 6\n0000000000 65535 f \n${table}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${file.length}\n%%EOF`
  )
}

async function fillAccount(key: Key) {
  await connect(key)
  await Promise.all([fetchPages(), fetchDatabases()])
  const home = (await createPage(null, "Struk"))!.id
  const table = (await createDatabase(home, { title: "Belanja" }))!.id
  await loadTables([table])
  updateDatabase(table, column("bukti", "Receipt", "file"))
  const row = (await createRow(table, {}, "Kopi"))!.id
  await saveEverything()
  return { home, table, row }
}

test("gambar, PDF, dan tulisan terbaca; yang lain dijelaskan", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const { home } = await fillAccount(key)
  const add = async (name: string, content: Buffer | string) =>
    uploadFile(
      home,
      new File(
        [typeof content === "string" ? content : new Uint8Array(content)],
        name
      )
    )
  const [small, large, bill, scan, list, zip, fake] = await Promise.all([
    add("titik.png", PNG),
    add("foto.png", noise(1600, 1000)),
    add("tagihan.pdf", pdf("Total 125000")),
    add("pindai.pdf", pdf("")),
    add("daftar.csv", "nama,harga\nkopi,18000"),
    add("arsip.zip", Buffer.from([80, 75, 3, 4, 0, 0])),
    add("palsu.png", "bukan gambar"),
  ])
  // Yang ditempel dari internet hanya tersimpan alamatnya. Alamat uji ini
  // sampai ke pengunduhnya, lalu ditolak karena bukan milik umum.
  const web = "https://localhost/a%20b.png?x=1&y=2"
  const linked = "https://localhost/tautan.png"
  const trashed = "https://localhost/sampah.png"
  await saveContent(
    home,
    [
      { type: "image", props: { url: small, name: "titik.png" } },
      { type: "image", props: { url: web } },
      {
        type: "paragraph",
        content: [{ type: "text", text: linked, styles: {} }],
      },
    ] as never,
    ""
  )
  const gone = (await createPage(null, "Dibuang"))!.id
  await saveContent(
    gone,
    [{ type: "image", props: { url: trashed } }] as never,
    ""
  )
  await trashPage(gone)
  const { client, ask, refused } = await agent(key)

  // Alamatnya didapat dari halamannya.
  const file = addressIn(await ask("read_page", { page: home }))
  expect(file).toBe(small)
  const shown = await imageOf(client, file)
  expect(shown.mimeType).toBe("image/png")
  expect(Buffer.from(shown.data, "base64").equals(PNG)).toBe(true)

  const smaller = await imageOf(client, large)
  expect(smaller.mimeType).toBe("image/jpeg")
  expect(smaller.text).toContain("shown smaller")
  expect(smaller.data.length).toBeLessThanOrEqual(1_000_000)
  expect(smaller.data.length).toBeGreaterThan(100_000)

  expect(await ask("read_file", { file: bill })).toContain("Total 125000")
  expect(await refused("read_file", { file: scan })).toContain("a scan")
  expect(await ask("read_file", { file: list })).toContain("kopi,18000")
  expect(await refused("read_file", { file: zip })).toContain("can’t be read")
  expect(await refused("read_file", { file: fake })).toContain("can’t be shown")
  expect(
    await refused("read_file", { file: "https://contoh.id/a.png" })
  ).toContain("not a file in WekanzSpace")
  expect(await refused("read_file", { file: web })).toContain("Only public")
  for (const file of [linked, trashed, "http://localhost/a%20b.png"]) {
    expect(await refused("read_file", { file })).toContain("not a file in")
  }
  expect(
    await refused("read_file", { file: "wekanz-file:tidakada/a.png" })
  ).toContain("doesn’t exist")

  // Akun lain.
  await page.context().clearCookies()
  await page.evaluate(() => localStorage.clear())
  const stranger = await agent(await makeKey(await register(page), "write"))
  expect(await stranger.refused("read_file", { file: bill })).toContain(
    "doesn’t exist"
  )
  expect(await stranger.refused("read_file", { file: web })).toContain(
    "not a file in"
  )
})

test("menambah file ke halaman dan ke kolom baris, lalu mengurungkannya", async ({
  page,
}) => {
  const email = await register(page)
  const key = await makeKey(email, "write")
  const { home, table, row } = await fillAccount(key)
  const { ask, refused } = await agent(key)
  await page.reload()
  await openPage(page, "Struk")
  const folder = await mkdtemp(join(tmpdir(), "wekanz-"))
  const path = join(folder, "kopi susu.png")
  await writeFile(path, PNG)

  // Tampil di halaman yang sedang terbuka.
  const added = await ask("add_file", { page: home, path })
  await expect
    .poll(() =>
      editor(page)
        .locator("img")
        .evaluate((el: HTMLImageElement) => el.naturalWidth)
    )
    .toBe(2)
  const csv = await ask("add_file", {
    page: home,
    name: "daftar.csv",
    text: "a,b\n1,2",
  })
  await expect(editor(page).getByText("daftar.csv")).toBeVisible()
  expect(await ask("read_file", { file: addressIn(csv) })).toContain("1,2")
  await ask("undo", { change: undoId(csv) })
  await expect(editor(page).getByText("daftar.csv")).toBeHidden()
  await expect(editor(page).locator("img")).toBeVisible()
  // Barisnya bisa dipindahkan seperti tulisan lain.
  const line = added.split("\n")[1]
  await ask("edit_page", {
    page: home,
    old_text: line,
    new_text: `Struk hari ini\n${line}`,
  })
  await expect(editor(page).getByText("Struk hari ini")).toBeVisible()

  // Kolom file: yang ditambahkan setelahnya tidak ikut hilang.
  const cell = { page: row, column: "Receipt" }
  const first = await ask("add_file", { ...cell, path, name: "Struk (1)" })
  const second = await ask("add_file", { ...cell, name: "b.txt", text: "dua" })
  await ask("undo", { change: undoId(first) })
  const read = await ask("read_page", { page: row })
  expect(read).toContain("[Receipt]: b.txt (wekanz-file:")
  expect(await ask("read_file", { file: addressIn(read) })).toContain("dua")
  await ask("undo", { change: undoId(second) })
  expect(await ask("read_page", { page: row })).not.toContain("wekanz-file:")

  // Sampul dan ikon dari gambar.
  for (const use of ["cover", "icon"]) {
    const answer = await ask("add_file", { page: home, path, use })
    expect(answer).toContain(`as its ${use}`)
    expect(await ask("read_page", { page: home })).toContain(
      `${use} wekanz-file:`
    )
    await ask("undo", { change: undoId(answer) })
    expect(await ask("read_page", { page: home })).not.toContain(`${use} wek`)
  }

  const secret = join(folder, ".env")
  await writeFile(secret, "KUNCI=1")
  for (const [input, reason] of [
    [{ page: home }, "Give one source"],
    [{ page: home, text: "x", path }, "Give one source"],
    [{ page: home, text: "x" }, "Give a name"],
    [{ page: home, text: "", name: "a.txt" }, "is empty"],
    [{ page: home, text: "x", name: "a.txt", use: "icon" }, "needs a PNG"],
    [{ page: row, path, column: "Receipt", use: "icon" }, "not both"],
    [{ page: home, path: secret }, "Only documents"],
    [{ page: home, url: "https://localhost/a.png" }, "Only public"],
    [{ page: home, url: "http://contoh.id/a.png" }, "Only public"],
    [{ page: home, path, column: "Receipt" }, "is not a row"],
    [{ page: row, path, column: "Name" }, "not a file column"],
    [{ page: table, path }, "is a table"],
  ] as const) {
    expect(await refused("add_file", input)).toContain(reason)
  }
  await rm(folder, { recursive: true })

  const text = { name: "a.txt", text: "x" }
  const reader = await agent(await makeKey(email, "read"))
  expect(await reader.refused("add_file", { page: home, ...text })).toContain(
    "can only read"
  )
  updateDatabase(table, lockTable("rows"))
  await saveEverything()
  await updatePage(home, { locked: true })
  for (const target of [{ page: home }, cell]) {
    expect(await refused("add_file", { ...target, ...text })).toContain(
      "is locked"
    )
  }
})

test("versi lama halaman dibaca dan dipulihkan", async ({ page }) => {
  const email = await register(page)
  const key = await makeKey(email, "write")
  const { home, table } = await fillAccount(key)
  const { ask, refused } = await agent(key)
  await page.reload()
  await openPage(page, "Struk")
  expect(await ask("page_history", { page: home })).toContain(
    "no earlier versions"
  )

  await ask("edit_page", {
    page: home,
    append: `Tulisan pertama\n<database table="${table}"/>`,
  })
  const written = await ask("read_page", { page: home })
  await ask("edit_page", {
    page: home,
    old_text: written.match(/Tulisan pertama\n<database.*/)![0],
    new_text: "Tulisan kedua",
  })
  await expect(editor(page).getByText("Tulisan kedua")).toBeVisible()
  await ask("trash", { pages: [table] })

  const list = await ask("page_history", { page: home })
  const version = list.match(/^- (\S+): /m)![1]
  expect(await ask("page_history", { page: home, version })).toContain(
    "Tulisan pertama"
  )
  expect(await ask("read_page", { page: home })).toContain("Tulisan kedua")

  const restored = await ask("restore_version", { page: home, version })
  expect(restored).toContain(`Belanja (${table})`)
  await expect(editor(page).getByText("Tulisan pertama")).toBeVisible()
  await expect(editor(page).getByText("Tulisan kedua")).toBeHidden()
  await ask("undo", { change: undoId(restored) })
  await expect(editor(page).getByText("Tulisan kedua")).toBeVisible()

  expect(
    await refused("restore_version", { page: home, version: "lain" })
  ).toContain("has no version")
  await ask("restore", { pages: [table] })
  expect(await refused("page_history", { page: table })).toContain("is a table")
  await updatePage(home, { locked: true })
  expect(await refused("restore_version", { page: home, version })).toContain(
    "is locked"
  )
  const reader = await agent(await makeKey(email, "read"))
  await updatePage(home, { locked: false })
  expect(
    await reader.refused("restore_version", { page: home, version })
  ).toContain("can only read")
  expect(await ask("read_page", { page: home })).toContain("Tulisan kedua")
})

test("perintah siap pakai memuat isian penggunanya", async ({ page }) => {
  const { client } = await agent(await makeKey(await register(page), "read"))
  const { prompts } = await client.listPrompts()
  expect(prompts.map(({ name }) => name)).toEqual([
    "morning_brief",
    "weekly_review",
    "record",
    "build_tracker",
    "tidy_page",
  ])
  const { messages } = await client.getPrompt({
    name: "record",
    arguments: { what: "makan siang 45.000" },
  })
  expect(messages[0].content).toMatchObject({
    text: expect.stringContaining("makan siang 45.000"),
  })
  await expect(client.getPrompt({ name: "record" })).rejects.toThrow()
  // Alat yang disebut di semua perintah memang ada.
  const { tools } = await client.listTools()
  const names = new Set(tools.map(({ name }) => name))
  for (const { name, arguments: args = [] } of prompts) {
    const { messages } = await client.getPrompt({
      name,
      arguments: Object.fromEntries(args.map((arg) => [arg.name, "x"])),
    })
    const { text } = messages[0].content as { text: string }
    for (const [word] of text.matchAll(/\b[a-z]+_[a-z]+\b/g)) {
      expect(names, word).toContain(word)
    }
  }
})
