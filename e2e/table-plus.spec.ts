import { expect, type Page } from "@playwright/test"
import {
  PNG,
  addColumn,
  addRow,
  addView,
  cell,
  createTable,
  drag,
  editor,
  enlargeRow,
  expectSaved,
  fill,
  panel,
  sidebar,
  titleBox,
  signIn,
  test,
  openOption,
  trashRow,
  columnMenuItem,
  openColumnMenu,
  pickOption,
  addFilter,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")
const changeType = async (page: Page, column: string, type: string) => {
  await openColumnMenu(page, column, "Column type")
  await page.getByRole("button", { name: type, exact: true }).click()
}

test("pilihan ganda, tautan, dan tanggal dengan jam serta rentang", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Acara")
  await addColumn(page, "Multi-select", "Label")
  await addColumn(page, "URL", "Situs")
  await addRow(page, "Pameran")

  await cell(page, "Label", "Pameran").dblclick()
  const search = page.getByPlaceholder("Search or create an option…")
  for (const name of ["Seni", "Kota"]) {
    await search.fill(name)
    await page.getByRole("option", { name: `Create “${name}”` }).click()
  }
  await expect(page.getByRole("option", { name: "Seni" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(cell(page, "Label", "Pameran")).toHaveText("SeniKota")

  await fill(page, "Situs", "Pameran", "contoh.com/pameran")
  const open = page.getByRole("link", { name: "Open link" })
  await expect(open).toHaveAttribute("href", "https://contoh.com/pameran")
  await fill(page, "Situs", "Pameran", "javascript:alert(1)")
  await expect(open).toHaveCount(0)

  // Tanggal selesai yang lebih awal ditukar dengan tanggal mulai.
  await cell(page, "Date", "Pameran").dblclick()
  await page.getByLabel("Date, Pameran", { exact: true }).fill("2026-12-26")
  await page.getByRole("checkbox", { name: "End date" }).click()
  await page.locator('input[aria-label="End date"]').fill("2026-12-24")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(cell(page, "Date", "Pameran")).toHaveText(
    /^Dec 24\s?–\s?26, 2026$/
  )
  await cell(page, "Date", "Pameran").dblclick()
  await expect(
    page.getByRole("checkbox", { name: "Include time" })
  ).not.toBeChecked()
  await page.getByRole("checkbox", { name: "Include time" }).click()
  await page.getByLabel("Start time").fill("08:30")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Date", "Pameran")).toContainText("8:30 AM")
  // Escape membatalkan.
  await cell(page, "Date", "Pameran").dblclick()
  await page.getByLabel("Start time").fill("23:00")
  await page.keyboard.press("Escape")
  await expect(cell(page, "Date", "Pameran")).toContainText("8:30 AM")

  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Label", "Pameran")).toHaveText("SeniKota")
  await expect(cell(page, "Date", "Pameran")).toContainText("8:30 AM")
  // Klik lagi melepas pilihan.
  await cell(page, "Label", "Pameran").dblclick()
  await page.getByRole("option", { name: "Seni" }).click()
  await page.keyboard.press("Escape")
  await expect(cell(page, "Label", "Pameran")).toHaveText("Kota")
})

test("mengganti jenis kolom, dengan peringatan dan urungkan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Edit")
  await addColumn(page, "Text", "Value")
  for (const [name, value] of [
    ["Satu", "1,500"],
    ["Dua", "banyak"],
  ]) {
    await addRow(page, name)
    await fill(page, "Value", name, value)
  }
  await changeType(page, "Value", "Number")
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("1 cell")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(cell(page, "Value", "Dua")).toHaveText("banyak")

  await changeType(page, "Value", "Number")
  await dialog.getByRole("button", { name: "Change type" }).click()
  await expect(cell(page, "Value", "Dua")).toHaveText("")
  await expect(cell(page, "Value", "Satu")).toHaveText("1,500")
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(cell(page, "Value", "Dua")).toHaveText("banyak")

  // Tanpa isi yang hilang, langsung diganti.
  await changeType(page, "Value", "Select")
  // Isinya disimpan ke server dulu, baru kolomnya diganti.
  await expect(page.getByText("“Value” is now a Select column.")).toBeVisible()
  await cell(page, "Value", "Satu").dblclick()
  await expect(page.getByRole("option")).toHaveText([
    "1,500",
    "banyak",
    "Clear",
  ])
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Value", "Dua")).toHaveText("banyak")
})

test("jenis kolom tidak berubah bila penyimpanan terputus", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Putus")
  await addColumn(page, "Text", "Value")
  await addRow(page, "Satu")
  await fill(page, "Value", "Satu", "12")
  await expectSaved(page)
  await page.route("**/page_properties/records/**", (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.fallback()
  )
  await changeType(page, "Value", "Number")
  await expect(page.getByText("Some changes aren’t saved yet")).toBeVisible()
  await expect(cell(page, "Value", "Satu")).toHaveText("12")
  await page
    .getByRole("button", { name: "Value column" })
    .click({ button: "right" })
  await expect(columnMenuItem(page, "Column type")).toHaveText(/Text$/)
  await page.keyboard.press("Escape")
  await page.unroute("**/page_properties/records/**")
  await expectSaved(page)
})

test("baris digeser dengan mouse dan papan ketik", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Urut")
  for (const name of ["Satu", "Dua", "Tiga"]) await addRow(page, name)
  const row = (name: string) => page.locator("tr", { hasText: name })
  const grip = (name: string) =>
    page.getByRole("button", { name: `Move ${name}` })
  await row("Tiga").hover()
  await drag(page, grip("Tiga"), row("Satu"), 0.2)
  await expect(rowNames(page)).toHaveText(["Tiga", "Satu", "Dua"])
  await grip("Tiga").focus()
  await page.keyboard.press("ArrowDown")
  await expect(rowNames(page)).toHaveText(["Satu", "Tiga", "Dua"])
  await expect(grip("Tiga")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(rowNames(page)).toHaveText(["Satu", "Dua", "Tiga"])
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Satu", "Dua", "Tiga"])

  await page
    .getByRole("button", { name: "Name column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Sort ascending" }).click()
  await expect(rowNames(page)).toHaveText(["Dua", "Satu", "Tiga"])
  await expect(grip("Satu")).toHaveCount(0)
})

test("filter salah satu syarat, dan menelusuri isi sel", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Search")
  await addColumn(page, "Text", "Notes")
  for (const [name, note] of [
    ["Kopi", "arabika gayo"],
    ["Teh", "melati"],
    ["Susu", "segar"],
  ]) {
    await addRow(page, name)
    await fill(page, "Notes", name, note)
  }
  await page.getByRole("button", { name: "Search this table" }).click()
  await page.getByLabel("Search this table").fill("GAYO kopi")
  await expect(rowNames(page)).toHaveText(["Kopi"])
  await expect(page.getByText("1 of 3 rows")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(rowNames(page)).toHaveCount(3)

  await openOption(page, "Filter")
  for (const value of ["kopi", "teh"]) {
    await addFilter(page, "Name")
    await page.getByLabel("Value").last().fill(value)
  }
  await expect(rowNames(page)).toHaveCount(0)
  await pickOption(page.getByLabel("Filter matching"), "any condition")
  await expect(rowNames(page)).toHaveText(["Kopi", "Teh"])
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Kopi", "Teh"])
})

test("tampilan daftar dan galeri", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Buku")
  for (const name of ["Satu", "Dua", "Tiga"]) await addRow(page, name)
  await cell(page, "Status", "Dua").dblclick()
  await page.getByRole("option", { name: "Done" }).click()

  await addView(page, "List")
  // Tautan balik ke "Rumah" di bawah tabel bukan barisnya.
  const items = page.locator("article li").filter({ hasNotText: "Rumah" })
  await expect(items).toHaveText([/^Satu/, /^Dua.*Done/, /^Tiga/])
  await items.nth(2).hover()
  await drag(
    page,
    page.getByRole("button", { name: "Move Tiga" }),
    items.nth(0),
    0.2
  )
  await expect(items).toHaveText([/^Tiga/, /^Satu/, /^Dua/])

  // Klik tepat setelah menarik dianggap bagian dari tarikannya.
  await page.waitForTimeout(150)
  await items.nth(1).getByRole("link").click()
  await enlargeRow(page)
  await expect(titleBox(page)).toHaveValue("Satu")
  await titleBox(page).hover()
  await page.getByRole("button", { name: "Add cover" }).click()
  await page
    .getByLabel("Cover image")
    .setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG })
  await expect(page.getByTestId("cover").locator("img")).toBeVisible()
  // Kembali ke panelnya, lalu ke daftarnya.
  await page.goBack()
  await page.getByRole("button", { name: "Close panel" }).click()

  await addView(page, "Gallery")
  await expect(items.nth(1).locator("img")).toBeVisible()
  const first = (await items.nth(0).boundingBox())!
  await drag(page, items.nth(2), items.nth(0))
  await expect(items).toHaveText([/^Dua/, /^Tiga/, /^Satu/])
  expect(first.width).toBeGreaterThan(150)
  // Menarik kartu tidak membuka halamannya.
  await expect(titleBox(page)).toHaveValue("Buku")
  await items.nth(0).hover()
  await trashRow(page, "Dua")
  await expect(items).toHaveCount(2)
  await expectSaved(page)
  await page.reload()
  await expect(items).toHaveText([/^Tiga/, /^Satu/])
})

test("template baris mengisi kolom dan tulisan baris baru", async ({
  page,
}) => {
  await signIn(page)
  const table = await createTable(page, "Bug")
  await page.getByRole("button", { name: "Row templates" }).click()
  await page.getByRole("button", { name: "New template" }).click()
  await expect(page.getByText("Template", { exact: true })).toBeVisible()
  await titleBox(page).fill("Laporan {tanggal}")
  await cell(page, "Status", "Laporan {tanggal}").dblclick()
  await page.getByRole("option", { name: "In progress" }).click()
  await editor(page).click()
  await page.keyboard.type("Langkah mengulang:")
  await expectSaved(page)

  await page.goto(table)
  await expect(page.getByText("0 rows")).toBeVisible()
  await page.getByRole("button", { name: "Row templates" }).click()
  await page.getByRole("button", { name: /^Laporan/ }).click()
  await expect(rowNames(page)).toHaveCount(1)
  const year = String(new Date().getFullYear())
  await expect(rowNames(page)).toContainText([`Laporan`])
  await expect(rowNames(page)).toContainText([year])
  const status = page.locator("td button[aria-label^='Status,']")
  await expect(status).toHaveText("In progress")
  await page.locator("tbody tr").first().hover()
  await page.getByRole("link", { name: /^Open Laporan/ }).click()
  await expect(editor(panel(page))).toContainText("Langkah mengulang:")

  // Template ini milik tabelnya, dan ikut saat tabelnya diduplikat.
  await page.getByRole("button", { name: "Templates", exact: true }).click()
  await expect(page.getByRole("region", { name: "Built-in" })).toBeVisible()
  await expect(page.getByRole("region", { name: "My templates" })).toHaveCount(
    0
  )
  await page.keyboard.press("Escape")
  await page.goto(table)
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await expect(titleBox(page)).toHaveValue("Bug (copy)")
  await expect(page.getByText("1 row")).toBeVisible()
  await page.getByRole("button", { name: "Row templates" }).click()
  await page.getByRole("button", { name: /^Delete template/ }).click()
  await expect(page.getByText("Template moved to Trash.")).toBeVisible()
  await expect(sidebar(page).getByRole("link")).toHaveText(["Rumah"])

  // Salinannya disebut di halamannya sampai ditaruh di sana.
  await sidebar(page).getByRole("link", { name: "Rumah" }).click()
  await expect(page.getByRole("region", { name: "Table Bug" })).toBeVisible()
  const hidden = page.getByRole("region", { name: "Hidden tables" })
  await hidden.getByRole("button", { name: "Hidden tables" }).click()
  await expect(hidden.getByRole("link")).toHaveText(["Bug (copy)"])
  await hidden.getByRole("button", { name: "Show Bug (copy) here" }).click()
  await expect(
    page.getByRole("region", { name: "Table Bug (copy)" })
  ).toBeVisible()
  await expect(hidden).toHaveCount(0)
  await expectSaved(page)
})
