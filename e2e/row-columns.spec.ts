import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createTable,
  drag,
  expectSaved,
  openOption,
  panel,
  signIn,
  test,
  pickOption,
} from "./helpers"

const headers = (page: Page) =>
  page.locator(
    "thead button[aria-label$=' column']:not([aria-label='Add column'])"
  )
const names = (page: Page) =>
  panel(page).getByRole("button", { name: /^Edit column / })
const name = (page: Page, column: string) =>
  panel(page).getByRole("button", {
    name: `Edit column ${column}`,
    exact: true,
  })
const choose = async (page: Page, column: string, item: string) => {
  await expect(page.getByLabel("Column name")).toHaveCount(0)
  await name(page, column).click()
  await page.getByRole("button", { name: item, exact: true }).click()
}
const onPage = async (page: Page, column: string, when: string) => {
  await expect(page.getByLabel("Column name")).toHaveCount(0)
  await name(page, column).click()
  await pickOption(page.getByLabel("On page"), when)
}

test("kolom diatur langsung dari panel barisnya", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Kartu")
  await addColumn(page, "Text", "Bank")
  await addRow(page, "Visa")
  await expect(headers(page)).toHaveText(["Name", "Status", "Date", "Bank"])
  await page.getByRole("link", { name: "Open Visa" }).click()
  await expect(names(page)).toHaveText(["Status", "Date", "Bank"])

  // Mengganti nama juga berlaku di tabelnya, dan Escape hanya menutup menunya.
  await name(page, "Bank").click()
  await page.getByLabel("Column name").fill("Issuer")
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Column name")).toHaveCount(0)
  await expect(panel(page)).toBeVisible()
  await expect(headers(page).last()).toHaveText("Issuer")

  // Urutannya milik halaman baris; tabelnya tetap.
  await drag(page, name(page, "Issuer"), name(page, "Status"), 0.2)
  await expect(names(page)).toHaveText(["Issuer", "Status", "Date"])
  await choose(page, "Status", "Move down")
  await expect(names(page)).toHaveText(["Issuer", "Date", "Status"])
  await expect(headers(page)).toHaveText(["Name", "Status", "Date", "Issuer"])

  // Kolom baru langsung bisa diberi nama.
  await panel(page).getByRole("button", { name: "Add a column" }).click()
  await page.getByRole("option", { name: "Number", exact: true }).click()
  await page.getByLabel("Column name").fill("Limit")
  await page.keyboard.press("Enter")
  await expect(names(page)).toHaveText(["Issuer", "Date", "Status", "Limit"])

  await choose(page, "Limit", "Duplicate")
  await expect(name(page, "Limit (copy)")).toBeVisible()
  await choose(page, "Limit (copy)", "Delete column")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete column" })
    .click()
  await expect(name(page, "Limit (copy)")).toHaveCount(0)

  // Yang kosong dilipat sampai terisi, dan tabelnya tetap menampilkannya.
  await onPage(page, "Limit", "Hide when empty")
  await onPage(page, "Date", "Always hide")
  await expect(names(page)).toHaveText(["Issuer", "Status"])
  await panel(page)
    .getByRole("button", { name: "Show 2 hidden columns" })
    .click()
  await expect(names(page)).toHaveText(["Issuer", "Date", "Status", "Limit"])
  await expectSaved(page)
  await page.reload()
  await expect(names(page)).toHaveText(["Issuer", "Status"])
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)
  await expect(headers(page)).toHaveCount(5)
  await cell(page, "Limit", "Visa").dblclick()
  await page.keyboard.type("5")
  await page.keyboard.press("Enter")
  await page.getByRole("link", { name: "Open Visa" }).click()
  await expect(names(page)).toHaveText(["Issuer", "Status", "Limit"])
  await page.keyboard.press("Escape")

  // Tabel terkunci: isinya masih bisa diisi, kolomnya tidak bisa diatur.
  await openOption(page, "Lock table")
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Columns and views/ })
    .click()
  await page.keyboard.press("Escape")
  await page.getByRole("link", { name: "Open Visa" }).click()
  await expect(name(page, "Issuer")).toBeDisabled()
  await expect(
    panel(page).getByRole("button", { name: "Add a column" })
  ).toHaveCount(0)
})
