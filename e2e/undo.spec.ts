import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createPage,
  drag,
  editor,
  expectSaved,
  fill,
  nameTable,
  lockPage,
  openColumnMenu,
  panel,
  signIn,
  test,
  trashRow,
} from "./helpers"

const undo = (page: Page) => page.keyboard.press("Control+z")
const redo = (page: Page) => page.keyboard.press("Control+Shift+z")
const table = (page: Page) => page.getByRole("region", { name: "Table Barang" })
const column = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name} column` })
const toast = (page: Page, text: string) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text })

/** Tulisan, lalu tabel dengan satu baris yang harganya 125. */
async function start(page: Page) {
  await signIn(page)
  await createPage(page, "Belanja", "Kalimat awal")
  await editor(page).locator(".bn-block-outer").last().click()
  await page.waitForTimeout(150)
  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/table view")
  await page.getByRole("option", { name: /^Table view/ }).click()
  await nameTable(page, "Barang")
  await addColumn(page, "Number", "Harga")
  await addRow(page, "Kopi")
  await fill(page, "Harga", "Kopi", "125")
  await expectSaved(page)
}

async function deleteColumn(page: Page, name: string) {
  await openColumnMenu(page, name, "Delete column")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete column" })
    .click()
  await expect(column(page, name)).toHaveCount(0)
}

test("kolom yang dihapus kembali beserta isinya", async ({ page }) => {
  await start(page)
  await deleteColumn(page, "Harga")
  await undo(page)
  await expect(cell(page, "Harga", "Kopi")).toHaveText("125")
  await expect(toast(page, "deleted")).toHaveCount(0)
  await redo(page)
  await expect(column(page, "Harga")).toHaveCount(0)
  await page.keyboard.press("Control+z")
  await expect(cell(page, "Harga", "Kopi")).toHaveText("125")

  // Juga saat kursornya di tulisan, dan tabelnya tetap ada.
  await deleteColumn(page, "Harga")
  await page.getByText("Kalimat awal").click()
  await undo(page)
  await expect(cell(page, "Harga", "Kopi")).toHaveText("125")

  // Dan dari pemberitahuannya, walau sudah ada perubahan lain.
  await deleteColumn(page, "Harga")
  await addRow(page, "Teh")
  await toast(page, "“Harga” deleted")
    .getByRole("button", { name: "Undo" })
    .click()
  await expect(cell(page, "Harga", "Kopi")).toHaveText("125")
  await expect(cell(page, "Name", "Teh")).toBeVisible()
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Harga", "Kopi")).toHaveText("125")
})

test("tulisan dan tabel diurungkan menurut urutannya", async ({ page }) => {
  await start(page)
  await page.getByText("Kalimat awal").click()
  await page.keyboard.press("End")
  await page.keyboard.type(" ditambah")
  await fill(page, "Harga", "Kopi", "300")
  await addRow(page, "Teh")
  await page.waitForTimeout(50)

  const line = editor(page).locator(".bn-block-outer").first()
  // Mengetik nama baris barunya, lalu membuat barisnya.
  await undo(page)
  await expect(cell(page, "Name", "Teh")).toHaveCount(0)
  await undo(page)
  await expect(table(page).locator("tr[data-row]")).toHaveCount(1)
  await expect(cell(page, "Harga", "Kopi")).toHaveText("300")
  await undo(page)
  await expect(cell(page, "Harga", "Kopi")).toHaveText("125")
  await expect(line).toHaveText("Kalimat awal ditambah")
  await undo(page)
  await expect(line).toHaveText("Kalimat awal")
  await undo(page)
  await expect(cell(page, "Harga", "Kopi")).not.toHaveText("125")

  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+y")
  await expect(line).toHaveText("Kalimat awal ditambah")
  await expect(cell(page, "Harga", "Kopi")).toHaveText("300")
  await expect(cell(page, "Name", "Teh")).toBeVisible()
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Name", "Teh")).toBeVisible()
  await expect(cell(page, "Harga", "Kopi")).toHaveText("300")
})

test("tabel baru hilang sekaligus dan bisa diulangi", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Belanja", "Kalimat awal")
  await editor(page).locator(".bn-block-outer").last().click()
  await page.waitForTimeout(150)
  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/table view")
  await page.getByRole("option", { name: /^Table view/ }).click()
  await nameTable(page, "Barang")
  await expect(table(page)).toBeVisible()
  await expectSaved(page)
  await undo(page)
  await expect(
    page.getByRole("region", { name: "Table Untitled" })
  ).toBeVisible()
  await undo(page)
  await expect(
    editor(page).locator("section, [data-slot=command]")
  ).toHaveCount(0)
  await expect(toast(page, "moved to Trash")).toBeVisible()
  await redo(page)
  await redo(page)
  await expect(table(page)).toBeVisible()
  await expect(column(page, "Name")).toBeVisible()
})

test("susunan, tampilan, dan baris juga kembali", async ({ page }) => {
  await start(page)
  await addRow(page, "Teh")

  // Nama kolom yang diketik huruf demi huruf adalah satu langkah.
  await column(page, "Harga").click({ button: "right" })
  await page.getByLabel("Column name").pressSequentially(" jual", { delay: 20 })
  await page.keyboard.press("Enter")
  const names = () =>
    page
      .locator("th button[aria-label$=' column']")
      .evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")))
  const typed = (await names()).find((name) => name?.includes("jual"))
  expect(typed).toBeTruthy()
  await undo(page)
  await expect(column(page, "Harga")).toBeVisible()

  await addView(page, "Board")
  await expect(page.getByText("In progress")).toBeVisible()
  await undo(page)
  await expect(column(page, "Harga")).toBeVisible()

  await trashRow(page, "Teh")
  await expect(cell(page, "Name", "Teh")).toHaveCount(0)
  await undo(page)
  await expect(cell(page, "Name", "Teh")).toBeVisible()
  await redo(page)
  await expect(cell(page, "Name", "Teh")).toHaveCount(0)
})

test("kotak yang sedang diketik tetap mengurungkan ketikannya sendiri", async ({
  page,
}) => {
  await start(page)
  await fill(page, "Harga", "Kopi", "300")
  await cell(page, "Name", "Kopi").dblclick()
  const input = page.locator('input[aria-label="Name, Kopi"]')
  await input.press("End")
  await page.keyboard.type(" susu")
  await undo(page)
  await expect(input).toHaveValue("Kopi")
  await page.keyboard.press("Escape")
  await expect(cell(page, "Harga", "Kopi")).toHaveText("300")
  await undo(page)
  await expect(cell(page, "Harga", "Kopi")).toHaveText("125")
})

test("berlaku juga di panel barisnya dan di tabel selayar penuh", async ({
  page,
}) => {
  await start(page)
  await page.getByRole("link", { name: "Open Kopi" }).click()
  const row = panel(page)
  await editor(row).locator(".bn-block-outer").last().click()
  await page.waitForTimeout(150)
  await page.keyboard.type("Catatan kopi")
  const price = row.getByLabel(/^Harga/).last()
  await price.click()
  await page.keyboard.press("Control+a")
  await page.keyboard.type("900")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Harga", "Kopi").first()).toHaveText("900")
  await page.locator("body").evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
  })
  await undo(page)
  await expect(cell(page, "Harga", "Kopi").first()).toHaveText("125")
  await expect(editor(row)).toContainText("Catatan kopi")
  await undo(page)
  await expect(editor(row)).not.toContainText("Catatan")
  await redo(page)
  await expect(editor(row)).toContainText("Catatan kopi")

  // Tulisan di panel yang ditutup dilewati; perubahan tabelnya tidak.
  await page.keyboard.press("Escape")
  await expect(row).toHaveCount(0)
  await undo(page)
  await expect(cell(page, "Harga", "Kopi")).not.toHaveText("125")

  await table(page).getByRole("link", { name: "Open as full page" }).click()
  await expect(page.getByLabel("Page title")).toHaveValue("Barang")
  // Yang diubah di halaman lain tidak ikut diurungkan dari sini.
  await undo(page)
  await expect(cell(page, "Name", "Kopi")).toBeVisible()
  await deleteColumn(page, "Harga")
  await undo(page)
  await expect(column(page, "Harga")).toBeVisible()
})

test("yang dikunci tidak berubah oleh Ctrl+Z", async ({ page }) => {
  await start(page)
  await fill(page, "Harga", "Kopi", "300")
  await lockPage(page)
  await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible()
  await undo(page)
  await page.waitForTimeout(500)
  await expect(cell(page, "Harga", "Kopi")).toHaveText("300")
})

test("jenis kolom, urutan baris, dan urutan kolom", async ({ page }) => {
  await start(page)
  await addRow(page, "Teh")
  const names = table(page).locator("tr[data-row] td:nth-child(2)")
  await expect(names).toHaveText([/Kopi/, /Teh/])
  await drag(
    page,
    page.getByRole("button", { name: /^(Move|Actions for) Teh$/ }),
    table(page).locator("tr[data-row]").first(),
    0.1
  )
  await expect(names).toHaveText([/Teh/, /Kopi/])
  await undo(page)
  await expect(names).toHaveText([/Kopi/, /Teh/])
  await redo(page)
  await expect(names).toHaveText([/Teh/, /Kopi/])

  await openColumnMenu(page, "Harga", "Column type")
  await page.getByRole("button", { name: "Text", exact: true }).click()
  await expect(toast(page, "is now a")).toBeVisible()
  await undo(page)
  await expect(cell(page, "Harga", "Kopi")).toHaveText("125")
  await fill(page, "Harga", "Kopi", "150")
  await expect(cell(page, "Harga", "Kopi")).toHaveText("150")
  await expectSaved(page)
  await page.reload()
  await expect(names).toHaveText([/Teh/, /Kopi/])
  await expect(cell(page, "Harga", "Kopi")).toHaveText("150")
})
