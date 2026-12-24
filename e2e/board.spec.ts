import { expect, test, type Page } from "@playwright/test"
import {
  addRow,
  addView,
  cell,
  createTable,
  drag,
  expectSaved,
  panel,
  register,
  saveStatus,
  titleBox,
} from "./helpers"

const group = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })
const cards = (page: Page, name: string) =>
  group(page, name).locator("li a > span:first-child")
const card = (page: Page, name: string) =>
  page.locator("li").getByRole("link", { name })

async function addCard(page: Page, to: string, ...names: string[]) {
  await page.getByRole("button", { name: `Tambah kartu di ${to}` }).click()
  for (const name of names) {
    await page.getByLabel(`Tambah kartu di ${to}`).fill(name)
    await page.keyboard.press("Enter")
    await expect(cards(page, to).last()).toHaveText(name)
  }
  await page.keyboard.press("Escape")
}

test("kartu dipindah antar kelompok dan diurutkan, lalu tampil di tabel", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Papan")
  await addRow(page, "Lama")
  await addView(page, "Kanban")
  await expect(cards(page, "Tanpa Status")).toHaveText(["Lama"])
  await addCard(page, "Belum", "Satu", "Dua", "Tiga")

  // Ke kelompok kosong, ke tengah kelompok lain, lalu di dalam kelompok.
  await drag(page, card(page, "Dua"), group(page, "Selesai"), 0.9)
  await expect(cards(page, "Selesai")).toHaveText(["Dua"])
  await drag(page, card(page, "Lama"), card(page, "Tiga"), 0.2)
  await expect(cards(page, "Belum")).toHaveText(["Satu", "Lama", "Tiga"])
  await drag(page, card(page, "Tiga"), card(page, "Satu"), 0.2)
  await expect(cards(page, "Belum")).toHaveText(["Tiga", "Satu", "Lama"])
  await drag(page, card(page, "Tiga"), card(page, "Lama"), 0.8)
  await expect(cards(page, "Belum")).toHaveText(["Satu", "Lama", "Tiga"])
  // Menjatuhkan di tempat semula tidak membuka halaman atau mengubah apa pun.
  await drag(page, card(page, "Lama"), card(page, "Lama"), 0.6)
  await expect(cards(page, "Belum")).toHaveText(["Satu", "Lama", "Tiga"])
  await expect(titleBox(page)).toHaveValue("Papan")

  await expectSaved(page)
  await page.reload()
  await expect(cards(page, "Belum")).toHaveText(["Satu", "Lama", "Tiga"])
  await expect(cards(page, "Selesai")).toHaveText(["Dua"])
  await expect(cards(page, "Tanpa Status")).toHaveCount(0)

  await page.getByRole("button", { name: "Tabel", exact: true }).click()
  await expect(cell(page, "Status", "Lama")).toHaveText("Belum")
  await expect(cell(page, "Status", "Dua")).toHaveText("Selesai")
})

test("menu kartu, kelompok baru, dan membuka kartu", async ({ page }) => {
  await register(page)
  await createTable(page, "Menu")
  await addView(page, "Kanban")
  await addCard(page, "Belum", "Tugas")
  await page.getByRole("button", { name: "Tambah kelompok" }).click()
  await page.getByLabel("Tambah kelompok").fill("Ditunda")
  await page.keyboard.press("Enter")
  await expect(group(page, "Ditunda")).toBeVisible()

  await card(page, "Tugas").hover()
  await page.getByRole("button", { name: "Menu Tugas" }).click()
  await page.getByRole("menuitem", { name: "Ditunda" }).click()
  await expect(cards(page, "Ditunda")).toHaveText(["Tugas"])

  await card(page, "Tugas").click()
  await expect(titleBox(panel(page))).toHaveValue("Tugas")
  await expect(cell(panel(page), "Status", "Tugas")).toHaveText("Ditunda")
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  await expect(cards(page, "Ditunda")).toHaveText(["Tugas"])

  await card(page, "Tugas").hover()
  await page.getByRole("button", { name: "Menu Tugas" }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()
  await expect(cards(page, "Ditunda")).toHaveCount(0)
  await page.getByRole("button", { name: "Urungkan" }).click()
  await expect(cards(page, "Ditunda")).toHaveText(["Tugas"])
})

test("tampilan bisa diatur, dan kolom kelompok dibuat bila belum ada", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Atur")
  await page.getByRole("button", { name: "Kolom Status" }).click()
  await page.getByRole("button", { name: "Hapus kolom" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Hapus kolom" })
    .click()
  await addView(page, "Kanban")
  await expect(group(page, "Dikerjakan")).toBeVisible()

  await page.getByRole("button", { name: "Kanban", exact: true }).click()
  await page.getByLabel("Nama tampilan").fill("Alur kerja")
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await page.reload()
  await page.getByRole("button", { name: "Alur kerja" }).click()
  await page.getByRole("button", { name: "Hapus tampilan" }).click()
  await expect(page.getByRole("button", { name: "Kolom Nama" })).toBeVisible()
  await page.getByRole("button", { name: "Tabel", exact: true }).click()
  await expect(
    page.getByRole("button", { name: "Hapus tampilan" })
  ).toBeDisabled()
})

test("pemindahan kartu tersimpan setelah koneksi pulih", async ({ page }) => {
  await register(page)
  await createTable(page, "Putus")
  await addView(page, "Kanban")
  await addCard(page, "Belum", "Kartu")
  await expectSaved(page)
  await page.route("**/api/p/**", (route) => route.abort())
  await drag(page, card(page, "Kartu"), group(page, "Selesai"), 0.9)
  await expect(cards(page, "Selesai")).toHaveText(["Kartu"])
  await expect(saveStatus(page)).toContainText("Belum tersimpan")
  await page.unroute("**/api/p/**")
  await expectSaved(page)
  await page.reload()
  await expect(cards(page, "Selesai")).toHaveText(["Kartu"])
})
