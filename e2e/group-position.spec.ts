import { expect, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  cell,
  drag,
  expectSaved,
  makeKey,
  openOption,
  openPage,
  pickOption,
  register,
  test,
} from "./helpers"

test.afterEach(closeAgents)

const ROWS = [
  ["Dompet", "Darurat", "Kas", 10],
  ["Tabungan", "Darurat", "Kas", 20],
  ["Reksa A", "Darurat", "Dana", 5],
  ["Reksa B", "Panjang", "Dana", 7],
  ["Emas", "Investasi", "Dana", 30],
  ["Koin", "Investasi", "Kas", 50],
]

async function setUp(page: Page, view: object) {
  const tools = await agent(await makeKey(await register(page), "write"))
  await tools.ask("create_table", {
    title: "Aset",
    columns: [
      {
        name: "Tujuan",
        type: "select",
        options: [
          { name: "Darurat", color: "blue" },
          { name: "Panjang", color: "gray" },
          { name: "Investasi", color: "green" },
        ],
      },
      { name: "Jenis", type: "select", options: ["Kas", "Dana"] },
      { name: "Nilai", type: "number" },
    ],
    views: [{ type: "table", name: "Aset", totals: { Nilai: "sum" }, ...view }],
  })
  await tools.ask("add_rows", {
    table: "Aset",
    rows: ROWS.map(([Name, Tujuan, Jenis, Nilai]) => ({
      Name,
      Tujuan,
      Jenis,
      Nilai,
    })),
  })
  await page.setViewportSize({ width: 1700, height: 900 })
  await page.reload()
  await openPage(page, "Aset")
  return tools
}
const group = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })
const names = (page: Page, name: string) =>
  group(page, name).locator("td[data-name] button[aria-label^='Name,']")
const place = async (page: Page, row: string) =>
  (await cell(page, "Name", row).boundingBox())!

test("Top menjajarkan tabel tiap kelompok", async ({ page }) => {
  await setUp(page, { columns: ["Nilai"] })
  await openOption(page, "Group and sub-items")
  await pickOption(page.getByRole("combobox", { name: "Group by" }), "Tujuan")
  await pickOption(
    page.getByRole("combobox", { name: "Group position" }),
    "Top"
  )
  await page.keyboard.press("Escape")

  await expect(page.locator("table")).toHaveCount(3)
  const [a, b, c] = await Promise.all(
    ["Dompet", "Reksa B", "Emas"].map((row) => place(page, row))
  )
  expect(a.y).toBe(b.y)
  expect(b.y).toBe(c.y)
  expect(b.x).toBeGreaterThan(a.x + a.width)
  expect(c.x).toBeGreaterThan(b.x + b.width)
  await expect(names(page, "Darurat")).toHaveText([
    "Dompet",
    "Tabungan",
    "Reksa A",
  ])
  await expect(
    group(page, "Darurat").getByLabel("Nilai calculation: Sum 35")
  ).toBeVisible()
  await expect(page.getByText("Nilai: Sum")).toBeVisible()
  await expect(page.locator("dd", { hasText: "122" })).toBeVisible()

  // Baris yang digeser ke tabel sebelahnya ikut kelompoknya, juga bila
  // dijatuhkan di ruang kosong di bawahnya.
  await cell(page, "Name", "Tabungan").hover()
  await drag(
    page,
    page.getByRole("button", { name: "Move Tabungan" }),
    cell(page, "Name", "Reksa B"),
    0.9
  )
  await expect(names(page, "Panjang")).toHaveText(["Reksa B", "Tabungan"])
  await expect(names(page, "Darurat")).toHaveText(["Dompet", "Reksa A"])

  // Baris baru masuk ke kelompok tabelnya.
  await group(page, "Investasi")
    .getByRole("button", { name: "New row" })
    .click()
  await page.keyboard.type("Perak")
  await page.keyboard.press("Enter")
  await expect(names(page, "Investasi")).toHaveText(["Emas", "Koin", "Perak"])

  // Menu judul kolom hanya terbuka di tabelnya sendiri.
  await group(page, "Panjang")
    .getByRole("button", { name: "Nilai column" })
    .click({ button: "right" })
  await expect(page.getByRole("dialog")).toHaveCount(1)
  await page.keyboard.press("Escape")

  // Memilih kolom dan semua sel berhenti di tepi tabelnya.
  const picked = page.locator("td[data-picked]")
  await group(page, "Panjang")
    .getByRole("button", { name: "Nilai column" })
    .click()
  await expect(picked).toHaveCount(2)
  await expect(group(page, "Panjang").locator("td[data-picked]")).toHaveCount(2)
  await cell(page, "Name", "Emas").click()
  await page.keyboard.press("Control+a")
  await expect(picked).toHaveCount(6)

  // Tempelan yang lebih panjang menjadi baris baru, bukan menimpa tabel
  // di sebelahnya.
  await cell(page, "Name", "Reksa A").click()
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData("text/plain", "Satu\t1\nDua\t2\nTiga\t3")
    document.activeElement!.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      })
    )
  })
  await expect(names(page, "Darurat")).toHaveText([
    "Dompet",
    "Satu",
    "Dua",
    "Tiga",
  ])
  await expect(names(page, "Panjang")).toHaveText(["Reksa B", "Tabungan"])

  await page
    .getByRole("checkbox", { name: "Select all rows in Panjang" })
    .click()
  await expect(page.getByText("2 selected")).toBeVisible()
  await page.getByRole("button", { name: "Clear selection" }).click()

  // Dilipat, tabelnya hilang tetapi judulnya tetap ada setelah dimuat ulang.
  const fold = page.getByRole("button", { name: "Darurat, 4 rows" })
  await fold.click()
  await expect(names(page, "Darurat")).toHaveCount(0)
  await expectSaved(page)
  await page.reload()
  await expect(names(page, "Panjang")).toHaveCount(2)
  await expect(fold).toHaveAttribute("aria-expanded", "false")
})

test("Left menaruh nama kelompok di samping barisnya", async ({ page }) => {
  await setUp(page, { by: "Tujuan", position: "left", columns: ["Nilai"] })
  // Judul kolomnya hanya sekali, dan selnya sejajar.
  await expect(page.getByRole("button", { name: "Nilai column" })).toHaveCount(
    1
  )
  const title = (await page
    .getByRole("button", { name: "Panjang, 1 row" })
    .boundingBox())!
  const [a, b] = [await place(page, "Dompet"), await place(page, "Reksa B")]
  expect(title.x + title.width).toBeLessThan(b.x)
  expect(Math.abs(title.y - b.y)).toBeLessThan(4)
  expect(a.x).toBe(b.x)
  expect(a.width).toBe(b.width)
  await expect(page.getByLabel("Nilai in Darurat: Sum 35")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Nilai calculation: Sum 122" })
  ).toBeVisible()

  // Panah melewati batas tabelnya, dan bloknya juga.
  await cell(page, "Name", "Reksa A").click()
  await page.keyboard.press("ArrowDown")
  await expect(cell(page, "Name", "Reksa B")).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(cell(page, "Name", "Reksa A")).toBeFocused()
  await page.keyboard.press("Shift+ArrowDown")
  await expect(page.locator("td[data-picked]")).toHaveCount(2)
  await page.keyboard.press("Escape")

  // Lebar kolom ditarik di judulnya, dan semua tabel mengikuti.
  const head = page.locator("th[data-column]", { hasText: "Name" })
  const box = (await head.boundingBox())!
  await page.mouse.move(box.x + box.width, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 60, box.y + box.height / 2)
  await expect
    .poll(async () => (await place(page, "Koin")).width - a.width)
    .toBe(60)
  await page.mouse.up()
  await expect
    .poll(async () => (await place(page, "Koin")).width - a.width)
    .toBe(60)

  await group(page, "Panjang").hover()
  await page.getByRole("button", { name: "Add row to Panjang" }).click()
  await page.keyboard.type("Obligasi")
  await page.keyboard.press("Enter")
  await expect(names(page, "Panjang")).toHaveText(["Reksa B", "Obligasi"])
  await expectSaved(page)
})

test("kiri dan atas bersama menjadi kisi, juga lewat MCP", async ({ page }) => {
  const { ask, refused } = await setUp(page, {
    by: "Tujuan",
    position: "top",
    then_by: "Jenis",
    then_position: "left",
    columns: ["Nilai"],
  })
  expect(await ask("read_table", { table: "Aset" })).toContain(
    "grouped by [Tujuan] (top), then [Jenis] (left)"
  )
  // Sekolom untuk tujuan yang sama, sederet untuk jenis yang sama.
  // Halaman yang baru dibuka masih bergerak sebentar.
  await expect(page.getByText("Dompet", { exact: true }).first()).toBeVisible()
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().map((a) => a.finished))
  )
  const [kas, dana, koin, emas] = await Promise.all(
    ["Dompet", "Reksa A", "Koin", "Emas"].map((row) => place(page, row))
  )
  expect(kas.x).toBe(dana.x)
  expect(koin.x).toBe(emas.x)
  expect(kas.y).toBe(koin.y)
  expect(dana.y).toBe(emas.y)
  expect(emas.x).toBeGreaterThan(dana.x + dana.width)

  // Kisi yang kosong pun bisa diisi, dengan kedua kelompoknya.
  await page.getByRole("button", { name: "Add row to Kas, Panjang" }).click()
  await page.keyboard.type("Deposito")
  await page.keyboard.press("Enter")
  await expectSaved(page)
  expect(
    await ask("query_rows", {
      table: "Aset",
      where: '[Tujuan] = "Panjang" and [Jenis] = "Kas"',
    })
  ).toContain("Deposito")

  // Panah turun ke tabel di bawahnya, bukan di sebelahnya.
  await cell(page, "Name", "Koin").click()
  await page.keyboard.press("ArrowDown")
  await expect(cell(page, "Name", "Emas")).toBeFocused()

  await ask("set_view", {
    table: "Aset",
    view: "Aset",
    position: "inline",
    then_by: "",
  })
  await expect(page.locator("table")).toHaveCount(1)
  await expect(page.getByLabel("Nilai in Investasi: Sum 80")).toBeVisible()
  expect(
    await refused("set_view", {
      table: "Aset",
      view: "Aset",
      by: "",
      position: "top",
    })
  ).toContain("needs a group")
})
