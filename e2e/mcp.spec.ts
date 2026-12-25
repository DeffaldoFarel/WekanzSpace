import { Client } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"
import { expect } from "@playwright/test"
import { connect } from "../src/lib/baseforge"
import { DASHBOARD } from "../src/lib/blocks"
import { shiftDay, today } from "../src/lib/calendar"
import {
  createDatabase,
  createRow,
  fetchDatabases,
  loadTables,
  updateDatabase,
} from "../src/lib/databases"
import { saveContent, saveEverything, type Blocks } from "../src/lib/documents"
import { applyMarkdown } from "../src/lib/markdown-merge"
import { createPage, fetchPages, updatePage } from "../src/lib/pages"
import { addColumn, type Column, type View } from "../src/lib/table"
import { cell, editor, makeKey, openPage, register, test } from "./helpers"

// Server MCP dijalankan seperti oleh Claude Code, lalu jawabannya dibandingkan
// dengan yang tampil di browser.

const clients: Client[] = []
test.afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()))
})

type Key = Awaited<ReturnType<typeof makeKey>>

async function agent({ baseUrl, projectId, key }: Key) {
  const client = new Client(
    { name: "uji", version: "1" },
    { versionNegotiation: { mode: "auto" } }
  )
  clients.push(client)
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["dist-mcp/stdio.js"],
      env: {
        ...(process.env as Record<string, string>),
        WEKANZSPACE_URL: baseUrl,
        WEKANZSPACE_PROJECT: projectId,
        WEKANZSPACE_KEY: key,
      },
    })
  )
  const call = async (name: string, input: object = {}) => {
    const result = await client.callTool({
      name,
      arguments: input as Record<string, unknown>,
    })
    const [first] = result.content as { text: string }[]
    return { text: first.text, failed: result.isError === true }
  }
  return {
    client,
    call,
    ask: async (name: string, input: object = {}) => {
      const { text, failed } = await call(name, input)
      if (failed) throw new Error(`${name}: ${text}`)
      return text
    },
    refused: async (name: string, input: object = {}) => {
      const { text, failed } = await call(name, input)
      expect(failed, text).toBe(true)
      return text
    },
  }
}

const column = (id: string, name: string, type: Column["type"], more = {}) =>
  addColumn({ id, name, type, ...more })

/** Tabel tagihan dengan tiga baris, dan halaman yang menghitungnya. */
async function fillAccount(key: Key) {
  await connect(key)
  await Promise.all([fetchPages(), fetchDatabases()])
  const home = (await createPage(null, "Keuangan"))!.id
  const bills = (await createDatabase(home, { title: "Tagihan" }))!.id
  const shops = (await createDatabase(home, { title: "Toko" }))!.id
  await loadTables([bills, shops])
  for (const change of [
    column("amount", "Amount", "number", {
      format: { style: "currency", currency: "IDR" },
    }),
    column("status", "Payment", "select", {
      options: [
        { id: "u", name: "Unpaid", color: "red" },
        { id: "p", name: "Paid", color: "green" },
      ],
    }),
    column("due", "Due", "date", {
      reminder: { days: 0, unless: { column: "status", value: "p" } },
    }),
    column("tax", "With tax", "formula", { formula: "{amount} * 1.11" }),
    column("shop", "Shop", "relation", { relation: { table: shops } }),
  ]) {
    updateDatabase(bills, change)
  }
  updateDatabase(shops, column("city", "City", "text"))
  const view = (id: string, name: string, more: Partial<View>): View => ({
    id,
    name,
    type: "table",
    filters: [],
    sorts: [],
    ...more,
  })
  updateDatabase(bills, (config) => ({
    ...config,
    views: [
      view("open", "Belum dibayar", {
        filters: [{ id: "f", column: "status", operator: "is", value: "u" }],
        sorts: [{ column: "amount", direction: "desc" }],
        calculations: { amount: "sum" },
        hidden: ["due"],
      }),
      view("chart", "Per payment", {
        type: "chart",
        column: "status",
        chart: {
          kind: "bar",
          interval: "month",
          measure: "amount",
          calculation: "sum",
        },
      }),
    ],
  }))
  const pln = (await createRow(shops, { city: "Bandung" }, "PLN"))!.id
  const row = (title: string, values: Parameters<typeof createRow>[1]) =>
    createRow(bills, values, title)
  const power = (await row("Listrik", {
    amount: 350_000,
    status: "u",
    due: today(),
    shop: [pln],
  }))!
  await row("Internet", {
    amount: 425_500,
    status: "u",
    due: shiftDay(today(), 3),
  })
  await row("Sewa, kos", { amount: 1_200_000, status: "p", due: today() })
  const template = (await row("Contoh", { amount: 9_999_999, status: "u" }))!
  await updatePage(template.id, { template: true })

  const source = `sumif({${bills}/amount}, {${bills}/status} = "Unpaid")`
  const written = [
    "Rahasia dapur: **kunci** di bawah pot.",
    `Total <formula value="${source.replaceAll('"', "&quot;")}"/>`,
    `<database table="${bills}" view="open"/>`,
  ].join("\n")
  const overview = {
    type: DASHBOARD,
    props: {
      cards: JSON.stringify([
        { id: "c", table: bills, view: "chart", wide: false },
      ]),
    },
  }
  await saveContent(
    home,
    [...applyMarkdown([], written), overview] as Blocks,
    ""
  )
  await saveEverything()
  return { home, bills, shops, power: power.id, pln }
}

test("jawabannya sama dengan yang tampil di layar", async ({ page }) => {
  const email = await register(page)
  const { home, bills, power, pln } = await fillAccount(
    await makeKey(email, "write")
  )
  const { client, ask, refused } = await agent(await makeKey(email, "read"))

  const { tools } = await client.listTools()
  expect(tools.map(({ name }) => name)).toEqual([
    "search",
    "list_pages",
    "read_page",
    "read_table",
    "query_rows",
    "calculate",
    "list_reminders",
  ])
  // Claude Code memotong yang lebih panjang dari ini.
  for (const { name, description } of tools) {
    expect(description!.length, name).toBeLessThanOrEqual(2048)
  }
  expect(client.getInstructions()!.length).toBeLessThanOrEqual(2048)

  await page.reload()
  await openPage(page, "Keuangan")
  const total = await editor(page).locator(".inline-formula").textContent()
  expect(total).toContain("775,500")
  const sum = (await page
    .getByRole("button", { name: /^Amount calculation/ })
    .getAttribute("aria-label"))!.replace("Amount calculation: Sum ", "")
  const taxed = await cell(page, "With tax", "Listrik").textContent()

  // Halaman beserta hasil rumusnya, dari judul maupun tautannya.
  const read = await ask("read_page", { page: "keuangan" })
  expect(read).toContain(`result="${total}"`)
  expect(read).toContain("[Tagihan.Amount]")
  expect(read).toContain(`table ${bills}, view open`)
  expect(read).toContain(`table ${bills}, view chart`)
  expect(await ask("read_page", { page: page.url() })).toBe(read)

  const setup = await ask("read_table", { table: "Tagihan" })
  expect(setup).toContain("[Payment]: one of Unpaid | Paid")
  expect(setup).toContain("[With tax]: number formula = [Amount] * 1.11")
  expect(setup).toContain("reminds on the day, until [Payment] is Paid")
  expect(setup).toContain(
    "“Belum dibayar” (open): table; where [Payment] is Unpaid; sorted by [Amount] desc"
  )
  expect(setup).toContain("- Contoh (")

  // Tampilan: filter, urutan, kolom tersembunyi, dan jumlah di bawahnya.
  const open = await ask("query_rows", { table: bills, view: "belum dibayar" })
  expect(open).toContain(
    "2 rows\nid,Name,Status,Date,Amount,Payment,With tax,Shop\n"
  )
  expect(open.indexOf("Internet")).toBeLessThan(open.indexOf("Listrik"))
  expect(open).toContain(`${power},Listrik,,,350000,Unpaid,388500,PLN`)
  expect(open).toContain(`- Amount, Sum: ${sum}`)
  expect(taxed?.replace(/\D/g, "")).toContain("388500")

  const chart = await ask("query_rows", { table: bills, view: "Per payment" })
  expect(chart).toContain(`- Unpaid: ${sum}`)

  // Syarat, urutan, dan pembagian.
  const cheap = await ask("query_rows", {
    table: bills,
    where: "[Amount] < 1000000",
    sort: [{ column: "amount" }],
    columns: ["Name", "[Amount]"],
    limit: 1,
  })
  expect(cheap).toBe(
    `Rows 1–1 of 2\nid,Name,Amount\n${power},Listrik,350000\n… Continue with offset 1.`
  )
  expect(await ask("query_rows", { table: bills, search: "bandung" })).toBe(
    "No matching rows."
  )
  expect(await ask("query_rows", { table: bills, search: "sewa" })).toContain(
    '"Sewa, kos"'
  )
  expect(
    await ask("calculate", {
      formula: 'sumif([Tagihan.Amount], [Tagihan.Payment] = "Unpaid")',
    })
  ).toBe(`${total}\nExact value: 775500`)

  // Baris adalah halaman dengan kolomnya.
  const row = await ask("read_page", { page: "Listrik" })
  expect(row).toContain("- [Payment]: Unpaid")
  expect(row).toContain(`- [Shop]: PLN (${pln})`)

  expect(await ask("search", { query: "bawah pot" })).toContain(
    `page: Keuangan (${home}) — `
  )
  expect(await ask("search", { query: "listrik" })).toContain(
    `row: Listrik (${power}) in Keuangan / Tagihan`
  )
  expect(await ask("list_pages")).toContain(
    `- page: Keuangan (${home})\n  - table: Tagihan (${bills}), 3 rows`
  )

  const reminders = await ask("list_reminders")
  const [due, later] = reminders.split("Reminding within 7 days:")
  expect(due).toContain(`Listrik (${power}) — Tagihan`)
  expect(due).not.toContain("Sewa")
  expect(later).toContain("Internet")
  expect(later).not.toContain("Listrik")
  await expect(page.getByRole("button", { name: /^Reminders/ })).toHaveText(
    "Reminders1"
  )

  // Kesalahan menyebutkan cara memperbaikinya.
  expect(await refused("query_rows", { table: "Tagihn" })).toContain(
    "no table “Tagihn”"
  )
  expect(
    await refused("query_rows", { table: bills, columns: ["Harga"] })
  ).toContain("[Amount]")
  expect(
    await refused("query_rows", { table: bills, where: "[Amount] * 2" })
  ).toContain("needs to be true or false")
  expect(
    await refused("calculate", { formula: "sum([Tagihan.Harga])" })
  ).toMatch(/Formula error/)
  expect(await refused("read_table", { table: home })).toContain("not a table")
})

test("akun lain tidak terbaca, dan yang di sampah tidak ikut", async ({
  page,
}) => {
  const owner = await register(page)
  const ownerKey = await makeKey(owner, "write")
  const { home, bills, power } = await fillAccount(ownerKey)
  await page.context().clearCookies()
  await page.evaluate(() => localStorage.clear())
  const stranger = await register(page)
  const { ask, refused } = await agent(await makeKey(stranger, "write"))
  for (const id of [home, bills, power]) {
    expect(await refused("read_page", { page: id })).toContain(
      "There’s no page"
    )
  }
  expect(await refused("read_table", { table: bills })).toContain("no table")
  expect(await refused("query_rows", { table: bills })).toContain("no table")
  expect(
    await refused("calculate", { formula: "sum([Tagihan.Amount])" })
  ).toContain("Formula error")
  expect(await ask("search", { query: "Rahasia" })).toContain("Nothing found")
  expect(await ask("search", { query: "Listrik" })).toContain("Nothing found")
  for (const show of ["all", "recent", "favorites"]) {
    expect(await ask("list_pages", { show })).not.toMatch(/Keuangan|Tagihan/)
  }
  expect(await ask("list_reminders")).not.toContain("Listrik")

  // Pemiliknya memindahkan semuanya ke sampah.
  const own = await agent(ownerKey)
  expect(await own.ask("search", { query: "Rahasia" })).toContain("Keuangan")
  await updatePage(home, { trashedAt: new Date().toISOString() })
  await saveEverything()
  expect(await own.ask("search", { query: "Rahasia" })).toContain(
    "Nothing found"
  )
  expect(await own.ask("list_pages")).not.toContain("Tagihan")
  expect(await own.refused("query_rows", { table: bills })).toContain(
    "in the Trash"
  )
  expect(await own.ask("list_reminders")).not.toContain("Listrik")
})

test("kunci yang salah atau kosong menjelaskan yang harus dilakukan", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "read")
  const wrong = await agent({ ...key, key: `${key.key.slice(0, -4)}0000` })
  expect(await wrong.refused("list_pages")).toContain("npm run mcp:key")
})
