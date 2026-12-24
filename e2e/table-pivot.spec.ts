import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createPage,
  expectSaved,
  fill,
  insertTable,
  signIn,
  test,
} from "./helpers"

const grid = async (page: Page) =>
  page
    .getByRole("region", { name: / by / })
    .locator("table tr")
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...(row as HTMLTableRowElement).cells].map((c) => c.innerText.trim())
      )
    )

test("pivot dan rumus yang membaca tabel lain", async ({ page }) => {
  await signIn(page)
  const home = await createPage(page, "Uang")
  await insertTable(page, "Belanja")
  const spending = page.url()
  await addColumn(page, "Number", "Harga")
  await addColumn(page, "Text", "Pos")
  for (const [name, price, post] of [
    ["Beras", "30", "Makan"],
    ["Listrik", "10", "Rumah"],
    ["Kopi", "60", "Makan"],
  ]) {
    await addRow(page, name)
    await fill(page, "Harga", name, price)
    await fill(page, "Pos", name, post)
  }
  await cell(page, "Status", "Kopi").click()
  await page.getByRole("option", { name: "Done" }).click()

  await addView(page, "Pivot table")
  await page.getByRole("button", { name: "Edit pivot table" }).click()
  const choose = (label: string, option: string) =>
    page.getByLabel(label, { exact: true }).selectOption({ label: option })
  await choose("Rows", "Pos")
  await choose("Columns", "Status")
  await choose("What to measure", "Harga")
  await page.keyboard.press("Escape")
  await expect(
    page.getByRole("heading", { name: "Sum Harga by Pos and Status" })
  ).toBeVisible()
  const wanted = [
    ["Pos", "Done", "No Status", "Total"],
    ["Makan", "60", "30", "90"],
    ["Rumah", "", "10", "10"],
    ["Total", "60", "40", "100"],
  ]
  await expect.poll(() => grid(page)).toEqual(wanted)
  await expectSaved(page)
  await page.reload()
  await expect.poll(() => grid(page)).toEqual(wanted)

  // Tabel kedua menjumlahkan belanja menurut namanya, tanpa relasi.
  await page.goto(home)
  await insertTable(page, "Anggaran")
  for (const name of ["Makan", "Rumah", "Liburan"]) await addRow(page, name)
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("menuitem", { name: "Formula" }).click()
  const formula = page.getByRole("textbox", { name: "Formula" })
  const status = page.getByRole("dialog").getByRole("status")
  await formula.fill("")
  await page.getByLabel("From another table").selectOption({ label: "Belanja" })
  await page
    .getByRole("group", { name: "Insert column from another table" })
    .getByRole("button", { name: "Harga" })
    .click()
  await expect(formula).toHaveValue("[Belanja.Harga]")
  await expect(status).toContainText("many values")
  await formula.fill("sumif([Belanja.Harga], [Belanja.Pos] = [Name])")
  await expect(status).toHaveText("Result: number. For “Makan”: 90")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await page.getByLabel("Column name").fill("Terpakai")
  await page.keyboard.press("Enter")
  const used = (row: string) =>
    page.getByRole("row", { name: new RegExp(row) }).getByText(/^\d+$/)
  await expect(used("Makan")).toHaveText("90")
  await expect(used("Liburan")).toHaveText("0")
  await expectSaved(page)
  const budget = page.url()

  // Perubahan di sana, termasuk nama kolomnya, langsung terbaca di sini.
  await page.goto(spending)
  await page
    .getByRole("button", { name: /^Table/ })
    .first()
    .click()
  await fill(page, "Harga", "Listrik", "25")
  await expectSaved(page)
  await page.goto(budget)
  await expect(used("Rumah")).toHaveText("25")
})
