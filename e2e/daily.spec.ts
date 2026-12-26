import fs from "node:fs"
import { expect, type Page } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import {
  PASSWORD,
  PNG,
  addRow,
  cell,
  createPage,
  createTable,
  insertTable,
  editor,
  expectSaved,
  register,
  openPage,
  sidebar,
  titleBox,
  uploadImage,
  signIn,
  test,
} from "./helpers"

const link = (page: Page, name: string) =>
  sidebar(page).getByRole("link", { name, exact: true })
const favorites = (page: Page) =>
  page.getByRole("navigation", { name: "Favorites" })
const mention = (page: Page, name: string) =>
  editor(page).getByRole("link", { name, exact: true })

async function pageAction(page: Page, name: string) {
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name }).click()
}

async function addSubPage(page: Page, parent: string, title: string) {
  await link(page, parent).hover()
  await page.getByRole("button", { name: `Add sub-page to ${parent}` }).click()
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
  await signIn(page)
  await createPage(page, "Proyek Alfa")
  await createPage(page, "Proyek Beta")
  await createPage(page, "Rapat", "Kirim ke budi@contoh.com lalu")
  // Alamat email tidak membuka daftar halaman.
  await expect(page.getByRole("listbox")).toHaveCount(0)

  await page.keyboard.type(" @proyek")
  // Dua halaman yang cocok, dan tawaran membuat halaman baru.
  await expect(page.getByRole("option")).toHaveCount(3)
  await page.keyboard.type(" alfa")
  await expect(page.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(mention(page, "Proyek Alfa")).toBeVisible()
  await expect(editor(page)).not.toContainText("@proyek")

  // Langsung dibuka, sebelum tautannya sempat tersimpan sendiri.
  await mention(page, "Proyek Alfa").click()
  await expect(titleBox(page)).toHaveValue("Proyek Alfa")
  const backlinks = page.getByRole("region", { name: "Backlinks" })
  await expect(backlinks.getByRole("link")).toHaveText(["Rapat"])

  await titleBox(page).fill("Proyek Gama")
  await expectSaved(page)
  await backlinks.getByRole("link", { name: "Rapat" }).click()
  await page.reload()
  await expect(mention(page, "Proyek Gama")).toBeVisible()
  await expect(editor(page)).toContainText("budi@contoh.com")
  await expect(page.getByRole("region", { name: "Backlinks" })).toHaveCount(0)
  expect(errors).toEqual([])
})

test("tautan @ bertahan saat disalin, dan halaman yang hilang tidak merusak", async ({
  page,
}) => {
  await signIn(page)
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
  await page.getByRole("button", { name: "Tujuan menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await page.getByRole("link", { name: "Trash" }).click()
  await page.getByRole("button", { name: "Delete permanently" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete permanently" })
    .click()
  await expect(page.getByText("Trash is empty")).toBeVisible()
  await link(page, "Sumber").click()
  await expect(editor(page)).toContainText("awal")
  await expect(editor(page)).toContainText("Deleted page")
})

test("favorit tampil di atas, bertahan, dan hilang bersama halamannya", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Satu")
  await createPage(page, "Dua")
  await expect(favorites(page)).toHaveCount(0)
  // Dari bintang di kepala halaman, atau dari menunya.
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Add to Favorites" })
    .click()
  await link(page, "Satu").click()
  await expect(titleBox(page)).toHaveValue("Satu")
  await pageAction(page, "Add to Favorites")
  await expect(favorites(page).getByRole("link")).toHaveText(["Dua", "Satu"])
  await page.waitForLoadState("networkidle")
  await page.reload()
  await expect(favorites(page).getByRole("link")).toHaveText(["Dua", "Satu"])

  await pageAction(page, "Remove from Favorites")
  await expect(favorites(page).getByRole("link")).toHaveText(["Dua"])
  // Menu sebelumnya masih ada sebentar selama menutup.
  await expect(page.getByRole("menu")).toHaveCount(0)
  await link(page, "Dua").hover()
  await page.getByRole("button", { name: "Dua menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await expect(favorites(page)).toHaveCount(0)
})

test("halaman dipindah dari menunya, dan bisa diurungkan", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Tujuan")
  await createPage(page, "Induk")
  await addSubPage(page, "Induk", "Anak")
  await link(page, "Induk").click()
  await expect(titleBox(page)).toHaveValue("Induk")
  await pageAction(page, "Move to…")
  const picker = page.getByRole("dialog", { name: "Move page" })
  // Halamannya sendiri dan isinya bukan tujuan.
  await expect(picker.getByRole("option", { name: "Tujuan" })).toBeVisible()
  await expect(picker.getByRole("option", { name: "Anak" })).toHaveCount(0)
  await expect(picker.getByRole("option", { name: "Top level" })).toHaveCount(0)
  await page.keyboard.type("tuj")
  await page.keyboard.press("Enter")
  await expect(page.getByText("“Induk” moved to “Tujuan”.")).toBeVisible()
  const path = page.locator("header").getByRole("link", { name: "Tujuan" })
  await expect(path).toBeVisible()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(path).toHaveCount(0)

  await link(page, "Anak").click()
  await expect(titleBox(page)).toHaveValue("Anak")
  await pageAction(page, "Move to…")
  await picker.getByRole("option", { name: "Top level" }).click()
  await expect(
    page.locator("header").getByRole("link", { name: "Induk" })
  ).toHaveCount(0)
  await expectSaved(page)
})

test("nama halaman diganti langsung di sidebar", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Draf", "isi")
  await createPage(page, "Lain")
  const name = sidebar(page).getByRole("textbox", { name: "Page name" })

  // Klik ganda membuka halamannya sekaligus memilih namanya.
  await link(page, "Draf").dblclick()
  await expect(name).toBeFocused()
  await page.keyboard.type("Catatan")
  await page.keyboard.press("Enter")
  await expect(link(page, "Catatan")).toBeFocused()
  await expect(titleBox(page)).toHaveValue("Catatan")

  // Esc membatalkan, dan nama kosong tidak dipakai.
  await page.keyboard.press("F2")
  await page.keyboard.type("Salah")
  await page.keyboard.press("Escape")
  await expect(link(page, "Catatan")).toBeFocused()
  await page.keyboard.press("F2")
  await page.keyboard.press("Delete")
  await page.keyboard.press("Enter")
  await expect(link(page, "Catatan")).toBeVisible()

  // Dari menunya, tanpa membuka halamannya; klik di luar menyimpan.
  await link(page, "Lain").hover()
  await page.getByRole("button", { name: "Lain menu" }).click()
  await page.getByRole("menuitem", { name: "Rename" }).click()
  await expect(name).toBeFocused()
  await page.waitForTimeout(400)
  await expect(name).toBeFocused()
  await page.keyboard.type("Arsip")
  await titleBox(page).click()
  await expect(link(page, "Arsip")).toBeVisible()
  await expect(titleBox(page)).toHaveValue("Catatan")
  await expectSaved(page)
  await page.reload()
  await expect(sidebar(page).getByRole("link")).toHaveText(["Catatan", "Arsip"])

  // Yang dikunci tidak bisa diganti.
  await pageAction(page, "Lock page")
  await link(page, "Catatan").dblclick()
  await expect(name).toHaveCount(0)
})

test("duplikat membawa sub-halaman, tabel, file, dan tautannya sendiri", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Induk", "tulisan induk")
  await uploadImage(page)
  await addSubPage(page, "Induk", "Anak")
  await writeMention(page, "Induk")
  await link(page, "Induk").click()
  await expect(editor(page)).toContainText("tulisan induk")
  await insertTable(page, "Tugas")
  await addRow(page, "Bayar listrik")
  await cell(page, "Status", "Bayar listrik").dblclick()
  await page.getByRole("option", { name: "Done" }).click()
  await expectSaved(page)

  await link(page, "Induk").click()
  await expect(titleBox(page)).toHaveValue("Induk")
  await pageAction(page, "Duplicate")
  await expect(titleBox(page)).toHaveValue("Induk (copy)")
  const copyUrl = page.url()
  await expect(link(page, "Induk (copy)")).toHaveCount(1)

  // Yang asli dihapus permanen; salinannya harus tetap utuh.
  await link(page, "Induk").hover()
  await page.getByRole("button", { name: "Induk menu", exact: true }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await page.getByRole("link", { name: "Trash" }).click()
  await page.getByRole("button", { name: "Delete permanently" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete permanently" })
    .click()
  await expect(page.getByText("Trash is empty")).toBeVisible()

  await page.goto(copyUrl)
  await expect(editor(page)).toContainText("tulisan induk")
  await expect
    .poll(() =>
      editor(page)
        .locator("img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth)
    )
    .toBe(2)
  await openPage(page, "Tugas")
  await expect(cell(page, "Status", "Bayar listrik")).toContainText("Done")
  await openPage(page, "Anak")
  await mention(page, "Induk (copy)").click()
  await expect(page).toHaveURL(copyUrl)
})

test("ekspor satu halaman menjadi satu file Markdown", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Resep: nasi", "Bumbu halus")
  await page.keyboard.press("Enter")
  await page.keyboard.type("- bawang")
  const { name, data } = await download(page, () => pageAction(page, "Export"))
  expect(name).toBe("Resep nasi.md")
  expect(data.toString("utf8")).toMatch(
    /^# Resep: nasi\n\nBumbu halus\n\n[*-] +bawang\n$/
  )
})

test("ekspor semua: halaman, tabel, lampiran, dan tautan antar file", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Induk", "tulisan induk")
  await uploadImage(page)
  await addSubPage(page, "Induk", "Anak")
  await writeMention(page, "Induk")
  await createTable(page, "Tugas")
  await addRow(page, "Bayar, listrik")
  await expectSaved(page)
  await createPage(page, "Dibuang", "rahasia")
  await link(page, "Dibuang").hover()
  await page.getByRole("button", { name: "Dibuang menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()

  await page.getByRole("button", { name: "Account menu" }).click()
  await page.getByRole("menuitem", { name: "Settings" }).click()
  const { name, data } = await download(page, () =>
    page.getByRole("button", { name: "Export all", exact: true }).click()
  )
  expect(name).toMatch(/^WekanzSpace \d{4}-\d\d-\d\d\.zip$/)
  const files = unzip(data)
  expect(Object.keys(files).sort()).toEqual([
    "Induk.md",
    "Induk/Anak.md",
    "Induk/titik.png",
    "Rumah.md",
    "Rumah/Tugas.csv",
  ])
  expect(Buffer.from(files["Induk/titik.png"])).toEqual(PNG)
  expect(strFromU8(files["Induk.md"])).toContain("](Induk/titik.png)")
  expect(strFromU8(files["Induk/Anak.md"])).toContain("[Induk](../Induk.md)")
  expect(strFromU8(files["Rumah/Tugas.csv"])).toContain('"Bayar, listrik",,')
})

test("pengaturan: ganti nama dan kata sandi", async ({ page, browser }) => {
  const email = await register(page, "Budi")
  const other = await browser.newPage()
  const login = async (target: Page, password: string) => {
    await target.goto("/login")
    await target.getByLabel("Email").fill(email)
    await target.getByLabel("Password", { exact: true }).fill(password)
    await target.getByRole("button", { name: "Log in" }).click()
  }
  await login(other, PASSWORD)
  await expect(
    other.getByRole("button", { name: "Account menu" })
  ).toBeVisible()

  await page.goto("/settings")
  const saveName = page.getByRole("button", { name: "Save name" })
  await expect(saveName).toBeDisabled()
  await page.getByLabel("Name", { exact: true }).fill("Budi Santoso")
  await saveName.click()
  await expect(page.getByText("Name updated.")).toBeVisible()

  // Settings tanpa sidebar; tombolnya kembali ke halaman.
  const menu = page.getByRole("button", { name: "Account menu" })
  await expect(menu).toHaveCount(0)
  await page.getByRole("link", { name: "Back to Space" }).click()
  await expect(menu).toHaveText("Budi Santoso")
  await page.goto("/settings")

  const open = page.getByRole("button", { name: "Change password…" })
  await expect(page.getByLabel("Current password")).toHaveCount(0)
  await open.click()
  const change = async (current: string, next: string) => {
    await page.getByLabel("Current password").fill(current)
    await page.getByLabel("New password").fill(next)
    await page.getByRole("button", { name: "Change password" }).click()
  }
  await change("salah-sekali", "sandi-baru-456")
  await expect(
    page.getByRole("region", { name: "Password" }).getByRole("alert")
  ).toHaveText("Your current password is incorrect.")
  await change(PASSWORD, "sandi-baru-456")
  await expect(page.getByText("Password changed.")).toBeVisible()
  await expect(open).toBeVisible()

  // Daftar di kiri membawa ke bagiannya dan menandainya.
  const section = page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Delete account" })
  await section.click()
  await expect(section).toHaveAttribute("aria-current", "true")

  // Perangkat ini tetap masuk dan bisa menulis.
  await page.getByRole("link", { name: "Back to Space" }).click()
  await createPage(page, "Setelah ganti", "aman")
  await page.reload()
  await expect(editor(page)).toContainText("aman")

  await other.evaluate(() => localStorage.clear())
  await login(other, PASSWORD)
  await expect(other.getByRole("alert")).toHaveText(
    "Incorrect email or password."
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
  await addRow(page, "Row")
  await page.goto("/settings")
  await page
    .getByRole("region", { name: "Delete account" })
    .getByRole("button", { name: "Delete account" })
    .click()
  const dialog = page.getByRole("alertdialog")
  await dialog.getByLabel("Password", { exact: true }).fill("salah-sekali")
  await dialog.getByRole("button", { name: "Delete permanently" }).click()
  await expect(dialog.getByRole("alert")).toHaveText("Incorrect password.")
  // Kata sandi salah: belum ada yang dihapus.
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await page.getByRole("link", { name: "Back to Space" }).click()
  await expect(link(page, "Induk")).toBeVisible()
  await page.goto("/settings")
  await page
    .getByRole("region", { name: "Delete account" })
    .getByRole("button", { name: "Delete account" })
    .click()

  await dialog.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await dialog.getByRole("button", { name: "Delete permanently" }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect(await page.evaluate(() => Object.keys(localStorage))).not.toContain(
    "wekanzspace_auth"
  )
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByRole("button", { name: "Log in" }).click()
  await expect(page.getByRole("alert")).toHaveText(
    "Incorrect email or password."
  )
})

test("daftar halaman yang dimuat ulang tidak mengembalikan judul lama", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Lama")
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route("**/collections/pages/records/*", async (route) => {
    if (route.request().method() === "PATCH") await held
    await route.fallback()
  })
  await titleBox(page).fill("New")
  // Kembali ke tab ini memuat ulang daftarnya sebelum judulnya tersimpan.
  const reloaded = page.waitForResponse(
    (r) => r.url().includes("/collections/pages/records?") && r.ok()
  )
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
  )
  await reloaded
  await page.waitForTimeout(200)
  await expect(link(page, "New")).toBeVisible()
  release()
  await expectSaved(page)
  await expect(link(page, "New")).toBeVisible()
})

test("daftar yang dimuat ulang tidak menghilangkan halaman dan tabel baru", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Rumah")
  let release = () => {}
  let held = 0
  const gate = new Promise<void>((resolve) => (release = resolve))
  await page.route(
    /collections\/(pages|databases)\/records\?/,
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback()
      // Daftarnya sudah dibaca server, tetapi baru sampai setelah yang baru ada.
      const response = await route.fetch()
      held++
      await gate
      await route.fulfill({ response }).catch(() => {})
    }
  )
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
  )
  await expect.poll(() => held).toBe(2)

  const table = page.getByRole("region", { name: "Table Untitled" })
  await titleBox(page).press("Enter")
  await page.keyboard.type("/table view")
  await page.getByRole("option", { name: /^Table view/ }).click()
  await expect(table).toBeVisible()
  await page.getByRole("button", { name: "New page" }).click()
  await expect(titleBox(page)).toHaveValue("")
  await expect(link(page, "Untitled")).toBeVisible()

  release()
  await page.waitForTimeout(500)
  await expect(titleBox(page)).toHaveValue("")
  await expect(link(page, "Untitled")).toBeVisible()
  await link(page, "Rumah").click()
  await expect(table).toBeVisible()
})
