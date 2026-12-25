import { expect, type Locator, type Page } from "@playwright/test"
import {
  chooseAction,
  addColumn,
  addRow,
  cell,
  createPage,
  createTable,
  expectSaved,
  fill,
  insertTable,
  signIn,
  test,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator('[aria-label^="Name, "]:not(input)')

/** Tulis rumus di dialog yang sedang terbuka, lalu simpan. */
async function writeFormula(page: Page, text: string, status?: string) {
  const dialog = page.getByRole("dialog").filter({
    has: page.getByRole("button", { name: "Save formula" }),
  })
  await dialog.getByLabel("Formula", { exact: true }).fill(text)
  if (status) await expect(dialog.getByRole("status")).toHaveText(status)
  await dialog.getByRole("button", { name: "Save formula" }).click()
  await expect(dialog).toHaveCount(0)
}

/** Isi kolom `column` lewat rumus di daftar isian. */
async function fillWith(
  page: Page,
  list: Locator,
  column: string,
  formula: string,
  status?: string
) {
  await list.getByRole("button", { name: "Fill a column" }).click()
  const last = list.getByLabel("Column to fill").last()
  await last.selectOption({ label: column })
  await list
    .getByRole("group", { name: `${column} value` })
    .getByRole("button", { name: "Use a formula" })
    .click()
  await writeFormula(page, formula, status)
}

test("rumus menyaring, mewarnai, dan mengisi baris baru", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Barang")
  await addColumn(page, "Number", "Stok")
  await addColumn(page, "Number", "Minimal")
  for (const [name, stock, least] of [
    ["Kopi", "10", "4"],
    ["Teh", "2", "5"],
  ]) {
    await addRow(page, name)
    await fill(page, "Stok", name, stock)
    await fill(page, "Minimal", name, least)
  }

  // Warna dengan rumus.
  await page.getByRole("button", { name: "Conditional colors" }).click()
  await page.getByRole("button", { name: "Add color" }).click()
  const rule = page.getByRole("region", { name: "Color rule 1" })
  await rule.getByLabel("Columns").selectOption({ label: "Formula…" })
  await writeFormula(page, "[Stok] < [Minimal]", "Matches 1 of 2 rows.")
  await expect(
    rule.getByRole("button", { name: "Formula condition" })
  ).toHaveText("[Stok] < [Minimal]")
  await page.keyboard.press("Escape")
  const tint = (name: string) =>
    cell(page, "Name", name).evaluate((el) =>
      getComputedStyle(el.closest("td")!).getPropertyValue("--tint")
    )
  await expect.poll(() => tint("Teh")).not.toBe("")
  expect(await tint("Kopi")).toBe("")

  // Filter: rumus yang bukan benar atau salah ditolak, dan batal tidak
  // mengubah apa pun.
  await page.getByRole("button", { name: "Filter", exact: true }).click()
  await page.getByRole("button", { name: "Add filter" }).click()
  await page
    .getByLabel("Columns", { exact: true })
    .selectOption({ label: "Formula…" })
  const editor = page.getByLabel("Formula", { exact: true })
  await editor.fill("[Stok] + 1")
  await expect(page.getByText("A condition needs to be true")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Save formula" })
  ).toBeDisabled()
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByRole("group", { name: "Name filter" })).toBeVisible()
  await page
    .getByLabel("Columns", { exact: true })
    .selectOption({ label: "Formula…" })
  await writeFormula(page, "[Stok] * 2 > [Minimal]")
  await expect(rowNames(page)).toHaveText(["Kopi"])
  // Diubah lewat kotaknya.
  await page.getByRole("button", { name: "Formula condition" }).click()
  await writeFormula(page, "[Stok] * 2 < [Minimal]", "Matches 1 of 2 rows.")
  await expect(rowNames(page)).toHaveText(["Teh"])
  await page.getByRole("button", { name: "Remove Formula filter" }).click()
  await page.keyboard.press("Escape")
  await expect(rowNames(page)).toHaveText(["Kopi", "Teh"])

  // Nilai bawaan.
  await page.getByRole("button", { name: "Minimal column" }).click()
  await page
    .getByLabel("New rows", { exact: true })
    .selectOption({ label: "Start with…" })
  await page.getByRole("button", { name: "Use a formula" }).click()
  await writeFormula(page, "max([Barang.Stok]) / 2", "For “Kopi”: 5")
  await page.keyboard.press("Escape")
  await addRow(page, "Susu")
  await expect(cell(page, "Minimal", "Susu")).toHaveText("5")
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Minimal", "Susu")).toHaveText("5")

  // Kolom yang dihapus membuat rumusnya rusak, bukan menyembunyikan baris.
  await page.getByRole("button", { name: "Stok column" }).click()
  await page.getByRole("button", { name: "Delete column" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete column" })
    .click()
  await page.getByRole("button", { name: "Conditional colors" }).click()
  await expect(
    page.getByRole("button", { name: "Formula condition" })
  ).toHaveAttribute("title", /deleted/)
})

test("satu tombol mencatat, mengurangi stok, dan bisa diurungkan", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Toko")
  const home = page.url()
  const stock = await insertTable(page, "Barang")
  await addColumn(page, "Number", "Stok")
  for (const [name, count] of [
    ["Kopi", "10"],
    ["Teh", "7"],
  ]) {
    await addRow(page, name)
    await fill(page, "Stok", name, count)
  }
  await expectSaved(page)
  await page.goto(home)
  const log = await insertTable(page, "Catatan")
  await addColumn(page, "Number", "Sisa")
  await expectSaved(page)
  await page.goto(home)
  await insertTable(page, "Jual")
  await addColumn(page, "Text", "Barang")
  await addColumn(page, "Number", "Jumlah")
  await addRow(page, "Nota 1")
  await fill(page, "Barang", "Nota 1", "Kopi")
  await fill(page, "Jumlah", "Nota 1", "3")

  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("menuitem", { name: "Button", exact: true }).click()
  const action = (n: number) =>
    page.getByRole("region", { name: `Action ${n}` })
  const more = page.getByRole("button", { name: "Add another action" })
  const save = page.getByRole("button", { name: "Save", exact: true })

  await chooseAction(
    action(1).getByLabel("When pressed"),
    "Change rows in a table"
  )
  await action(1)
    .getByLabel(/^Table/)
    .selectOption({ label: "Barang" })
  await expect(action(1)).toContainText("Every row in the table is changed")
  await action(1).getByRole("button", { name: "Add filter" }).click()
  // Syarat yang belum lengkap tidak bisa disimpan.
  await expect(save).toBeDisabled()
  await action(1)
    .getByLabel("Columns", { exact: true })
    .selectOption({ label: "Formula…" })
  await writeFormula(
    page,
    "[Name] = [Button row.Barang]",
    "Matches 1 of 2 rows when pressed in “Nota 1”."
  )
  await fillWith(
    page,
    action(1),
    "Stok",
    "[Stok] - [Button row.Jumlah]",
    "For “Kopi”: 7"
  )

  await more.click()
  await chooseAction(action(2).getByLabel("Then"), "Add a row to a table")
  await action(2)
    .getByLabel(/^Table/)
    .selectOption({ label: "Catatan" })
  await fillWith(page, action(2), "Name", '[Barang] + " terjual"')
  // Langkah kedua sudah membaca hasil langkah pertama.
  await fillWith(
    page,
    action(2),
    "Sisa",
    "lookup([Barang.Stok], [Barang.Name] = [Barang])"
  )

  await more.click()
  await fillWith(page, action(3), "Name", '[Name] + " ✓"')
  await save.click()
  await page.getByLabel("Column name").fill("Proses")
  await page.keyboard.press("Enter")

  await page.getByRole("button", { name: "Proses, Nota 1" }).click()
  const done = page
    .getByRole("listitem")
    .filter({ hasText: "1 row changed in “Barang”. Row added to “Catatan”." })
  await expect(done).toBeVisible()
  await expect(rowNames(page)).toHaveText(["Nota 1 ✓"])
  await expectSaved(page)

  const other = await page.context().newPage()
  await other.goto(stock)
  await expect(cell(other, "Stok", "Kopi")).toHaveText("7")
  await expect(cell(other, "Stok", "Teh")).toHaveText("7")
  await other.goto(log)
  await expect(cell(other, "Sisa", "Kopi terjual")).toHaveText("7")

  // Satu Undo mengembalikan semuanya.
  await done.getByRole("button", { name: "Undo" }).click()
  await expect(rowNames(page)).toHaveText(["Nota 1"])
  await expectSaved(page)
  await other.reload()
  await expect(other.getByRole("button", { name: "New row" })).toBeVisible()
  await expect(rowNames(other)).toHaveCount(0)
  await other.goto(stock)
  await expect(cell(other, "Stok", "Kopi")).toHaveText("10")

  // Kolom yang dibaca syaratnya hilang: tombolnya menolak, tidak mengubah
  // semua baris.
  await page.getByRole("button", { name: "Barang column" }).click()
  await page.getByRole("button", { name: "Delete column" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete column" })
    .click()
  await page.getByRole("button", { name: "Proses, Nota 1" }).click()
  await expect(
    page.getByText("A condition of this button no longer works")
  ).toBeVisible()
  await expectSaved(page)
  await other.reload()
  await expect(cell(other, "Stok", "Teh")).toHaveText("7")
  await expect(cell(other, "Stok", "Kopi")).toHaveText("10")
})

test("tombol mengubah semua baris tabelnya sendiri", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await signIn(page)
  await createTable(page, "Nilai")
  // Lebih banyak dari sekali simpan.
  const names = Array.from({ length: 45 }, (_, i) => `Baris ${i + 1}`)
  await page.evaluate(
    (text) => navigator.clipboard.writeText(text),
    names.join("\n")
  )
  await page.getByRole("button", { name: "New row" }).focus()
  await page.keyboard.press("Control+V")
  await expect(rowNames(page)).toHaveCount(45)
  await addColumn(page, "Number", "Skor")

  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("menuitem", { name: "Button", exact: true }).click()
  const action = page.getByRole("region", { name: "Action 1" })
  await chooseAction(
    action.getByLabel("When pressed"),
    "Change rows in a table"
  )
  await action
    .getByLabel(/^Table/)
    .selectOption({ label: "Nilai (this table)" })
  await fillWith(
    page,
    action,
    "Skor",
    "length([Name]) + length([Button row.Name])"
  )
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await page.getByLabel("Column name").fill("Hitung")
  await page.keyboard.press("Enter")

  const press = () =>
    page.getByRole("button", { name: "Hitung, Baris 1", exact: true }).click()
  await press()
  const toast = (text: string) =>
    page.getByRole("listitem").filter({ hasText: text })
  await expect(toast("45 rows changed in “Nilai”.")).toBeVisible()
  await expect(cell(page, "Skor", "Baris 45")).toHaveText("15")
  await toast("45 rows changed").getByRole("button", { name: "Undo" }).click()
  await expect(cell(page, "Skor", "Baris 45")).toHaveText("")
  await expect(cell(page, "Skor", "Baris 1")).toHaveText("")
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Skor", "Baris 45")).toHaveText("")
  await press()
  await expect(cell(page, "Skor", "Baris 45")).toHaveText("15")
  await expectSaved(page)
  // Menekannya lagi tidak menyimpan apa pun.
  await press()
  await expect(toast("Nothing to change in “Nilai”.")).toBeVisible()
})
