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
  await header.click()
  await page
    .getByLabel("Column name")
    .fill("Status pembelian barang untuk bulan ini dan bulan depan")
  await page.keyboard.press("Enter")
  const height = async () => (await header.boundingBox())!.height
  const short = await height()

  await openOption(page, "Display")
  const names = page.getByRole("combobox", { name: "Name height" })
  await names.selectOption({ label: "Two lines" })
  await expect.poll(height).toBeGreaterThan(short)
  const two = await height()
  await names.selectOption({ label: "Whole name" })
  await expect.poll(height).toBeGreaterThan(two)
  await page
    .getByRole("combobox", { name: "Freeze up to" })
    .selectOption({ label: "Name" })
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
