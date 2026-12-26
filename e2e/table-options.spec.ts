import { expect, type Page } from "@playwright/test"
import {
  addRow,
  cell,
  createPage,
  expectSaved,
  insertTable,
  openOption,
  signIn,
  test,
  titleBox,
  pickOption,
} from "./helpers"

const toggle = (page: Page, name: string) =>
  page.getByRole("switch", { name, exact: true })
const line = (page: Page, row: string, side: "Bottom" | "Right") =>
  cell(page, "Status", row).evaluate(
    (el, side) =>
      getComputedStyle(el.closest("td")!)[`border${side}Color` as const],
    side
  )
const CLEAR = "rgba(0, 0, 0, 0)"

test("Options menyembunyikan garis, tombol, dan judul di satu tampilan", async ({
  page,
}) => {
  await signIn(page)
  const url = await createPage(page, "Rumah")
  await insertTable(page, "Belanja")
  await addRow(page, "Beras")
  // Di tengah tulisan, judul tabelnya juga bisa disembunyikan.
  await page.goto(url)
  const block = page.locator(".database-block")
  const open = page.getByRole("link", { name: "Open Beras" })
  const opacity = () => open.evaluate((el) => getComputedStyle(el).opacity)

  await openOption(page, "Display")
  expect(await line(page, "Beras", "Bottom")).not.toBe(CLEAR)
  for (const name of [
    "Lines between rows",
    "Lines between columns",
    "“New row” below the rows",
    "Button to add a column",
    "Table title",
    "Search",
    "“New” button",
    "Keep the open button visible",
  ]) {
    await toggle(page, name).click()
  }
  const clean = async () => {
    await expect(block.getByRole("button", { name: /^New/ })).toHaveCount(0)
    await expect(block.getByRole("button", { name: "Add column" })).toHaveCount(
      0
    )
    await expect(
      block.getByRole("button", { name: "Search this table" })
    ).toHaveCount(0)
    await expect(block.getByLabel("Table name")).toHaveCount(0)
    expect(await line(page, "Beras", "Bottom")).toBe(CLEAR)
    expect(await line(page, "Beras", "Right")).toBe(CLEAR)
    // Tombol bukanya terlihat walau barisnya tidak disorot.
    await titleBox(page).hover()
    await expect.poll(opacity).toBe("1")
  }
  // Kembali ke daftarnya, dan fokusnya ke pengaturan yang tadi dibuka.
  await page.getByRole("button", { name: "Back to all options" }).click()
  await expect(
    page.getByRole("button", { name: "Display", exact: true })
  ).toBeFocused()
  await page.keyboard.press("Escape")
  await clean()
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Name", "Beras")).toBeVisible()
  await clean()

  // Semuanya bisa dikembalikan, juga saat judulnya tidak terlihat.
  await cell(page, "Name", "Beras").hover()
  await openOption(page, "Display")
  for (const name of ["Table title", "“New row” below the rows", "Search"]) {
    await toggle(page, name).click()
  }
  await page.keyboard.press("Escape")
  await expect(block.getByLabel("Table name")).toBeVisible()
  await addRow(page, "Telur")
})

test("Options mengatur nama kolom, kolom beku, dan membuka filter dari toolbar", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Rumah")
  await insertTable(page, "Belanja")
  await addRow(page, "Beras")
  const header = page.getByRole("button", { name: /column$/ }).nth(1)
  await header.click({ button: "right" })
  await page
    .getByLabel("Column name")
    .fill("Status pembelian barang untuk bulan ini dan bulan depan")
  await page.keyboard.press("Enter")
  const height = async () => (await header.boundingBox())!.height
  const short = await height()

  await openOption(page, "Display")
  const names = page.getByRole("combobox", { name: "Name height" })
  await pickOption(names, "Two lines")
  await expect.poll(height).toBeGreaterThan(short)
  const two = await height()
  await pickOption(names, "Whole name")
  await expect.poll(height).toBeGreaterThan(two)
  await pickOption(page.getByRole("combobox", { name: "Freeze up to" }), "Name")
  await expect(page.locator("tbody tr[data-row] td[data-name]")).toHaveCSS(
    "position",
    "sticky"
  )

  await page.getByRole("button", { name: "Back to all options" }).click()
  await page
    .getByRole("dialog", { name: "Options" })
    .getByRole("button", { name: "Filter" })
    .click()
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByLabel("Value").fill("telur")
  await expect(cell(page, "Name", "Beras")).toHaveCount(0)
  await page.keyboard.press("Escape")

  // Filter yang dipakai punya jalan pintas, yang membuka panel yang sama.
  await page.getByRole("button", { name: "Filter (1)" }).click()
  await page.getByRole("button", { name: /^Remove/ }).click()
  await expect(cell(page, "Name", "Beras")).toBeVisible()
  await expect(page.getByRole("dialog", { name: "Filter" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Filter (1)" })).toHaveCount(0)
})

const choose = async (page: Page, panel: string, name: string | RegExp) => {
  await openOption(page, panel)
  await page.getByRole("dialog").getByRole("button", { name }).click()
}

test("Options mengganti jenis tampilan tanpa menghapus pengaturannya", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Rumah")
  await insertTable(page, "Belanja")
  await addRow(page, "Beras")

  await choose(page, "View type", "Board")
  await expect(page.getByRole("region", { name: "Not started" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Beras" })).toBeVisible()
  await page.getByRole("dialog").getByRole("button", { name: "List" }).click()
  await expect(page.getByRole("region", { name: "Not started" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: /Beras/ })).toBeVisible()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Calendar" })
    .click()
  await expect(page.getByRole("heading", { name: /\d{4}$/ })).toBeVisible()
  // Panelnya tetap terbuka, supaya beberapa jenis bisa dibandingkan.
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Table", exact: true })
    .click()
  await page.keyboard.press("Escape")
  await expect(cell(page, "Name", "Beras")).toBeVisible()
  await expectSaved(page)
})

test("tabel yang dikunci menjaga susunannya, lalu juga isinya", async ({
  page,
}) => {
  await signIn(page)
  const url = await createPage(page, "Rumah")
  const tableUrl = await insertTable(page, "Belanja")
  await addRow(page, "Beras")
  await page.goto(url)
  const block = page.locator(".database-block")
  const column = block.getByRole("button", { name: "Status column" })

  // Susunannya saja: barisnya tetap bisa diisi.
  await choose(page, "Lock table", /^Columns and views/)
  await page.keyboard.press("Escape")
  await column.click({ button: "right" })
  await expect(page.getByLabel("Column name")).toHaveCount(0)
  await expect(block.getByRole("button", { name: "Add column" })).toHaveCount(0)
  await expect(block.getByLabel("Table name")).not.toBeEditable()
  await addRow(page, "Telur")
  await cell(page, "Status", "Telur").dblclick()
  await page.getByPlaceholder("Search options…").fill("Lama")
  await expect(page.getByRole("option", { name: /^Create/ })).toHaveCount(0)
  await page.getByPlaceholder("Search options…").fill("Done")
  await page.getByRole("option", { name: "Done" }).click()
  await expect(cell(page, "Status", "Telur")).toHaveText("Done")

  // Semuanya: isinya hanya bisa dibaca, dari tabel maupun halaman barisnya.
  await block.getByRole("button", { name: "Options" }).click()
  await page.getByRole("button", { name: /^Everything/ }).click()
  await page.keyboard.press("Escape")
  await expect(block.getByRole("button", { name: /^New/ })).toHaveCount(0)
  await cell(page, "Name", "Telur").click({ force: true })
  await expect(page.locator("tbody input[type=text]")).toHaveCount(0)
  await page.keyboard.press("Delete")
  await expect(
    page.getByText("This table is locked, so its rows can’t be changed.")
  ).toBeVisible()
  await expect(cell(page, "Name", "Telur")).toBeVisible()
  await expect(
    block.getByRole("button", { name: /^(Move|Actions for) Telur$/ })
  ).toHaveCount(0)
  await expectSaved(page)
  await page.reload()
  await cell(page, "Name", "Telur").hover()
  await block.getByRole("link", { name: "Open Telur" }).click()
  await expect(page.getByText("Table locked")).toBeVisible()
  await expect(titleBox(page).last()).not.toBeEditable()

  // Kuncinya berlaku di semua tempat, dan bisa dibuka lagi dari mana saja.
  await page.goto(tableUrl)
  await expect(titleBox(page)).not.toBeEditable()
  await page.getByRole("button", { name: "Options" }).click()
  await page.getByRole("button", { name: /^Not locked/ }).click()
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
  await expect(titleBox(page)).toBeEditable()
  await addRow(page, "Gula")
})

test("baris urutan dan filter bisa disembunyikan, filternya tetap berlaku", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Rumah")
  await insertTable(page, "Belanja")
  await addRow(page, "Beras")
  await addRow(page, "Telur")
  await openOption(page, "Filter")
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByLabel("Value").fill("telur")
  await page.keyboard.press("Escape")

  const chips = page.getByRole("group", { name: "Active sorts and filters" })
  const hide = chips.getByRole("button", { name: "Hide sorts and filters" })
  await expect(chips).toContainText("telur")
  await chips.hover()
  await hide.click()
  await expect(chips).toHaveCount(0)
  await expect(cell(page, "Name", "Telur")).toBeVisible()
  await expect(cell(page, "Name", "Beras")).toHaveCount(0)
  // Ikonnya tetap menunjukkan ada filter yang berlaku.
  await expect(page.getByRole("button", { name: "Filter (1)" })).toBeVisible()

  await page.getByRole("button", { name: "Undo", exact: true }).click()
  await expect(chips).toBeVisible()
  await hide.click()
  await expect(chips).toHaveCount(0)
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Name", "Telur")).toBeVisible()
  await expect(chips).toHaveCount(0)

  await openOption(page, "Display")
  await toggle(page, "Active sorts and filters").click()
  await expect(chips).toBeVisible()
})
