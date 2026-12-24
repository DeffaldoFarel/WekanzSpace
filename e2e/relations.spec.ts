import fs from "node:fs"
import { expect, test, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createTable,
  expectSaved,
  fill,
  register,
  sidebar,
  titleBox,
} from "./helpers"

async function openDialog(page: Page, type: "Relasi" | "Ringkasan" | "Rumus") {
  await page.getByRole("button", { name: "Tambah kolom" }).click()
  await page.getByRole("menuitem", { name: type, exact: true }).click()
  return page.getByRole("dialog")
}

/** Kolom baru langsung menawarkan namanya untuk diganti. */
async function nameColumn(page: Page, name: string) {
  await page.getByLabel("Nama kolom").fill(name)
  await page.keyboard.press("Enter")
  await expect(page.getByLabel("Nama kolom")).toHaveCount(0)
}

async function addRelation(page: Page, table: string, name: string) {
  const dialog = await openDialog(page, "Relasi")
  await dialog.getByLabel("Hubungkan ke tabel").selectOption({ label: table })
  await dialog.getByRole("button", { name: "Buat relasi" }).click()
  await nameColumn(page, name)
}

async function addRollup(
  page: Page,
  name: string,
  column: string,
  calculation: string
) {
  const dialog = await openDialog(page, "Ringkasan")
  await dialog.getByLabel("Kolom yang dihitung").selectOption({ label: column })
  await dialog.getByLabel("Hitungan").selectOption({ label: calculation })
  await dialog.getByRole("button", { name: "Simpan" }).click()
  await nameColumn(page, name)
}

async function addFormula(page: Page, name: string, formula: string) {
  const dialog = await openDialog(page, "Rumus")
  await dialog.getByLabel("Rumus", { exact: true }).fill(formula)
  await dialog.getByRole("button", { name: "Simpan" }).click()
  await nameColumn(page, name)
}

const link = async (page: Page, column: string, row: string, name: string) => {
  await cell(page, column, row).click()
  await page.getByPlaceholder(/^Cari di/).fill(name)
  await page.getByRole("option", { name, exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByPlaceholder(/^Cari di/)).toHaveCount(0)
}
const setStatus = async (page: Page, row: string, name: string) => {
  await cell(page, "Status", row).click()
  await page.getByRole("option", { name }).click()
}
const open = async (page: Page, name: string) => {
  await sidebar(page).getByRole("link", { name, exact: true }).click()
  await expect(titleBox(page)).toHaveValue(name)
}

/** Tabel Proyek berisi Rumah dan Toko, dan Tugas yang terhubung dengannya. */
async function projects(page: Page) {
  await register(page)
  await createTable(page, "Proyek")
  await addRow(page, "Rumah")
  await addRow(page, "Toko")
  await createTable(page, "Tugas")
  for (const name of ["Cat", "Atap", "Papan"]) await addRow(page, name)
  await addRelation(page, "Proyek", "Untuk")
  await link(page, "Untuk", "Cat", "Rumah")
  await link(page, "Untuk", "Atap", "Rumah")
  await link(page, "Untuk", "Papan", "Toko")
  await setStatus(page, "Cat", "Selesai")
}

test("proyek menampilkan kemajuan tugasnya", async ({ page }) => {
  await projects(page)
  await expect(cell(page, "Untuk", "Cat")).toHaveText("Rumah")

  await open(page, "Proyek")
  await expect(cell(page, "Tugas", "Rumah")).toHaveText("CatAtap")
  await addRollup(page, "Kemajuan", "Status", "Persen Selesai")
  await expect(cell(page, "Kemajuan", "Rumah")).toHaveText("50%")
  await expect(cell(page, "Kemajuan", "Toko")).toHaveText("0%")

  // Dari sisi ini hubungannya juga bisa diubah, dan baris baru dibuat.
  await cell(page, "Tugas", "Toko").click()
  await page.getByPlaceholder("Cari di Tugas…").fill("Lampu")
  await page.getByRole("option", { name: "Buat “Lampu” di Tugas" }).click()
  await expect(cell(page, "Tugas", "Toko")).toHaveText("PapanLampu")
  await page.getByRole("button", { name: "Lepas Papan" }).click()
  await expect(cell(page, "Tugas", "Toko")).toHaveText("Lampu")
  await page.keyboard.press("Escape")
  await expectSaved(page)

  await open(page, "Tugas")
  await expect(cell(page, "Untuk", "Lampu")).toHaveText("Toko")
  await expect(cell(page, "Untuk", "Papan")).toHaveText("")
  await setStatus(page, "Atap", "Selesai")
  await expectSaved(page)
  await page.reload()
  await open(page, "Proyek")
  await expect(cell(page, "Kemajuan", "Rumah")).toHaveText("100%")

  // Di halaman barisnya, tugas bisa dibuka.
  await page.getByRole("link", { name: "Buka Rumah" }).click()
  await expect(page.getByRole("group", { name: "Kolom" })).toContainText("100%")
  await cell(page, "Tugas", "Rumah").click()
  await page
    .getByRole("list", { name: "Terhubung" })
    .getByRole("link", { name: "Atap" })
    .click()
  await expect(titleBox(page)).toHaveValue("Atap")

  // Tugas yang dihapus tidak ikut dihitung, dan kembali saat dipulihkan.
  await open(page, "Tugas")
  await cell(page, "Nama", "Cat").hover()
  await page.getByRole("button", { name: "Hapus Cat" }).click()
  await open(page, "Proyek")
  await expect(cell(page, "Tugas", "Rumah")).toHaveText("Atap")

  // Kolom yang dirangkum boleh berganti jenis.
  await open(page, "Tugas")
  await page.getByRole("button", { name: "Kolom Status" }).click()
  await page.getByLabel("Jenis kolom").selectOption({ label: "Pilihan ganda" })
  await expect(page.getByText("sekarang berjenis Pilihan ganda")).toBeVisible()
  await expectSaved(page)
  await open(page, "Proyek")
  await expect(cell(page, "Kemajuan", "Rumah")).toHaveText("100%")
})

test("rumus: ditulis, diperiksa, diubah, disaring, dan diekspor", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Angka", "Harga")
  await addColumn(page, "Angka", "Jumlah")
  for (const [name, price, count] of [
    ["Beras", "15000,5", "2"],
    ["Telur", "2000", "10"],
  ]) {
    await addRow(page, name)
    await fill(page, "Harga", name, price)
    await fill(page, "Jumlah", name, count)
  }

  const dialog = await openDialog(page, "Rumus")
  const input = dialog.getByLabel("Rumus", { exact: true })
  const save = dialog.getByRole("button", { name: "Simpan" })
  await expect(save).toBeDisabled()
  await input.fill("[Harga] * [Jumlh]")
  await expect(dialog.getByRole("status")).toHaveText(
    "Kolom “Jumlh” tidak ada."
  )
  await expect(save).toBeDisabled()
  // Tombol kolom dan fungsi menyisipkan di kursor.
  await input.fill("")
  await dialog.getByRole("button", { name: /^bulatkan\(/ }).click()
  await dialog.getByRole("button", { name: "Harga", exact: true }).click()
  await page.keyboard.type(" * ")
  await dialog.getByRole("button", { name: "Jumlah", exact: true }).click()
  await expect(input).toHaveValue("bulatkan([Harga] * [Jumlah])")
  await expect(dialog.getByRole("status")).toHaveText(
    "Hasilnya angka. Di “Beras”: 30.001"
  )
  await save.click()
  await nameColumn(page, "Bayar")
  await expect(cell(page, "Bayar", "Telur")).toHaveText("20.000")
  await fill(page, "Jumlah", "Telur", "20")
  await expect(cell(page, "Bayar", "Telur")).toHaveText("40.000")

  // Rumus lain boleh memakai rumus, dan bertahan saat kolomnya berganti nama.
  await addFormula(page, "Mahal", "[Bayar] > 35000")
  await expect(
    page.getByRole("checkbox", { name: "Mahal, Telur" })
  ).toBeChecked()
  await page.getByRole("button", { name: "Kolom Harga" }).click()
  await nameColumn(page, "Harga satuan")
  await page.getByRole("button", { name: "Kolom Bayar" }).click()
  await page.getByRole("button", { name: "Ubah rumus" }).click()
  await expect(input).toHaveValue("bulatkan([Harga satuan] * [Jumlah])")
  // Lingkaran ditolak sebelum disimpan.
  await input.fill("jika([Mahal], 1, 2)")
  await expect(dialog.getByRole("status")).toContainText("dirinya sendiri")
  await expect(save).toBeDisabled()
  await dialog.getByRole("button", { name: "Batal" }).click()

  // Mengganti jenis kolom tidak memutus rumus; menghapusnya memberi alasan.
  await page.getByRole("button", { name: "Kolom Jumlah" }).click()
  await page.getByLabel("Jenis kolom").selectOption({ label: "Teks" })
  await expect(
    page.getByRole("button", { name: "Kolom Bayar" }).locator("svg")
  ).toHaveCount(2)
  await page.getByRole("button", { name: "Urungkan" }).click()
  await expect(cell(page, "Bayar", "Telur")).toHaveText("40.000")

  await page.getByRole("button", { name: "Filter" }).click()
  await page.getByRole("button", { name: "Tambah filter" }).click()
  await page
    .getByLabel("Kolom", { exact: true })
    .selectOption({ label: "Bayar" })
  await page.getByLabel("Syarat").selectOption({ label: ">" })
  await page.getByLabel("Nilai").fill("35000")
  await page.keyboard.press("Escape")
  await expect(cell(page, "Nama", "Beras")).toHaveCount(0)
  await expect(cell(page, "Nama", "Telur")).toBeVisible()
  await expectSaved(page)

  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Menu halaman" }).click()
  await page.getByRole("menuitem", { name: /Ekspor/ }).click()
  const csv = fs.readFileSync((await (await download).path())!, "utf8")
  expect(csv).toContain("Bayar,Mahal")
  expect(csv).toContain("30001,Tidak")
  expect(csv).toContain("40000,Ya")
})

test("hitungan di bawah kolom mengikuti filter dan tersimpan", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Kas")
  await addColumn(page, "Angka", "Nominal")
  for (const [name, value] of [
    ["Gaji", "5000"],
    ["Bonus", "1500"],
  ]) {
    await addRow(page, name)
    await fill(page, "Nominal", name, value)
  }
  await setStatus(page, "Gaji", "Selesai")
  const pick = async (column: string, label: string) => {
    await page.getByRole("button", { name: `Hitung isi ${column}` }).click()
    await page.getByRole("menuitem", { name: label, exact: true }).click()
  }
  await pick("Nominal", "Total")
  await pick("Status", "Persen Selesai")
  const total = page.getByRole("button", { name: /^Hitungan Nominal/ })
  await expect(total).toHaveText("Total6.500")
  await expect(
    page.getByRole("button", { name: /^Hitungan Status/ })
  ).toHaveText("Persen Selesai50%")

  await page.getByRole("button", { name: "Telusuri isi tabel" }).click()
  await page.keyboard.type("Bonus")
  await expect(total).toHaveText("Total1.500")
  await expectSaved(page)
  await page.reload()
  await expect(total).toHaveText("Total6.500")
  await total.click()
  await page.getByRole("menuitem", { name: "Tanpa hitungan" }).click()
  await expect(total).toHaveCount(0)
})

test("menghapus relasi ikut menghapus pasangannya, salinan tetap terhubung", async ({
  page,
}) => {
  await projects(page)
  await open(page, "Proyek")
  await addRollup(page, "Banyaknya", "Nama", "Jumlah baris")
  await expect(cell(page, "Banyaknya", "Rumah")).toHaveText("2")
  await expectSaved(page)

  await page.getByRole("button", { name: "Menu halaman" }).click()
  await page.getByRole("menuitem", { name: "Duplikat" }).click()
  await expect(titleBox(page)).toHaveValue("Proyek (salinan)")
  await expect(cell(page, "Tugas", "Rumah")).toHaveText("CatAtap")
  await expect(cell(page, "Banyaknya", "Rumah")).toHaveText("2")
  // Mengubah salinan tidak menyentuh aslinya.
  await cell(page, "Tugas", "Rumah").click()
  await page.getByRole("button", { name: "Lepas Cat" }).click()
  await page.keyboard.press("Escape")
  await expect(cell(page, "Banyaknya", "Rumah")).toHaveText("1")

  await open(page, "Tugas")
  await expect(cell(page, "Untuk", "Cat")).toHaveText("Rumah")
  await page.getByRole("button", { name: "Kolom Untuk" }).click()
  await page.getByRole("button", { name: "Hapus kolom" }).click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("kolom “Tugas” di tabel “Proyek”")
  await dialog.getByRole("button", { name: "Hapus kolom" }).click()

  await open(page, "Proyek")
  await expect(page.getByRole("button", { name: "Kolom Tugas" })).toHaveCount(0)
  await page.getByRole("button", { name: "Kolom Banyaknya" }).click()
  await expect(
    page.getByText("Kolom yang dipakainya sudah dihapus.")
  ).toBeVisible()
})
