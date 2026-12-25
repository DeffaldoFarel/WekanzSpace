import fs from "node:fs"
import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createTable,
  expectSaved,
  fill,
  openPage,
  openRow,
  panel,
  titleBox,
  signIn,
  test,
  openOption,
  trashRow,
  openColumnMenu,
} from "./helpers"

async function openDialog(page: Page, type: "Relasi" | "Ringkasan" | "Rumus") {
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("option", { name: type, exact: true }).click()
  return page.getByRole("dialog")
}

/** Kolom baru langsung menawarkan namanya untuk diganti. */
async function nameColumn(page: Page, name: string) {
  await page.getByLabel("Column name").fill(name)
  await page.keyboard.press("Enter")
  await expect(page.getByLabel("Column name")).toHaveCount(0)
}

async function addRelation(page: Page, table: string, name: string) {
  const dialog = await openDialog(page, "Relation")
  await dialog.getByLabel("Relate to").selectOption({ label: table })
  await dialog.getByRole("button", { name: "Create relation" }).click()
  await nameColumn(page, name)
}

async function addRollup(
  page: Page,
  name: string,
  column: string,
  calculation: string
) {
  const dialog = await openDialog(page, "Rollup")
  await dialog.getByLabel("Column to calculate").selectOption({ label: column })
  await dialog.getByLabel(/^Calculate/).selectOption({ label: calculation })
  await dialog.getByRole("button", { name: "Save" }).click()
  await nameColumn(page, name)
}

async function addFormula(page: Page, name: string, formula: string) {
  const dialog = await openDialog(page, "Formula")
  await dialog.getByLabel("Formula", { exact: true }).fill(formula)
  await dialog.getByRole("button", { name: "Save" }).click()
  await nameColumn(page, name)
}

const link = async (page: Page, column: string, row: string, name: string) => {
  await cell(page, column, row).dblclick()
  await page.getByPlaceholder(/^Search /).fill(name)
  await page.getByRole("option", { name, exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByPlaceholder(/^Search /)).toHaveCount(0)
}
const setStatus = async (page: Page, row: string, name: string) => {
  await cell(page, "Status", row).dblclick()
  await page.getByRole("option", { name }).click()
}

/** Tabel Proyek berisi Rumah dan Toko, dan Tugas yang terhubung dengannya. */
async function projects(page: Page) {
  await signIn(page)
  await createTable(page, "Proyek")
  await addRow(page, "Rumah")
  await addRow(page, "Toko")
  await createTable(page, "Tugas")
  for (const name of ["Cat", "Atap", "Papan"]) await addRow(page, name)
  await addRelation(page, "Proyek", "Untuk")
  await link(page, "Untuk", "Cat", "Rumah")
  await link(page, "Untuk", "Atap", "Rumah")
  await link(page, "Untuk", "Papan", "Toko")
  await setStatus(page, "Cat", "Done")
}

test("proyek menampilkan kemajuan tugasnya", async ({ page }) => {
  await projects(page)
  await expect(cell(page, "Untuk", "Cat")).toHaveText("Rumah")

  await openPage(page, "Proyek")
  await expect(cell(page, "Tugas", "Rumah")).toHaveText("CatAtap")
  await addRollup(page, "Kemajuan", "Status", "Percent Done")
  await expect(cell(page, "Kemajuan", "Rumah")).toHaveText("50%")
  await expect(cell(page, "Kemajuan", "Toko")).toHaveText("0%")

  // Dari sisi ini hubungannya juga bisa diubah, dan baris baru dibuat.
  await cell(page, "Tugas", "Toko").dblclick()
  await page.getByPlaceholder("Search Tugas…").fill("Lampu")
  await page.getByRole("option", { name: "Create “Lampu” in Tugas" }).click()
  await expect(cell(page, "Tugas", "Toko")).toHaveText("PapanLampu")
  await page.getByRole("button", { name: "Unlink Papan" }).click()
  await expect(cell(page, "Tugas", "Toko")).toHaveText("Lampu")
  await page.keyboard.press("Escape")
  await expectSaved(page)

  await openPage(page, "Tugas")
  await expect(cell(page, "Untuk", "Lampu")).toHaveText("Toko")
  await expect(cell(page, "Untuk", "Papan")).toHaveText("")
  await setStatus(page, "Atap", "Done")
  await expectSaved(page)
  await page.reload()
  await openPage(page, "Proyek")
  await expect(cell(page, "Kemajuan", "Rumah")).toHaveText("100%")

  // Di halaman barisnya, tugas bisa dibuka.
  await openRow(page, "Rumah")
  await expect(page.getByRole("group", { name: "Columns" })).toContainText(
    "100%"
  )
  await cell(page, "Tugas", "Rumah").dblclick()
  await page
    .getByRole("list", { name: "Related" })
    .getByRole("link", { name: "Atap" })
    .click()
  await expect(titleBox(panel(page))).toHaveValue("Atap")

  // Tugas yang dihapus tidak ikut dihitung, dan kembali saat dipulihkan.
  await openPage(page, "Tugas")
  await cell(page, "Name", "Cat").hover()
  await trashRow(page, "Cat")
  await openPage(page, "Proyek")
  await expect(cell(page, "Tugas", "Rumah")).toHaveText("Atap")

  // Kolom yang dirangkum boleh berganti jenis.
  await openPage(page, "Tugas")
  await openColumnMenu(page, "Status", "Column type")
  await page.getByRole("button", { name: "Multi-select", exact: true }).click()
  await expect(page.getByText("is now a Multi-select column")).toBeVisible()
  await expectSaved(page)
  await openPage(page, "Proyek")
  await expect(cell(page, "Kemajuan", "Rumah")).toHaveText("100%")
})

test("rumus: ditulis, diperiksa, diubah, disaring, dan diekspor", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  await addColumn(page, "Number", "Jumlah")
  for (const [name, price, count] of [
    ["Beras", "15000.5", "2"],
    ["Telur", "2000", "10"],
  ]) {
    await addRow(page, name)
    await fill(page, "Harga", name, price)
    await fill(page, "Jumlah", name, count)
  }

  const dialog = await openDialog(page, "Formula")
  const input = dialog.getByLabel("Formula", { exact: true })
  const save = dialog.getByRole("button", { name: "Save" })
  await expect(save).toBeDisabled()
  await input.fill("[Harga] * [Jumlh]")
  await expect(dialog.getByRole("status")).toHaveText(
    "There’s no “Jumlh” column."
  )
  await expect(save).toBeDisabled()
  // Kolom dan fungsi yang ditekan masuk di kursor.
  await input.fill("")
  await dialog.getByRole("option", { name: "round()", exact: true }).click()
  await dialog.getByRole("option", { name: "Harga", exact: true }).click()
  await page.keyboard.type(" * ")
  await dialog.getByRole("option", { name: "Jumlah", exact: true }).click()
  await expect(input).toHaveValue("round([Harga] * [Jumlah])")
  await expect(dialog.getByRole("status")).toHaveText(
    "Result: number. For “Beras”: 30,001"
  )
  await save.click()
  await nameColumn(page, "Bayar")
  await expect(cell(page, "Bayar", "Telur")).toHaveText("20,000")
  await fill(page, "Jumlah", "Telur", "20")
  await expect(cell(page, "Bayar", "Telur")).toHaveText("40,000")

  // Rumus lain boleh memakai rumus, dan bertahan saat kolomnya berganti nama.
  await addFormula(page, "Mahal", "[Bayar] > 35000")
  await expect(
    page.getByRole("checkbox", { name: "Mahal, Telur" })
  ).toBeChecked()
  await page
    .getByRole("button", { name: "Harga column" })
    .click({ button: "right" })
  await nameColumn(page, "Harga satuan")
  await page
    .getByRole("button", { name: "Bayar column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Edit formula" }).click()
  await expect(input).toHaveValue("round([Harga satuan] * [Jumlah])")
  // Lingkaran ditolak sebelum disimpan.
  await input.fill("jika([Mahal], 1, 2)")
  await expect(dialog.getByRole("status")).toContainText("reading itself")
  await expect(save).toBeDisabled()
  await dialog.getByRole("button", { name: "Cancel" }).click()

  // Mengganti jenis kolom tidak memutus rumus; menghapusnya memberi alasan.
  await openColumnMenu(page, "Jumlah", "Column type")
  await page.getByRole("button", { name: "Text", exact: true }).click()
  await expect(
    page.getByRole("button", { name: "Bayar column" }).locator("svg")
  ).toHaveCount(2)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(cell(page, "Bayar", "Telur")).toHaveText("40,000")

  await openOption(page, "Filter")
  await page.getByRole("button", { name: "Add filter" }).click()
  await page
    .getByLabel("Columns", { exact: true })
    .selectOption({ label: "Bayar" })
  await page
    .getByLabel("Condition", { exact: true })
    .selectOption({ label: ">" })
  await page.getByLabel("Value").fill("35000")
  await page.keyboard.press("Escape")
  await expect(cell(page, "Name", "Beras")).toHaveCount(0)
  await expect(cell(page, "Name", "Telur")).toBeVisible()
  await expectSaved(page)

  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: /Export/ }).click()
  const csv = fs.readFileSync((await (await download).path())!, "utf8")
  expect(csv).toContain("Bayar,Mahal")
  expect(csv).toContain("30001,No")
  expect(csv).toContain("40000,Yes")
})

test("hitungan di bawah kolom mengikuti filter dan tersimpan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Kas")
  await addColumn(page, "Number", "Nominal")
  for (const [name, value] of [
    ["Gaji", "5000"],
    ["Bonus", "1500"],
  ]) {
    await addRow(page, name)
    await fill(page, "Nominal", name, value)
  }
  await setStatus(page, "Gaji", "Done")
  const pick = async (column: string, label: string) => {
    await page.getByRole("button", { name: `Calculate ${column}` }).click()
    await page.getByRole("menuitem", { name: label, exact: true }).click()
  }
  await pick("Nominal", "Sum")
  await pick("Status", "Percent Done")
  const total = page.getByRole("button", { name: /^Nominal calculation/ })
  await expect(total).toHaveText("Sum6,500")
  await expect(
    page.getByRole("button", { name: /^Status calculation/ })
  ).toHaveText("Percent Done50%")

  await page.getByRole("button", { name: "Search this table" }).click()
  await page.keyboard.type("Bonus")
  await expect(total).toHaveText("Sum1,500")
  await expectSaved(page)
  await page.reload()
  await expect(total).toHaveText("Sum6,500")
  await total.click()
  await page.getByRole("menuitem", { name: "None" }).click()
  await expect(total).toHaveCount(0)
})

test("menghapus relasi ikut menghapus pasangannya, salinan tetap terhubung", async ({
  page,
}) => {
  await projects(page)
  await openPage(page, "Proyek")
  await addRollup(page, "Banyaknya", "Name", "Count all")
  await expect(cell(page, "Banyaknya", "Rumah")).toHaveText("2")
  await expectSaved(page)

  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await expect(titleBox(page)).toHaveValue("Proyek (copy)")
  await expect(cell(page, "Tugas", "Rumah")).toHaveText("CatAtap")
  await expect(cell(page, "Banyaknya", "Rumah")).toHaveText("2")
  // Mengubah salinan tidak menyentuh aslinya.
  await cell(page, "Tugas", "Rumah").dblclick()
  await page.getByRole("button", { name: "Unlink Cat" }).click()
  await page.keyboard.press("Escape")
  await expect(cell(page, "Banyaknya", "Rumah")).toHaveText("1")

  await openPage(page, "Tugas")
  await expect(cell(page, "Untuk", "Cat")).toHaveText("Rumah")
  await page
    .getByRole("button", { name: "Untuk column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Delete column" }).click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("the “Tugas” column in the “Proyek” table")
  await dialog.getByRole("button", { name: "Delete column" }).click()

  await openPage(page, "Proyek")
  await expect(page.getByRole("button", { name: "Tugas column" })).toHaveCount(
    0
  )
  await page
    .getByRole("button", { name: "Banyaknya column" })
    .click({ button: "right" })
  await expect(
    page.getByText("A column it uses has been deleted.")
  ).toBeVisible()
})

test("kolom lain dijadikan nama barisnya di mana-mana", async ({ page }) => {
  await projects(page)
  await openPage(page, "Proyek")
  await addColumn(page, "Text", "Kode")
  await fill(page, "Kode", "Rumah", "R-1")
  const header = (name: string) =>
    page.getByRole("button", { name: `${name} column` })
  await expect(header("Name").getByLabel("Display column")).toBeVisible()
  await openColumnMenu(page, "Kode", "Set as display column")
  await expect(header("Kode").getByLabel("Display column")).toBeVisible()
  await expect(header("Name").getByLabel("Display column")).toHaveCount(0)

  // Judulnya sendiri tidak berubah; yang kolomnya kosong tetap memakainya.
  await expect(cell(page, "Name", "R-1")).toHaveText("Rumah")
  await expect(cell(page, "Name", "Toko")).toHaveText("Toko")
  // Kolom yang sedang dipakai tidak menawarkannya lagi.
  await header("Kode").click({ button: "right" })
  const item = page.getByRole("button", { name: "Set as display column" })
  await expect(page.getByLabel("Column name")).toBeVisible()
  await expect(item).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expectSaved(page)

  // Di kartu nama aslinya menyusul di bawahnya, tanpa mengulang yang sama.
  await addView(page, "Gallery")
  const cards = page.locator("article li")
  await expect(cards.filter({ hasText: "R-1" })).toContainText("Rumah")
  await expect(cards.getByText("Toko", { exact: true })).toHaveCount(1)
  await page.getByRole("button", { name: "Table", exact: true }).click()
  await expectSaved(page)

  // Relasi memakai nama itu, dan baris baru dari sana mengisi kolomnya.
  await openPage(page, "Tugas")
  await expect(cell(page, "Untuk", "Cat")).toHaveText("R-1")
  await expect(cell(page, "Untuk", "Papan")).toHaveText("Toko")
  await cell(page, "Untuk", "Papan").dblclick()
  await page.getByPlaceholder("Search Proyek…").fill("G-7")
  await page.getByRole("option", { name: "Create “G-7” in Proyek" }).click()
  await expect(cell(page, "Untuk", "Papan")).toHaveText("TokoG-7")
  await page.keyboard.press("Escape")
  await openPage(page, "Proyek")
  await expect(cell(page, "Kode", "G-7")).toHaveText("G-7")
  await expect(cell(page, "Name", "G-7")).toHaveText("")

  // Judul halamannya adalah kolom itu; nama aslinya menjadi kolom biasa.
  await page.getByRole("link", { name: "Open R-1" }).click()
  const row = panel(page)
  await expect(titleBox(row)).toHaveValue("R-1")
  const columns = row.getByRole("group", { name: "Columns" })
  await expect(cell(columns, "Name", "R-1")).toHaveText("Rumah")
  await expect(cell(columns, "Kode", "R-1")).toHaveCount(0)
  await titleBox(row).fill("R-2")
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)
  await expect(cell(page, "Kode", "R-2")).toHaveText("R-2")
  await expectSaved(page)

  // Pencarian mengenali keduanya, juga setelah dimuat ulang.
  await page.reload()
  for (const query of ["R-2", "Rumah"]) {
    await page.keyboard.press("Control+k")
    const search = page.getByRole("dialog")
    await search.getByRole("combobox").fill(query)
    await expect(
      search.getByRole("option").filter({ hasText: "R-2" })
    ).toHaveCount(1)
    await page.keyboard.press("Escape")
    await expect(search).toHaveCount(0)
  }

  // Menghapus kolomnya mengembalikan nama aslinya.
  await openColumnMenu(page, "Kode", "Delete column")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete column" })
    .click()
  await expect(cell(page, "Name", "Rumah")).toHaveText("Rumah")
  await openPage(page, "Tugas")
  await expect(cell(page, "Untuk", "Cat")).toHaveText("Rumah")
})
