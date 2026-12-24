import { expect, test, type Page } from "@playwright/test"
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
  register,
  sidebar,
  titleBox,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Nama,']")
const changeType = async (page: Page, column: string, type: string) => {
  await page.getByRole("button", { name: `Kolom ${column}` }).click()
  await page.getByLabel("Jenis kolom").selectOption(type)
}

test("pilihan ganda, tautan, dan tanggal dengan jam serta rentang", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Acara")
  await addColumn(page, "Pilihan ganda", "Label")
  await addColumn(page, "Tautan", "Situs")
  await addRow(page, "Pameran")

  await cell(page, "Label", "Pameran").click()
  const search = page.getByPlaceholder("Cari atau buat pilihan…")
  for (const name of ["Seni", "Kota"]) {
    await search.fill(name)
    await page.getByRole("option", { name: `Buat “${name}”` }).click()
  }
  await expect(page.getByRole("option", { name: "Seni" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(cell(page, "Label", "Pameran")).toHaveText("SeniKota")

  await fill(page, "Situs", "Pameran", "contoh.com/pameran")
  const open = page.getByRole("link", { name: "Buka tautan" })
  await expect(open).toHaveAttribute("href", "https://contoh.com/pameran")
  await fill(page, "Situs", "Pameran", "javascript:alert(1)")
  await expect(open).toHaveCount(0)

  // Tanggal selesai yang lebih awal ditukar dengan tanggal mulai.
  await cell(page, "Tanggal", "Pameran").click()
  await page.getByLabel("Tanggal, Pameran", { exact: true }).fill("2026-12-26")
  await page.getByRole("checkbox", { name: "Sampai tanggal" }).click()
  await page.getByLabel("Tanggal selesai").fill("2026-12-24")
  await page.getByRole("button", { name: "Simpan" }).click()
  await expect(cell(page, "Tanggal", "Pameran")).toHaveText(
    /^24\s?–\s?26 Des 2026$/
  )
  await cell(page, "Tanggal", "Pameran").click()
  await expect(
    page.getByRole("checkbox", { name: "Dengan jam" })
  ).not.toBeChecked()
  await page.getByRole("checkbox", { name: "Dengan jam" }).click()
  await page.getByLabel("Jam mulai").fill("08:30")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Tanggal", "Pameran")).toContainText("08.30")
  // Escape membatalkan.
  await cell(page, "Tanggal", "Pameran").click()
  await page.getByLabel("Jam mulai").fill("23:00")
  await page.keyboard.press("Escape")
  await expect(cell(page, "Tanggal", "Pameran")).toContainText("08.30")

  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Label", "Pameran")).toHaveText("SeniKota")
  await expect(cell(page, "Tanggal", "Pameran")).toContainText("08.30")
  // Klik lagi melepas pilihan.
  await cell(page, "Label", "Pameran").click()
  await page.getByRole("option", { name: "Seni" }).click()
  await page.keyboard.press("Escape")
  await expect(cell(page, "Label", "Pameran")).toHaveText("Kota")
})

test("mengganti jenis kolom, dengan peringatan dan urungkan", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Ubah")
  await addColumn(page, "Teks", "Nilai")
  for (const [name, value] of [
    ["Satu", "1.500"],
    ["Dua", "banyak"],
  ]) {
    await addRow(page, name)
    await fill(page, "Nilai", name, value)
  }
  await changeType(page, "Nilai", "Angka")
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("1 sel")
  await dialog.getByRole("button", { name: "Batal" }).click()
  await expect(cell(page, "Nilai", "Dua")).toHaveText("banyak")

  await changeType(page, "Nilai", "Angka")
  await dialog.getByRole("button", { name: "Ganti jenis" }).click()
  await expect(cell(page, "Nilai", "Dua")).toHaveText("")
  await expect(cell(page, "Nilai", "Satu")).toHaveText("1.500")
  await page.getByRole("button", { name: "Urungkan" }).click()
  await expect(cell(page, "Nilai", "Dua")).toHaveText("banyak")

  // Tanpa isi yang hilang, langsung diganti.
  await changeType(page, "Nilai", "Pilihan")
  await cell(page, "Nilai", "Satu").click()
  await expect(page.getByRole("option")).toHaveText([
    "1.500",
    "banyak",
    "Kosongkan",
  ])
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Nilai", "Dua")).toHaveText("banyak")
})

test("jenis kolom tidak berubah bila penyimpanan terputus", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Putus")
  await addColumn(page, "Teks", "Nilai")
  await addRow(page, "Satu")
  await fill(page, "Nilai", "Satu", "12")
  await expectSaved(page)
  await page.route("**/page_properties/records/**", (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.continue()
  )
  await changeType(page, "Nilai", "Angka")
  await expect(
    page.getByText("Ada perubahan yang belum tersimpan")
  ).toBeVisible()
  await expect(cell(page, "Nilai", "Satu")).toHaveText("12")
  await page.getByRole("button", { name: "Kolom Nilai" }).click()
  await expect(page.getByLabel("Jenis kolom")).toHaveValue("text")
  await page.keyboard.press("Escape")
  await page.unroute("**/page_properties/records/**")
  await expectSaved(page)
})

test("baris digeser dengan mouse dan papan ketik", async ({ page }) => {
  await register(page)
  await createTable(page, "Urut")
  for (const name of ["Satu", "Dua", "Tiga"]) await addRow(page, name)
  const row = (name: string) => page.locator("tr", { hasText: name })
  const grip = (name: string) =>
    page.getByRole("button", { name: `Geser ${name}` })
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

  await page.getByRole("button", { name: "Kolom Nama" }).click()
  await page.getByRole("button", { name: "Urutkan naik" }).click()
  await expect(rowNames(page)).toHaveText(["Dua", "Satu", "Tiga"])
  await expect(grip("Satu")).toHaveCount(0)
})

test("filter salah satu syarat, dan menelusuri isi sel", async ({ page }) => {
  await register(page)
  await createTable(page, "Cari")
  await addColumn(page, "Teks", "Catatan")
  for (const [name, note] of [
    ["Kopi", "arabika gayo"],
    ["Teh", "melati"],
    ["Susu", "segar"],
  ]) {
    await addRow(page, name)
    await fill(page, "Catatan", name, note)
  }
  await page.getByRole("button", { name: "Telusuri isi tabel" }).click()
  await page.getByLabel("Telusuri isi tabel").fill("GAYO kopi")
  await expect(rowNames(page)).toHaveText(["Kopi"])
  await expect(page.getByText("1 dari 3 baris")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(rowNames(page)).toHaveCount(3)

  await page.getByRole("button", { name: "Filter" }).click()
  for (const value of ["kopi", "teh"]) {
    await page.getByRole("button", { name: "Tambah filter" }).click()
    await page.getByLabel("Nilai").last().fill(value)
  }
  await expect(rowNames(page)).toHaveCount(0)
  await page.getByLabel("Kecocokan filter").selectOption("salah satu")
  await expect(rowNames(page)).toHaveText(["Kopi", "Teh"])
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Kopi", "Teh"])
})

test("tampilan daftar dan galeri", async ({ page }) => {
  await register(page)
  await createTable(page, "Buku")
  for (const name of ["Satu", "Dua", "Tiga"]) await addRow(page, name)
  await cell(page, "Status", "Dua").click()
  await page.getByRole("option", { name: "Selesai" }).click()

  await addView(page, "Daftar")
  // Tautan balik ke "Rumah" di bawah tabel bukan barisnya.
  const items = page.locator("article li").filter({ hasNotText: "Rumah" })
  await expect(items).toHaveText([/^Satu/, /^Dua.*Selesai/, /^Tiga/])
  await items.nth(2).hover()
  await drag(
    page,
    page.getByRole("button", { name: "Geser Tiga" }),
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
  await page.getByRole("button", { name: "Tambah sampul" }).click()
  await page
    .getByLabel("Gambar sampul")
    .setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG })
  await expect(page.getByTestId("cover").locator("img")).toBeVisible()
  // Kembali ke panelnya, lalu ke daftarnya.
  await page.goBack()
  await page.getByRole("button", { name: "Tutup panel" }).click()

  await addView(page, "Galeri")
  await expect(items.nth(1).locator("img")).toBeVisible()
  const first = (await items.nth(0).boundingBox())!
  await drag(page, items.nth(2), items.nth(0))
  await expect(items).toHaveText([/^Dua/, /^Tiga/, /^Satu/])
  expect(first.width).toBeGreaterThan(150)
  // Menarik kartu tidak membuka halamannya.
  await expect(titleBox(page)).toHaveValue("Buku")
  await items.nth(0).hover()
  await page.getByRole("button", { name: "Hapus Dua" }).click()
  await expect(items).toHaveCount(2)
  await expectSaved(page)
  await page.reload()
  await expect(items).toHaveText([/^Tiga/, /^Satu/])
})

test("template baris mengisi kolom dan tulisan baris baru", async ({
  page,
}) => {
  await register(page)
  const table = await createTable(page, "Bug")
  await page.getByRole("button", { name: "Template baris" }).click()
  await page.getByRole("button", { name: "Buat template" }).click()
  await expect(page.getByText("Template", { exact: true })).toBeVisible()
  await titleBox(page).fill("Laporan {tanggal}")
  await cell(page, "Status", "Laporan {tanggal}").click()
  await page.getByRole("option", { name: "Dikerjakan" }).click()
  await editor(page).click()
  await page.keyboard.type("Langkah mengulang:")
  await expectSaved(page)

  await page.goto(table)
  await expect(page.getByText("0 baris")).toBeVisible()
  await page.getByRole("button", { name: "Template baris" }).click()
  await page.getByRole("button", { name: /^Laporan/ }).click()
  await expect(rowNames(page)).toHaveCount(1)
  const year = String(new Date().getFullYear())
  await expect(rowNames(page)).toContainText([`Laporan`])
  await expect(rowNames(page)).toContainText([year])
  const status = page.locator("td button[aria-label^='Status,']")
  await expect(status).toHaveText("Dikerjakan")
  await page.locator("tbody tr").first().hover()
  await page.getByRole("link", { name: /^Buka Laporan/ }).click()
  await expect(editor(panel(page))).toContainText("Langkah mengulang:")

  // Template ini milik tabelnya, dan ikut saat tabelnya diduplikat.
  await page.getByRole("button", { name: "Dari template" }).click()
  await expect(page.getByRole("region", { name: "Bawaan" })).toBeVisible()
  await expect(page.getByRole("region", { name: "Template saya" })).toHaveCount(
    0
  )
  await page.keyboard.press("Escape")
  await page.goto(table)
  await page.getByRole("button", { name: "Menu halaman" }).click()
  await page.getByRole("menuitem", { name: "Duplikat" }).click()
  await expect(titleBox(page)).toHaveValue("Bug (salinan)")
  await expect(page.getByText("1 baris")).toBeVisible()
  await page.getByRole("button", { name: "Template baris" }).click()
  await page.getByRole("button", { name: /^Hapus template/ }).click()
  await expect(page.getByText("Template dipindahkan ke sampah.")).toBeVisible()
  await expect(sidebar(page).getByRole("link")).toHaveText([
    "Rumah",
    "Bug",
    "Bug (salinan)",
  ])
})
