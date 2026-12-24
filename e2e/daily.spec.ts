import fs from "node:fs"
import { expect, test, type Page } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import {
  PASSWORD,
  PNG,
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  register,
  sidebar,
  titleBox,
  uploadImage,
} from "./helpers"

const link = (page: Page, name: string) =>
  sidebar(page).getByRole("link", { name, exact: true })
const favorites = (page: Page) =>
  page.getByRole("navigation", { name: "Favorit" })
const mention = (page: Page, name: string) =>
  editor(page).getByRole("link", { name, exact: true })

async function pageAction(page: Page, name: string) {
  await page.getByRole("button", { name: "Menu halaman" }).click()
  await page.getByRole("menuitem", { name }).click()
}

async function addSubPage(page: Page, parent: string, title: string) {
  await link(page, parent).hover()
  await page
    .getByRole("button", { name: `Tambah sub-halaman di ${parent}` })
    .click()
  await expect(titleBox(page)).toHaveValue("")
  await titleBox(page).fill(title)
  await expectSaved(page)
}

/** Tautkan ke `name` dari akhir isi halaman yang terbuka. */
async function writeMention(page: Page, name: string) {
  await editor(page).click()
  await page.keyboard.press("Control+End")
  await page.keyboard.type(` @${name}`)
  await page.getByRole("option", { name }).first().click()
  await expect(mention(page, name)).toBeVisible()
  await expectSaved(page)
}

async function download(page: Page, start: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent("download"), start()])
  const data = fs.readFileSync(await file.path())
  return { name: file.suggestedFilename(), data }
}
const unzip = (data: Buffer) => unzipSync(new Uint8Array(data))

test("tautan @: pilih, buka, ikut berganti nama, dan tautan balik", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await register(page)
  await createPage(page, "Proyek Alfa")
  await createPage(page, "Proyek Beta")
  await createPage(page, "Rapat", "Kirim ke budi@contoh.com lalu")
  // Alamat email tidak membuka daftar halaman.
  await expect(page.getByRole("listbox")).toHaveCount(0)

  await page.keyboard.type(" @proyek")
  await expect(page.getByRole("option")).toHaveCount(2)
  await page.keyboard.type(" alfa")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(mention(page, "Proyek Alfa")).toBeVisible()
  await expect(editor(page)).not.toContainText("@proyek")

  // Langsung dibuka, sebelum tautannya sempat tersimpan sendiri.
  await mention(page, "Proyek Alfa").click()
  await expect(titleBox(page)).toHaveValue("Proyek Alfa")
  const backlinks = page.getByRole("region", { name: "Ditautkan dari" })
  await expect(backlinks.getByRole("link")).toHaveText(["Rapat"])

  await titleBox(page).fill("Proyek Gama")
  await expectSaved(page)
  await backlinks.getByRole("link", { name: "Rapat" }).click()
  await page.reload()
  await expect(mention(page, "Proyek Gama")).toBeVisible()
  await expect(editor(page)).toContainText("budi@contoh.com")
  await expect(
    page.getByRole("region", { name: "Ditautkan dari" })
  ).toHaveCount(0)
  expect(errors).toEqual([])
})

test("tautan @ bertahan saat disalin, dan halaman yang hilang tidak merusak", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Tujuan")
  await createPage(page, "Sumber", "awal")
  await writeMention(page, "Tujuan")
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Control+c")
  await createPage(page, "Salin")
  await editor(page).click()
  await page.keyboard.press("Control+v")
  await expect(mention(page, "Tujuan")).toBeVisible()
  await expectSaved(page)

  await link(page, "Tujuan").hover()
  await page.getByRole("button", { name: "Menu Tujuan" }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()
  await page.getByRole("link", { name: "Sampah" }).click()
  await page.getByRole("button", { name: "Hapus permanen" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Hapus permanen" })
    .click()
  await expect(page.getByText("Sampah kosong")).toBeVisible()
  await link(page, "Sumber").click()
  await expect(editor(page)).toContainText("awal")
  await expect(editor(page)).toContainText("Halaman yang dihapus")
})

test("favorit tampil di atas, bertahan, dan hilang bersama halamannya", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Satu")
  await createPage(page, "Dua")
  await expect(favorites(page)).toHaveCount(0)
  await pageAction(page, "Tambah ke favorit")
  await link(page, "Satu").click()
  await expect(titleBox(page)).toHaveValue("Satu")
  await pageAction(page, "Tambah ke favorit")
  await expect(favorites(page).getByRole("link")).toHaveText(["Dua", "Satu"])
  await page.waitForLoadState("networkidle")
  await page.reload()
  await expect(favorites(page).getByRole("link")).toHaveText(["Dua", "Satu"])

  await pageAction(page, "Hapus dari favorit")
  await expect(favorites(page).getByRole("link")).toHaveText(["Dua"])
  await link(page, "Dua").hover()
  await page.getByRole("button", { name: "Menu Dua" }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()
  await expect(favorites(page)).toHaveCount(0)
})

test("duplikat membawa sub-halaman, tabel, file, dan tautannya sendiri", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Induk", "tulisan induk")
  await uploadImage(page)
  await addSubPage(page, "Induk", "Anak")
  await writeMention(page, "Induk")
  await link(page, "Induk").hover()
  await page.getByRole("button", { name: "Menu Induk" }).click()
  await page.getByRole("menuitem", { name: "Tambah tabel di dalam" }).click()
  await expect(titleBox(page)).toHaveValue("")
  await titleBox(page).fill("Tugas")
  await addRow(page, "Bayar listrik")
  await cell(page, "Status", "Bayar listrik").click()
  await page.getByRole("option", { name: "Selesai" }).click()
  await expectSaved(page)

  await link(page, "Induk").click()
  await expect(titleBox(page)).toHaveValue("Induk")
  await pageAction(page, "Duplikat")
  await expect(titleBox(page)).toHaveValue("Induk (salinan)")
  const copyUrl = page.url()
  await expect(link(page, "Induk (salinan)")).toHaveCount(1)

  // Yang asli dihapus permanen; salinannya harus tetap utuh.
  await link(page, "Induk").hover()
  await page.getByRole("button", { name: "Menu Induk", exact: true }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()
  await page.getByRole("link", { name: "Sampah" }).click()
  await page.getByRole("button", { name: "Hapus permanen" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Hapus permanen" })
    .click()
  await expect(page.getByText("Sampah kosong")).toBeVisible()

  await page.goto(copyUrl)
  await expect(editor(page)).toContainText("tulisan induk")
  await expect
    .poll(() =>
      editor(page)
        .locator("img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth)
    )
    .toBe(2)
  const expand = page.getByRole("button", { name: "Buka Induk (salinan)" })
  if (await expand.isVisible()) await expand.click()
  await link(page, "Tugas").click()
  await expect(cell(page, "Status", "Bayar listrik")).toContainText("Selesai")
  await link(page, "Anak").click()
  await mention(page, "Induk (salinan)").click()
  await expect(page).toHaveURL(copyUrl)
})

test("ekspor satu halaman menjadi satu file Markdown", async ({ page }) => {
  await register(page)
  await createPage(page, "Resep: nasi", "Bumbu halus")
  await page.keyboard.press("Enter")
  await page.keyboard.type("- bawang")
  const { name, data } = await download(page, () => pageAction(page, "Ekspor"))
  expect(name).toBe("Resep nasi.md")
  expect(data.toString("utf8")).toMatch(
    /^# Resep: nasi\n\nBumbu halus\n\n[*-] +bawang\n$/
  )
})

test("ekspor semua: halaman, tabel, lampiran, dan tautan antar file", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Induk", "tulisan induk")
  await uploadImage(page)
  await addSubPage(page, "Induk", "Anak")
  await writeMention(page, "Induk")
  await createTable(page, "Tugas")
  await addRow(page, "Bayar, listrik")
  await expectSaved(page)
  await createPage(page, "Dibuang", "rahasia")
  await link(page, "Dibuang").hover()
  await page.getByRole("button", { name: "Menu Dibuang" }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()

  await page.getByRole("button", { name: "Menu akun" }).click()
  await page.getByRole("menuitem", { name: "Pengaturan" }).click()
  const { name, data } = await download(page, () =>
    page.getByRole("button", { name: "Ekspor semua" }).click()
  )
  expect(name).toMatch(/^WekanzSpace \d{4}-\d\d-\d\d\.zip$/)
  const files = unzip(data)
  expect(Object.keys(files).sort()).toEqual([
    "Induk.md",
    "Induk/Anak.md",
    "Induk/titik.png",
    "Tugas.csv",
  ])
  expect(Buffer.from(files["Induk/titik.png"])).toEqual(PNG)
  expect(strFromU8(files["Induk.md"])).toContain("](Induk/titik.png)")
  expect(strFromU8(files["Induk/Anak.md"])).toContain("[Induk](../Induk.md)")
  expect(strFromU8(files["Tugas.csv"])).toContain('"Bayar, listrik",,')
})

test("pengaturan: ganti nama dan kata sandi", async ({ page, browser }) => {
  const email = await register(page, "Budi")
  const other = await browser.newPage()
  const login = async (target: Page, password: string) => {
    await target.goto("/login")
    await target.getByLabel("Email").fill(email)
    await target.getByLabel("Kata sandi").fill(password)
    await target.getByRole("button", { name: "Masuk" }).click()
  }
  await login(other, PASSWORD)
  await expect(other.getByRole("button", { name: "Menu akun" })).toBeVisible()

  await page.goto("/settings")
  await page.getByLabel("Nama", { exact: true }).fill("Budi Santoso")
  await page.getByRole("button", { name: "Simpan nama" }).click()
  await expect(page.getByRole("button", { name: "Menu akun" })).toHaveText(
    "Budi Santoso"
  )

  const change = async (current: string, next: string) => {
    await page.getByLabel("Kata sandi sekarang").fill(current)
    await page.getByLabel("Kata sandi baru").fill(next)
    await page.getByRole("button", { name: "Ganti kata sandi" }).click()
  }
  await change("salah-sekali", "sandi-baru-456")
  await expect(page.getByRole("alert")).toHaveText(
    "Kata sandi sekarang tidak cocok."
  )
  await change(PASSWORD, "sandi-baru-456")
  await expect(page.getByText("Kata sandi diganti.")).toBeVisible()

  // Perangkat ini tetap masuk dan bisa menulis.
  await createPage(page, "Setelah ganti", "aman")
  await page.reload()
  await expect(editor(page)).toContainText("aman")

  await other.evaluate(() => localStorage.clear())
  await login(other, PASSWORD)
  await expect(other.getByRole("alert")).toHaveText(
    "Email atau kata sandi salah."
  )
  await login(other, "sandi-baru-456")
  await expect(link(other, "Setelah ganti")).toBeVisible()
  await other.close()
})

test("hapus akun butuh kata sandi dan menghapus semuanya", async ({ page }) => {
  const email = await register(page)
  await createPage(page, "Induk", "rahasia")
  await addSubPage(page, "Induk", "Anak")
  await createTable(page, "Tugas")
  await addRow(page, "Baris")
  await page.goto("/settings")
  await page.getByRole("button", { name: "Hapus akun" }).click()
  const dialog = page.getByRole("alertdialog")
  await dialog.getByLabel("Kata sandi").fill("salah-sekali")
  await dialog.getByRole("button", { name: "Hapus permanen" }).click()
  await expect(dialog.getByRole("alert")).toHaveText("Kata sandi salah.")
  // Kata sandi salah: belum ada yang dihapus. Dialog menutupi sidebar.
  await expect(
    page.getByRole("link", { name: "Tugas", includeHidden: true })
  ).toBeAttached()

  await dialog.getByLabel("Kata sandi").fill(PASSWORD)
  await dialog.getByRole("button", { name: "Hapus permanen" }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect(await page.evaluate(() => Object.keys(localStorage))).not.toContain(
    "wekanzspace_auth"
  )
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Kata sandi").fill(PASSWORD)
  await page.getByRole("button", { name: "Masuk" }).click()
  await expect(page.getByRole("alert")).toHaveText(
    "Email atau kata sandi salah."
  )
})

test("daftar halaman yang dimuat ulang tidak mengembalikan judul lama", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Lama")
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route("**/collections/pages/records/*", async (route) => {
    if (route.request().method() === "PATCH") await held
    await route.continue()
  })
  await titleBox(page).fill("Baru")
  // Kembali ke tab ini memuat ulang daftarnya sebelum judulnya tersimpan.
  const reloaded = page.waitForResponse(
    (r) => r.url().includes("/collections/pages/records?") && r.ok()
  )
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
  )
  await reloaded
  await page.waitForTimeout(200)
  await expect(link(page, "Baru")).toBeVisible()
  release()
  await expectSaved(page)
  await expect(link(page, "Baru")).toBeVisible()
})
