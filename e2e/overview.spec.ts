import { expect, test, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  fill,
  register,
  sidebar,
  titleBox,
} from "./helpers"

const pad = (n: number) => String(n).padStart(2, "0")
const now = new Date()
/** Tanggal di bulan ini, supaya selalu terlihat di linimasa. */
const day = (date: number) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(date)}`

async function setDate(page: Page, row: string, value: string) {
  await cell(page, "Tanggal", row).click()
  await page.locator("input[type=date]").first().fill(value)
  await page.keyboard.press("Enter")
  await expect(page.locator("input[type=date]")).toHaveCount(0)
}
const setStatus = async (page: Page, row: string, name: string) => {
  await cell(page, "Status", row).click()
  await page.getByRole("option", { name, exact: true }).click()
}

/** Tabel Belanja dengan status, tanggal, dan harga. */
async function shopping(page: Page) {
  await register(page)
  const url = await createTable(page, "Belanja")
  await addColumn(page, "Angka", "Harga")
  for (const [name, price, status] of [
    ["Beras", "60", "Selesai"],
    ["Telur", "30", "Selesai"],
    ["Kopi", "10", "Belum"],
  ]) {
    await addRow(page, name)
    await fill(page, "Harga", name, price)
    await setStatus(page, name, status)
  }
  await setDate(page, "Beras", day(10))
  await setDate(page, "Telur", day(12))
  await expectSaved(page)
  return url
}

const configure = (page: Page) =>
  page.getByRole("button", { name: "Atur grafik" })

test("linimasa: geser, panjangkan, dan pasang tanggal", async ({ page }) => {
  await shopping(page)
  await page.getByRole("button", { name: "Tambah tampilan" }).click()
  await page.getByRole("menuitem", { name: "Linimasa" }).click()
  await page.getByRole("button", { name: "Bulan", exact: true }).click()

  const bar = page.locator('[data-bar="Beras"]')
  await expect(bar).toBeVisible()
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const width = (await bar.boundingBox())!.width
  const dragBy = async (target: typeof bar, count: number) => {
    const box = (await target.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 10, y)
    await page.mouse.move(x + width * count, y, { steps: 5 })
    await page.mouse.up()
    // Klik tepat setelah menarik diabaikan, supaya barisnya tidak terbuka.
    await page.waitForTimeout(150)
  }
  await dragBy(bar.locator('[data-edge="end"]'), 3)
  await expect(bar.getByRole("link")).toHaveAccessibleName(
    /^Beras, 10.13 .* \d{4}$/
  )
  await dragBy(bar, 2)
  await expect(bar.getByRole("link")).toHaveAccessibleName(/^Beras, 12.15 /)
  await dragBy(bar.locator('[data-edge="start"]'), 9)
  await expect(bar.getByRole("link")).toHaveAccessibleName(/^Beras, 15 /)

  // Baris tanpa tanggal dipasang dengan klik di harinya.
  const empty = page.getByRole("button", { name: "Pasang tanggal untuk Kopi" })
  const box = (await empty.boundingBox())!
  await empty.click({
    position: { x: (box.width / days) * 4.5, y: box.height / 2 },
  })
  await expect(
    page.locator('[data-bar="Kopi"]').getByRole("link")
  ).toHaveAccessibleName(/^Kopi, 5 /)

  // Yang di luar layar bisa dituju, dan baris baru masuk ke linimasa.
  await page.getByRole("button", { name: "Waktu berikutnya" }).click()
  await page
    .getByRole("button", { name: "Tampilkan Telur di linimasa" })
    .click()
  await expect(page.locator('[data-bar="Telur"]')).toBeVisible()
  await page.getByRole("button", { name: "Tambah baris di linimasa" }).click()
  await page.keyboard.type("Gula")
  await page.keyboard.press("Enter")
  await expect(page.locator('[data-bar="Gula"]')).toBeVisible()
  await expectSaved(page)

  await page.reload()
  await expect(
    page.getByRole("button", { name: "Bulan", exact: true })
  ).toHaveAttribute("aria-pressed", "true")
  await expect(bar.getByRole("link")).toHaveAccessibleName(/^Beras, 15 /)
  await bar.getByRole("link").click()
  await expect(titleBox(page)).toHaveValue("Beras")
})

test("grafik mengikuti isi dan pengaturannya", async ({ page }) => {
  await shopping(page)
  await page.getByRole("button", { name: "Tambah tampilan" }).click()
  await page.getByRole("menuitem", { name: "Grafik" }).click()
  const chart = page.getByRole("region", { name: "Jumlah baris per Status" })
  await expect(chart.getByRole("listitem")).toHaveText(["Belum1", "Selesai2"])

  await configure(page).click()
  await page.getByLabel("Yang dihitung").selectOption({ label: "Harga" })
  const total = page.getByRole("region", { name: "Total Harga per Status" })
  await expect(total.getByRole("listitem")).toHaveText(["Belum10", "Selesai90"])
  await page.getByRole("button", { name: "Lingkaran" }).click()
  await expect(total.getByRole("listitem")).toHaveText([
    "Belum1010%",
    "Selesai9090%",
  ])
  await page.getByRole("button", { name: "Garis" }).click()
  await page
    .getByLabel("Kelompokkan menurut")
    .selectOption({ label: "Tanggal" })
  await page.getByLabel("Per", { exact: true }).selectOption({ label: "hari" })
  await page.keyboard.press("Escape")
  await expect(page.getByText("1 baris tanpa Tanggal.")).toBeVisible()

  // Dibaca lewat papan ketik, dan sebagai tabel.
  const plot = page.getByRole("img", { name: /^Grafik Total Harga per hari/ })
  await plot.focus()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  await expect(page.getByRole("status").filter({ hasText: "60" })).toBeVisible()
  await page.getByRole("button", { name: "Lihat angkanya" }).click()
  await expect(page.getByRole("row")).toHaveCount(3)

  // Filter tampilan ikut berlaku.
  await configure(page).click()
  await page.getByRole("button", { name: "Angka", exact: true }).click()
  await page.getByLabel("Hitungannya").selectOption({ label: "Rata-rata" })
  await page.keyboard.press("Escape")
  const average = page.getByRole("region", { name: "Rata-rata Harga" })
  await expect(average).toContainText("33,3333")
  await page.getByRole("button", { name: "Telusuri isi tabel" }).click()
  await page.keyboard.type("beras")
  await expect(average).toContainText("60")
  await expectSaved(page)
  await page.reload()
  await expect(average).toContainText("33,3333")
})

test("halaman ringkasan menggabungkan grafik dan tabel", async ({ page }) => {
  const table = await shopping(page)
  await page.getByRole("button", { name: "Dari template" }).click()
  await page.getByRole("button", { name: /Halaman ringkasan/ }).click()
  await expect(titleBox(page)).toHaveValue("Ringkasan")
  const add = async (what: string) => {
    await page.getByRole("button", { name: "Tambah kartu" }).click()
    await page.getByLabel("Yang ditampilkan").selectOption({ label: what })
    await page.getByRole("button", { name: "Tambahkan" }).click()
  }
  const cards = editor(page).locator("ul.grid > li")
  await add("Grafik batang baru")
  await add("Angka baru")
  await add("Tampilan “Tabel”")
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(1)).toContainText("Jumlah baris")
  await expect(cards.nth(1)).toContainText("3")
  // Kartu grafik berdampingan, sedangkan tabelnya selebar halaman.
  const [a, b, c] = await Promise.all(
    [0, 1, 2].map(async (i) => (await cards.nth(i).boundingBox())!)
  )
  expect(a.y).toBe(b.y)
  expect(c.width).toBeGreaterThan(a.width * 1.8)

  // Isi tabel di kartunya bisa diubah, dan grafiknya langsung mengikuti.
  await setStatus(page, "Kopi", "Selesai")
  await expect(cards.nth(0).getByRole("listitem")).toHaveText(["Selesai3"])

  await page.getByRole("button", { name: "Menu kartu 2" }).click()
  await page.getByRole("menuitem", { name: "Geser ke depan" }).click()
  await expect(cards.nth(0).locator("h3")).toHaveText("Jumlah baris")
  await expectSaved(page)
  await page.reload()
  await expect(cards.nth(0).locator("h3")).toHaveText("Jumlah baris")

  // Tampilan yang dihapus dari tabelnya tidak merusak ringkasan.
  await page.goto(table)
  await page.getByRole("button", { name: "Angka", exact: true }).click()
  await page.getByRole("button", { name: "Angka", exact: true }).click()
  await page.getByRole("button", { name: "Hapus tampilan" }).click()
  await expectSaved(page)
  await sidebar(page).getByRole("link", { name: "Ringkasan" }).click()
  await expect(cards.nth(0)).toContainText("Tampilan ini sudah dihapus")
  await page.getByRole("button", { name: "Menu kartu 1" }).click()
  await page.getByRole("menuitem", { name: "Hapus kartu" }).click()
  await expect(cards).toHaveCount(2)
})

test("blok ringkasan ikut saat halamannya diduplikat", async ({ page }) => {
  await register(page)
  await createPage(page, "Proyek")
  await editor(page).locator("p").last().click()
  await page.keyboard.type("/tabel data")
  await page.getByRole("option", { name: /^Tabel data/ }).click()
  await page
    .getByRole("combobox", { name: "Cari atau buat tabel" })
    .fill("Tugas")
  await page.getByRole("option", { name: /^Buat tabel/ }).click()
  await expect(page.getByRole("region", { name: "Tabel Tugas" })).toContainText(
    "0 baris"
  )
  await editor(page).locator("p").last().click()
  // Editor memasang kursornya sesaat setelah diklik.
  await page.waitForTimeout(150)
  await page.keyboard.type("/ringkasan")
  await page.getByRole("option", { name: /^Ringkasan/ }).click()
  await page.getByRole("button", { name: "Tambah kartu" }).click()
  await page
    .getByLabel("Yang ditampilkan")
    .selectOption({ label: "Angka baru" })
  await page.getByRole("button", { name: "Tambahkan" }).click()
  await expectSaved(page)
  await page.getByRole("button", { name: "Menu halaman" }).click()
  await page.getByRole("menuitem", { name: "Duplikat" }).click()
  await expect(titleBox(page)).toHaveValue("Proyek (salinan)")

  // Baris baru di salinannya hanya dihitung di salinannya.
  const number = page.getByRole("region", { name: "Jumlah baris" })
  await expect(number).toContainText("0")
  await page.getByRole("button", { name: "Baris baru" }).click()
  await expect(number).toContainText("1")
  await expectSaved(page)
  await sidebar(page).getByRole("link", { name: "Proyek", exact: true }).click()
  await expect(titleBox(page)).toHaveValue("Proyek")
  await expect(number).toContainText("0")
})
