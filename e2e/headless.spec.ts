import { expect, type Page } from "@playwright/test"
import { connect } from "../src/lib/baseforge"
import { pressButton } from "../src/lib/buttons"
import {
  cachedValues,
  createDatabase,
  createRow,
  fetchDatabases,
  getTables,
  loadTables,
  cachedDatabases,
  setCell,
  updateDatabase,
} from "../src/lib/databases"
import { device } from "../src/lib/device"
import { loadContent, saveContent, saveEverything } from "../src/lib/documents"
import { discardEdits } from "../src/lib/edits"
import { cachedPages, createPage, fetchPages } from "../src/lib/pages"
import { today } from "../src/lib/calendar"
import { addColumn, type Column, type Values } from "../src/lib/table"
import { applyMarkdown } from "../src/lib/markdown-merge"
import { blocksToMarkdown, comparable } from "../src/lib/markdown-page"
import {
  PASSWORD,
  cell,
  editor,
  expectSaved,
  fill,
  openPage,
  register,
  test,
} from "./helpers"
import { API, project, randomIp } from "./server"

// Kode aplikasi dijalankan di Node dengan kunci API pribadi, seperti yang
// dilakukan server MCP, lalu hasilnya dilihat di browser.

const errors: string[] = []
device.showError = (message) => errors.push(message)

async function makeKey(email: string, scope: "read" | "write") {
  const { id } = await project()
  const call = async (path: string, body: object, token?: string) => {
    const response = await fetch(`${API}/api/p/${id}/auth/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": randomIp(),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(await response.text())
    return response.json()
  }
  const { accessToken } = await call("login", { email, password: PASSWORD })
  const { key } = await call(
    "api-keys",
    { name: "uji", scope, password: PASSWORD },
    accessToken
  )
  return { baseUrl: API, projectId: id, key: key as string }
}

/** Masuk sebagai akun baru yang juga sedang terbuka di browser. */
async function start(page: Page) {
  errors.length = 0
  const email = await register(page)
  await connect(await makeKey(email, "write"))
  await Promise.all([fetchPages(), fetchDatabases()])
  return email
}

const column = (id: string, name: string, type: Column["type"], more = {}) =>
  addColumn({ id, name, type, ...more })

test("tabel, isi awal, aturan, relasi, dan tombol berjalan tanpa browser", async ({
  page,
}) => {
  await start(page)
  const bills = (await createDatabase(null, { title: "Tagihan" }))!.id
  const shops = (await createDatabase(null, { title: "Toko" }))!.id
  await loadTables([bills, shops])
  const pay = { kind: "set", column: "paid", value: true } as const
  for (const change of [
    column("amount", "Amount", "number", {
      initial: { kind: "set", value: 50 },
    }),
    column("paid", "Paid", "checkbox"),
    column("day", "Paid on", "date"),
    column("double", "Double", "formula", { formula: "{amount} * 2" }),
    column("shop", "Shop", "relation", { relation: { table: shops } }),
    column("pay", "Pay", "button", {
      steps: [{ kind: "fill", values: [pay] }],
    }),
  ]) {
    updateDatabase(bills, change)
  }
  updateDatabase(bills, (config) => ({
    ...config,
    automations: {
      rules: [
        {
          id: "r",
          when: { id: "f", column: "paid", operator: "is", value: true },
          then: [{ column: "day", kind: "today", value: 0 }],
        },
      ],
    },
  }))
  updateDatabase(
    shops,
    column("bills", "Bills", "relation", {
      relation: { table: bills, column: "shop" },
    })
  )
  const row = (await createRow(bills, {}, "Listrik"))!
  const shop = (await createRow(shops, {}, "PLN"))!
  const tables = () => getTables(cachedDatabases(), cachedPages())
  // Sisi balik relasinya disimpan di baris seberang.
  const reverse = tables()
    .columns(shops)
    .find((c) => c.id === "bills")!
  setCell(shops, shop.id, reverse, [row.id])

  const { steps } = tables()
    .columns(bills)
    .find((c) => c.id === "pay")!
  const pressed = await pressButton(
    { table: bills, page: row },
    { id: "pay", steps: steps! }
  )
  expect(pressed.message).toBe("“Listrik” updated.")
  await saveEverything()
  await loadTables([bills, shops])
  expect(cachedValues(bills, row.id)).toEqual({
    amount: 50,
    paid: true,
    day: today(),
    shop: [shop.id],
  } satisfies Values)
  expect(errors).toEqual([])

  await page.reload()
  await openPage(page, "Tagihan")
  await expect(cell(page, "Double", "Listrik")).toHaveText("100")
  await expect(cell(page, "Shop", "Listrik")).toContainText("PLN")

  // Yang diubah di browser langsung terbaca.
  await fill(page, "Amount", "Listrik", "75")
  await expect
    .poll(async () => {
      await loadTables([bills])
      return cachedValues(bills, row.id)?.amount
    })
    .toBe(75)
})

test("isi halaman bisa ditulis, dan kunci baca tidak meninggalkan simpanan", async ({
  page,
}) => {
  const email = await start(page)
  const note = (await createPage(null, "Dari agen"))!
  const text = (value: string) => [
    {
      type: "paragraph" as const,
      content: [{ type: "text" as const, text: value, styles: {} }],
    },
  ]
  const first = await saveContent(note.id, text("Halo dari Node"), "")
  await saveContent(note.id, text("Tulisan kedua"), first)
  // Versi yang sudah usang ditolak, bukan menimpa.
  await expect(saveContent(note.id, text("Usang"), first)).rejects.toThrow()

  await page.reload()
  await openPage(page, "Dari agen")
  await expect(page.getByText("Tulisan kedua")).toBeVisible()

  await connect(await makeKey(email, "read"))
  await Promise.all([fetchPages(), fetchDatabases()])
  expect((await loadContent(note.id)).value).toHaveLength(1)
  expect(await createPage(null, "Tidak boleh")).toBeNull()
  expect(errors.at(-1)).toContain("read-only")
  discardEdits()
  await expect(saveEverything()).resolves.toBeUndefined()
})

test("halaman yang ditulis sebagai Markdown tidak berubah setelah dibuka di editor", async ({
  page,
}) => {
  await start(page)
  const table = (await createDatabase(null, { title: "Belanja" }))!.id
  const other = (await createPage(null, "Halaman lain"))!.id
  const note = (await createPage(null, "Lengkap"))!.id
  const markdown = [
    '# Judul {color="red"}',
    '## Bisa dilipat {toggle="true"}',
    "\tIsi lipatan",
    'Tulisan **tebal**, *miring*, <u>garis</u>, ~~coret~~, `kode` dan <span color="blue">biru</span>.<br>Baris kedua {align="center"}',
    `Lihat [situs](https://example.com) dan <page id="${other}"/> pada <date value="2026-12-25"/>.`,
    'Hasil $$x^2$$ dan <formula value="1 + 2"/> <control id="c1" name="Batas" kind="slider" value="5" initial="5" max="10"/>',
    "<empty-block/>",
    "- Butir",
    "\t- Dalam",
    "3. Tiga",
    "4. Empat",
    "- [x] Selesai",
    "- [ ] Belum",
    "> Kutipan",
    "<details>",
    "\t<summary>Buka</summary>",
    "\tTersembunyi",
    "</details>",
    '<callout icon="🔥" background="yellow">',
    "\tPenting",
    "\t- Rincian",
    "</callout>",
    "<columns>",
    "\t<column>",
    "\t\tKiri",
    "\t</column>",
    '\t<column width="1.5">',
    "\t\tKanan",
    "\t</column>",
    "</columns>",
    "<tabs>",
    '\t<tab title="Pertama">',
    "\t\tIsi tab",
    "\t</tab>",
    '\t<tab title="Kedua">',
    "\t\tIsi lain",
    "\t</tab>",
    "</tabs>",
    "| Nama | Jumlah |",
    "| --- | --- |",
    '| **Apel** | 3 {background="green" align="right"} |',
    "```typescript",
    "const a = 1",
    "\tif (a) {}",
    "```",
    "```mermaid",
    "graph TD; A-->B",
    "```",
    "$$",
    "E = mc^2",
    "$$",
    "<table-of-contents/>",
    "---",
    `<database table="${table}"/>`,
    '<button label="Tekan"/>',
    '<bookmark url="https://contoh.invalid" title="Contoh"/>',
  ].join("\n")
  const sent = applyMarkdown([], markdown)
  await saveContent(note, sent, "")
  expect(blocksToMarkdown((await loadContent(note)).value!)).toBe(
    blocksToMarkdown(sent)
  )

  await page.reload()
  await openPage(page, "Lengkap")
  await expect(page.getByText("Isi tab")).toBeVisible()
  await expect(page.getByRole("button", { name: "Tekan" })).toBeVisible()
  // Editor baru menyimpan bentuknya sendiri setelah ada yang diketik.
  await editor(page).first().getByText("Kutipan").click()
  await page.keyboard.press("End")
  await page.keyboard.type("!")
  await expectSaved(page)
  const { value, version } = await loadContent(note)
  const saved = value!
  const expected = blocksToMarkdown(sent).replace("> Kutipan", "> Kutipan!")
  expect(blocksToMarkdown(saved)).toBe(expected)
  expect(comparable(applyMarkdown(saved, expected))).toEqual(comparable(saved))
  // Menulis isi yang sama tidak menyentuh satu blok pun.
  expect(applyMarkdown(saved, expected)).toEqual(saved)

  // Ubah satu kata dari luar; sisanya tetap blok yang sama.
  const next = applyMarkdown(saved, expected.replace("Penting", "Diganti"))
  expect(next.map(({ id }) => id)).toEqual(saved.map(({ id }) => id))
  await saveContent(note, next, version)
  await page.reload()
  await expect(page.getByText("Diganti")).toBeVisible()
})
