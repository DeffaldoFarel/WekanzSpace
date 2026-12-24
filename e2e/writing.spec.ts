import fs from "node:fs"
import { expect, test, type Page } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import {
  PNG,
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

const cover = (page: Page) => page.getByTestId("cover")
const link = (page: Page, name: string) =>
  sidebar(page).getByRole("link", { name, exact: true })

async function pageMenu(page: Page, item: string) {
  await page.getByRole("button", { name: "Menu halaman" }).click()
  await page.getByRole("menuitem", { name: item }).click()
}

/** Pilih blok lewat menu "/" di baris yang sedang ditulis. */
async function slash(page: Page, query: string, option: RegExp) {
  await page.keyboard.type(`/${query}`)
  await page.getByRole("option", { name: option }).first().click()
}

async function setIcon(page: Page, query: string, emoji: string) {
  await titleBox(page).hover()
  await page.getByRole("button", { name: "Tambah ikon" }).click()
  await page.getByLabel("Cari emoji").fill(query)
  await page.getByRole("button", { name: emoji, exact: true }).click()
  await expect(
    page.getByRole("button", { name: `Ganti ikon ${emoji}` })
  ).toBeVisible()
}

async function uploadCover(page: Page) {
  await titleBox(page).hover()
  await page.getByRole("button", { name: "Tambah sampul" }).click()
  await page
    .getByLabel("Gambar sampul")
    .setInputFiles({ name: "laut.png", mimeType: "image/png", buffer: PNG })
  await expect(cover(page).locator("img")).toBeVisible()
}

test("ikon dan sampul: pasang, ganti, hapus, dan urungkan", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Rumah")
  await setIcon(page, "rumah", "🏠")
  await expect(link(page, "Rumah")).toContainText("🏠")

  await titleBox(page).hover()
  await page.getByRole("button", { name: "Tambah sampul" }).click()
  await page.getByRole("button", { name: "Sampul Senja" }).click()
  await expect(cover(page)).toBeVisible()
  await page.reload()
  await expect(cover(page).locator("span").first()).toHaveCSS(
    "background-image",
    /gradient/
  )
  await expect(link(page, "Rumah")).toContainText("🏠")

  await cover(page).hover()
  await page.getByRole("button", { name: "Hapus sampul" }).click()
  await expect(cover(page)).toHaveCount(0)
  await page.getByRole("button", { name: "Urungkan" }).click()
  await expect(cover(page)).toBeVisible()

  await page.getByRole("button", { name: "Ganti ikon 🏠" }).click()
  await page.getByRole("button", { name: "Hapus ikon" }).click()
  await expect(link(page, "Rumah")).not.toContainText("🏠")
})

test("menambah ikon tidak mengembalikan judul yang sedang diketik", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Lama")
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route("**/collections/pages/records/*", async (route) => {
    if (route.request().postData()?.includes('"title"')) await held
    await route.continue()
  })
  await titleBox(page).fill("Baru")
  await setIcon(page, "buku", "📕")
  await page.waitForTimeout(300)
  await expect(titleBox(page)).toHaveValue("Baru")
  await expect(link(page, "Baru")).toBeVisible()
  release()
  await expectSaved(page)
  await page.reload()
  await expect(titleBox(page)).toHaveValue("Baru")
})

test("duplikat punya salinan sampulnya sendiri", async ({ page }) => {
  await register(page)
  await createPage(page, "Asli")
  await uploadCover(page)
  await setIcon(page, "pantai", "🏖️")
  await pageMenu(page, "Duplikat")
  await expect(titleBox(page)).toHaveValue("Asli (salinan)")

  // File sampul asli ikut hilang bersama halamannya.
  await link(page, "Asli").hover()
  await page.getByRole("button", { name: "Menu Asli", exact: true }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()
  await page.getByRole("link", { name: "Sampah" }).click()
  await page.getByRole("button", { name: "Hapus permanen" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Hapus permanen" })
    .click()
  await expect(page.getByText("Sampah kosong.")).toBeVisible()
  await link(page, "Asli (salinan)").click()
  await page.reload()
  await expect(cover(page).locator("img")).toBeVisible()
  await expect(page.getByRole("button", { name: /Ganti ikon/ })).toHaveText(
    "🏖️"
  )
})

test("template bawaan mengisi tanggal hari ini", async ({ page }) => {
  await register(page)
  await page.getByRole("button", { name: "Dari template" }).click()
  await page.getByRole("button", { name: /Jurnal harian/ }).click()
  const date = new Intl.DateTimeFormat("id-ID", { dateStyle: "long" })
  await expect(titleBox(page)).toHaveValue(
    new RegExp(date.format(new Date()) + "$")
  )
  await expect(editor(page)).toContainText("Satu hal terpenting hari ini")
  await expect(editor(page)).toContainText("Yang disyukuri")
  await expect(editor(page)).not.toContainText("{")
  // Halaman dari template langsung bisa ditulisi dan tersimpan.
  await editor(page).getByText("Satu hal terpenting").click()
  await page.keyboard.press("End")
  await page.keyboard.type("istirahat")
  await expectSaved(page)
  await page.reload()
  await expect(editor(page)).toContainText("istirahat")
})

test("template sendiri membawa sub-halaman dan masuk ke halaman tujuan", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Laporan {tanggal}", "Ditulis hari {hari}")
  await link(page, "Laporan {tanggal}").hover()
  await page
    .getByRole("button", { name: "Tambah sub-halaman di Laporan {tanggal}" })
    .click()
  await expect(titleBox(page)).toHaveValue("")
  await titleBox(page).fill("Lampiran")
  await expectSaved(page)
  await link(page, "Laporan {tanggal}").click()
  await pageMenu(page, "Jadikan template")
  await expect(page.getByRole("banner").getByText("Template")).toBeVisible()

  await createPage(page, "Arsip")
  await link(page, "Arsip").hover()
  await page.getByRole("button", { name: "Menu Arsip" }).click()
  await page.getByRole("menuitem", { name: "Tambah dari template" }).click()
  await page
    .getByRole("region", { name: "Template saya" })
    .getByRole("button", { name: /Laporan/ })
    .click()
  await expect(titleBox(page)).toHaveValue(/^Laporan \d+ \w+ \d{4}$/)
  await expect(editor(page)).toContainText(
    /Ditulis hari (Sen|Sel|Rab|Kam|Jum|Sab|Min)/
  )
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Arsip" })
  ).toBeVisible()
  // Salinannya halaman biasa, sedangkan templatenya tidak berubah.
  await expect(page.getByRole("banner").getByText("Template")).toHaveCount(0)
  await expect(link(page, "Laporan {tanggal}")).toBeVisible()
  await expect(link(page, "Lampiran")).toHaveCount(1)
})

test("sorotan: isi di dalam kotak, ganti ikon, dan keluar dengan Enter", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Catatan")
  await titleBox(page).press("Enter")
  await slash(page, "sorotan", /Sorotan/)
  await page.keyboard.type("Penting")
  await page.keyboard.press("Enter")
  await page.keyboard.type("baris kedua")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Enter")
  await page.keyboard.type("di luar kotak")
  const box = editor(page).locator(".callout")
  await expect(box).toContainText("Penting")
  await expect(box).toContainText("baris kedua")
  await expect(box).not.toContainText("di luar kotak")

  await page.getByRole("button", { name: /Ganti ikon sorotan/ }).click()
  await page.getByLabel("Cari emoji").fill("peringatan")
  await page.keyboard.press("Enter")
  await expect(box).toContainText("⚠️")
  await expectSaved(page)
  await page.reload()
  await expect(box).toContainText("⚠️")
  await expect(box).toContainText("baris kedua")
  await expect(editor(page)).toContainText("di luar kotak")
})

test("daftar isi mengikuti judul dan menggulir ke sana", async ({ page }) => {
  await register(page)
  await createPage(page, "Panduan")
  await titleBox(page).press("Enter")
  await slash(page, "daftar isi", /Daftar isi/)
  const toc = page.getByRole("navigation", { name: "Daftar isi" })
  await expect(toc).toContainText("muncul di sini")
  await editor(page).click({ position: { x: 200, y: 60 } })
  await page.keyboard.press("Control+End")
  await page.keyboard.type("# Awal")
  await page.keyboard.press("Enter")
  for (let i = 0; i < 30; i++) await page.keyboard.press("Enter")
  await page.keyboard.type("## Akhir")
  await expect(toc.getByRole("button")).toHaveText(["Awal", "Akhir"])
  await page.keyboard.type(" sekali")
  await expect(toc.getByRole("button")).toHaveText(["Awal", "Akhir sekali"])

  await toc.getByRole("button", { name: "Awal" }).click()
  const last = editor(page).getByRole("heading", { name: "Akhir sekali" })
  await expect(last).not.toBeInViewport()
  await toc.getByRole("button", { name: "Akhir sekali" }).click()
  await expect(last).toBeInViewport()
  await expectSaved(page)
})

test("tabel di tengah tulisan: buat, isi, dan tetap sama dengan tabelnya", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Beranda", "Sebelum tabel")
  await page.keyboard.press("Enter")
  await slash(page, "tabel data", /Tabel data/)
  // Kursor langsung di kotak nama.
  await page.keyboard.type("Tugas")
  await page.keyboard.press("Enter")
  const block = editor(page).getByRole("region", { name: "Tabel Tugas" })
  await expect(block).toBeVisible()
  await addRow(page, "Bayar listrik")
  await expect(titleBox(page)).toHaveValue("Beranda")
  // Tombol di dalam tabel tidak boleh menghapus atau mengubah tulisan.
  await cell(page, "Nama", "Bayar listrik").focus()
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Delete")
  await page.keyboard.type("x")
  await expect(block).toBeVisible()
  await expect(editor(page)).toContainText("Sebelum tabel")
  await expectSaved(page)

  await page.reload()
  await expect(cell(page, "Nama", "Bayar listrik")).toBeVisible()
  // Tabelnya menjadi sub-halaman, jadi tidak hilang bila bloknya dihapus.
  await page.getByRole("button", { name: "Buka Beranda", exact: true }).click()
  await expect(link(page, "Tugas")).toBeVisible()
  // Layar penuh dibuka lewat toolbarnya, dengan tampilan yang sama.
  await block.getByRole("button", { name: "Tambah tampilan" }).click()
  await page.getByRole("menuitem", { name: "Daftar" }).click()
  await expectSaved(page)
  await block.getByRole("link", { name: "Buka layar penuh" }).click()
  await expect(titleBox(page)).toHaveValue("Tugas")
  await expect(page.getByRole("button", { name: "Daftar" })).toBeVisible()
  await expect(page.getByRole("table")).toHaveCount(0)
  await expect(
    page.getByRole("link", { name: "Buka layar penuh" })
  ).toHaveCount(0)
})

test("kanban dan kalender dari tabel yang ada; pilihannya diingat halaman", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Tugas")
  await addRow(page, "Rapat")
  await createPage(page, "Beranda")
  await titleBox(page).press("Enter")
  await slash(page, "kanban", /Kanban/)
  await page.keyboard.type("tug")
  await page.getByRole("option", { name: "Tugas", exact: true }).click()
  const block = editor(page).getByRole("region", { name: "Tabel Tugas" })
  const group = (name: string) =>
    block.getByRole("region", { name, exact: true })
  await expect(group("Tanpa Status")).toContainText("Rapat")

  // Menarik kartu berjalan di dalam editor.
  const from = (await group("Tanpa Status").getByText("Rapat").boundingBox())!
  const to = (await group("Dikerjakan").boundingBox())!
  await page.mouse.move(from.x + 10, from.y + 8)
  await page.mouse.down()
  await page.mouse.move(from.x + 20, from.y + 16)
  await page.mouse.move(to.x + 60, to.y + 40, { steps: 8 })
  await page.waitForTimeout(150)
  await page.mouse.up()
  await expect(group("Dikerjakan")).toContainText("Rapat")
  await expectSaved(page)

  await block.getByRole("button", { name: "Tabel", exact: true }).click()
  await fill(page, "Tanggal", "Rapat", "2026-12-24")
  await expectSaved(page)
  await page.evaluate(() => localStorage.removeItem("ws-expanded"))
  await page.reload()
  await expect(cell(page, "Nama", "Rapat")).toBeVisible()
})

test("tabel yang ditampilkan: duplikat, ekspor, sampah, dan salin-tempel", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await register(page)
  await createPage(page, "Beranda")
  await titleBox(page).press("Enter")
  await slash(page, "tabel data", /Tabel data/)
  await page.keyboard.type("Tugas")
  await page.keyboard.press("Enter")
  await addRow(page, "Satu")
  await expectSaved(page)

  await pageMenu(page, "Duplikat")
  await expect(titleBox(page)).toHaveValue("Beranda (salinan)")
  await fill(page, "Nama", "Satu", "Milik salinan")
  await expectSaved(page)
  await link(page, "Beranda").click()
  await expect(cell(page, "Nama", "Satu")).toBeVisible()

  const download = page.waitForEvent("download")
  await pageMenu(page, "Ekspor")
  const zip = unzipSync(
    new Uint8Array(fs.readFileSync(await (await download).path()))
  )
  expect(strFromU8(zip["Beranda.md"])).toContain("[Tugas](Beranda/Tugas.csv)")
  expect(strFromU8(zip["Beranda/Tugas.csv"])).toContain("Satu")

  await titleBox(page).press("Enter")
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Control+c")
  await createPage(page, "Tempelan")
  await titleBox(page).press("Enter")
  await page.keyboard.press("Control+v")
  await expect(editor(page).getByRole("region").first()).toBeVisible()
  await expectSaved(page)

  await link(page, "Beranda").click()
  await page.getByRole("button", { name: "Buka Beranda", exact: true }).click()
  await link(page, "Tugas").hover()
  await page.getByRole("button", { name: "Menu Tugas" }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()
  await expect(editor(page)).toContainText("ada di sampah")
  expect(errors).toEqual([])
})

test("tabel tidak terhapus oleh Backspace, tetapi bisa lewat menu blok", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Beranda")
  await titleBox(page).press("Enter")
  await slash(page, "tabel data", /Tabel data/)
  await page.keyboard.type("Tugas")
  await page.keyboard.press("Enter")
  await addRow(page, "Satu")
  const block = editor(page).getByRole("region", { name: "Tabel Tugas" })
  await editor(page).locator(".bn-block-outer").last().click()
  await page.keyboard.type("ab")
  for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace")
  await expect(block).toBeVisible()
  // Baris kosong setelah tabel tetap bisa dihapus bila ada baris lain.
  await page.keyboard.type("x")
  await page.keyboard.press("Enter")
  await page.keyboard.type("y")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Backspace")
  await expect(editor(page).getByText("y", { exact: true })).toBeVisible()
  await expect(block).toBeVisible()
  await expectSaved(page)

  await page.reload()
  await expect(cell(page, "Nama", "Satu")).toBeVisible()

  // Blok bisa dihapus lewat menunya; tabelnya sendiri tetap ada.
  await block.getByText("Tugas", { exact: true }).hover()
  await page.getByRole("button", { name: "Buka menu blok" }).click()
  await page.getByRole("menuitem", { name: "Hapus" }).click()
  await expect(block).toHaveCount(0)
  await expectSaved(page)
  await page.getByRole("button", { name: "Buka Beranda", exact: true }).click()
  await expect(link(page, "Tugas")).toBeVisible()
})

test("teks yang dipilih bisa diubah menjadi sorotan", async ({ page }) => {
  await register(page)
  await createPage(page, "Catatan", "Ingat ini")
  await page.keyboard.press("Shift+Home")
  await page.locator(".bn-formatting-toolbar").getByRole("combobox").click()
  await page.getByRole("option", { name: "Sorotan" }).click()
  await expect(editor(page).locator(".callout")).toContainText("Ingat ini")
  await expectSaved(page)
})

test("Delete di atas tabel tidak menghapusnya; di sampah hanya bisa dilihat", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Beranda", "atas")
  await page.keyboard.press("Enter")
  await slash(page, "tabel data", /Tabel data/)
  await page.keyboard.type("Tugas")
  await page.keyboard.press("Enter")
  await addRow(page, "Satu")
  const block = editor(page).getByRole("region", { name: "Tabel Tugas" })
  await editor(page).getByText("atas", { exact: true }).click()
  await page.keyboard.press("End")
  await page.keyboard.press("Delete")
  await page.keyboard.press("Delete")
  await expect(block).toBeVisible()
  await expect(editor(page)).toContainText("atas")
  await expectSaved(page)

  const url = page.url()
  await link(page, "Beranda").hover()
  await page.getByRole("button", { name: "Menu Beranda" }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()
  await page.goto(url)
  await expect(page.getByText("Halaman ini ada di sampah.")).toBeVisible()
  await expect(editor(page)).toContainText("ada di sampah")
  await expect(page.getByRole("button", { name: "Tambah ikon" })).toHaveCount(0)
})
