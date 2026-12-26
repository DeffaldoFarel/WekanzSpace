import fs from "node:fs"
import { expect, type Page } from "@playwright/test"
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
  nameTable,
  sidebar,
  titleBox,
  signIn,
  test,
} from "./helpers"

const cover = (page: Page) => page.getByTestId("cover")
const link = (page: Page, name: string) =>
  sidebar(page).getByRole("link", { name, exact: true })

async function pageMenu(page: Page, item: string) {
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: item }).click()
}

/** Pilih blok lewat menu "/" di baris yang sedang ditulis. */
async function slash(page: Page, query: string, option: RegExp) {
  await page.keyboard.type(`/${query}`)
  await page.getByRole("option", { name: option }).first().click()
}

async function setIcon(page: Page, query: string, emoji: string) {
  await titleBox(page).hover()
  await page.getByRole("button", { name: "Add icon" }).click()
  await page.getByLabel("Search emoji").fill(query)
  await page.getByRole("button", { name: emoji, exact: true }).click()
  await expect(
    page.getByRole("button", { name: `Change icon ${emoji}` })
  ).toBeVisible()
}

async function uploadCover(page: Page) {
  await titleBox(page).hover()
  await page.getByRole("button", { name: "Add cover" }).click()
  await page
    .getByLabel("Cover image")
    .setInputFiles({ name: "laut.png", mimeType: "image/png", buffer: PNG })
  await expect(cover(page).locator("img")).toBeVisible()
}

test("ikon dan sampul: pasang, ganti, hapus, dan urungkan", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Rumah")
  await setIcon(page, "house", "🏠")
  await expect(link(page, "Rumah")).toContainText("🏠")

  await titleBox(page).hover()
  await page.getByRole("button", { name: "Add cover" }).click()
  await page.getByRole("button", { name: "Dusk cover" }).click()
  await expect(cover(page)).toBeVisible()
  await page.reload()
  await expect(cover(page).locator("span").first()).toHaveCSS(
    "background-image",
    /gradient/
  )
  await expect(link(page, "Rumah")).toContainText("🏠")

  await cover(page).hover()
  await page.getByRole("button", { name: "Change cover" }).click()
  await page.getByRole("button", { name: "Remove cover" }).click()
  await expect(cover(page)).toHaveCount(0)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(cover(page)).toBeVisible()

  await page.getByRole("button", { name: "Change icon 🏠" }).click()
  await page.getByRole("button", { name: "Remove icon" }).click()
  await expect(link(page, "Rumah")).not.toContainText("🏠")
})

test("menambah ikon tidak mengembalikan judul yang sedang diketik", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Lama")
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route("**/collections/pages/records/*", async (route) => {
    if (route.request().postData()?.includes('"title"')) await held
    await route.fallback()
  })
  await titleBox(page).fill("New")
  await setIcon(page, "book", "📕")
  await page.waitForTimeout(300)
  await expect(titleBox(page)).toHaveValue("New")
  await expect(link(page, "New")).toBeVisible()
  release()
  await expectSaved(page)
  await page.reload()
  await expect(titleBox(page)).toHaveValue("New")
})

test("duplikat punya salinan sampulnya sendiri", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Asli")
  await uploadCover(page)
  await setIcon(page, "beach", "🏖️")
  await pageMenu(page, "Duplicate")
  await expect(titleBox(page)).toHaveValue("Asli (copy)")

  // File sampul asli ikut hilang bersama halamannya.
  await link(page, "Asli").hover()
  await page.getByRole("button", { name: "Asli menu", exact: true }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await page.getByRole("link", { name: "Trash" }).click()
  await page.getByRole("button", { name: "Delete permanently" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete permanently" })
    .click()
  await expect(page.getByText("Trash is empty.")).toBeVisible()
  await link(page, "Asli (copy)").click()
  await page.reload()
  await expect(cover(page).locator("img")).toBeVisible()
  await expect(page.getByRole("button", { name: /Change icon/ })).toHaveText(
    "🏖️"
  )
})

test("template bawaan mengisi tanggal hari ini", async ({ page }) => {
  await signIn(page)
  await page.getByRole("button", { name: "Templates", exact: true }).click()
  await page.getByRole("button", { name: /Daily journal/ }).click()
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "long" })
  await expect(titleBox(page)).toHaveValue(
    new RegExp(date.format(new Date()) + "$")
  )
  await expect(editor(page)).toContainText("The one most important thing today")
  await expect(editor(page)).toContainText("Grateful for")
  await expect(editor(page)).not.toContainText("{")
  // Halaman dari template langsung bisa ditulisi dan tersimpan.
  await editor(page).getByText("The one most important thing").click()
  await page.keyboard.press("End")
  await page.keyboard.type("istirahat")
  await expectSaved(page)
  await page.reload()
  await expect(editor(page)).toContainText("istirahat")
})

test("template sendiri membawa sub-halaman dan masuk ke halaman tujuan", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Laporan {tanggal}", "Ditulis hari {hari}")
  await link(page, "Laporan {tanggal}").hover()
  await page
    .getByRole("button", { name: "Add sub-page to Laporan {tanggal}" })
    .click()
  await expect(titleBox(page)).toHaveValue("")
  await titleBox(page).fill("Lampiran")
  await expectSaved(page)
  await link(page, "Laporan {tanggal}").click()
  await pageMenu(page, "Turn into template")
  await expect(page.getByRole("banner").getByText("Template")).toBeVisible()

  await createPage(page, "Arsip")
  await link(page, "Arsip").hover()
  await page.getByRole("button", { name: "Arsip menu" }).click()
  await page.getByRole("menuitem", { name: "Add from template" }).click()
  await page
    .getByRole("region", { name: "My templates" })
    .getByRole("button", { name: /Laporan/ })
    .click()
  await expect(titleBox(page)).toHaveValue(/^Laporan \w+ \d+, \d{4}$/)
  await expect(editor(page)).toContainText(
    /Ditulis hari (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day/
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
  await signIn(page)
  await createPage(page, "Notes")
  await titleBox(page).press("Enter")
  await slash(page, "callout", /Callout/)
  // Teks petunjuk saat kosong tidak merebut tempat dari isinya.
  const empty = editor(page).locator(".node-callout > .bn-block-content")
  await expect
    .poll(() =>
      empty.evaluate((element) => [
        getComputedStyle(element, "::after").content.length > 6,
        element.firstElementChild!.clientWidth === element.clientWidth,
      ])
    )
    .toEqual([true, true])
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

  // Enter sebelum daftar emojinya selesai dimuat tetap memilih.
  await page.route(/emoji-data/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.continue()
  })
  await page.getByRole("button", { name: /Change callout icon/ }).click()
  await page.getByLabel("Search emoji").fill("warning")
  await page.keyboard.press("Enter")
  await expect(page.getByText("Loading…")).toBeVisible()
  await expect(box).toContainText("⚠️")
  await expectSaved(page)
  await page.reload()
  await expect(box).toContainText("⚠️")
  await expect(box).toContainText("baris kedua")
  await expect(editor(page)).toContainText("di luar kotak")
})

test("daftar isi mengikuti judul dan menggulir ke sana", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Panduan")
  await titleBox(page).press("Enter")
  await slash(page, "table of contents", /Table of contents/)
  const toc = page.getByRole("navigation", { name: "Table of contents" })
  await expect(toc).toContainText("appears here")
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
  await signIn(page)
  await createPage(page, "Beranda", "Sebelum tabel")
  await page.keyboard.press("Enter")
  await slash(page, "table view", /Table view/)
  await nameTable(page, "Tugas")
  const block = editor(page).getByRole("region", { name: "Table Tugas" })
  await expect(block).toBeVisible()
  await addRow(page, "Bayar listrik")
  await expect(titleBox(page)).toHaveValue("Beranda")
  // Tombol di dalam tabel mengubah selnya, bukan tulisan di sekitarnya.
  await cell(page, "Name", "Bayar listrik").focus()
  await page.keyboard.press("Backspace")
  await expect(cell(page, "Name", "Untitled")).toBeVisible()
  await page.keyboard.press("Control+z")
  await expect(cell(page, "Name", "Bayar listrik")).toBeVisible()
  await expect(block).toBeVisible()
  await expect(editor(page)).toContainText("Sebelum tabel")
  await expectSaved(page)

  await page.reload()
  await expect(cell(page, "Name", "Bayar listrik")).toBeVisible()
  // Layar penuh dibuka lewat toolbarnya, dengan tampilan yang sama.
  await block.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "List" }).click()
  await expectSaved(page)
  await block.getByRole("link", { name: "Open as full page" }).click()
  await expect(titleBox(page)).toHaveValue("Tugas")
  await expect(
    page.getByRole("button", { name: "List", exact: true })
  ).toBeVisible()
  await expect(page.getByRole("table")).toHaveCount(0)
  await expect(
    page.getByRole("link", { name: "Open as full page" })
  ).toHaveCount(0)
})

test("kanban dan kalender dari tabel yang ada; pilihannya diingat halaman", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Tugas")
  await addRow(page, "Rapat")
  await createPage(page, "Beranda")
  await titleBox(page).press("Enter")
  await slash(page, "linked view", /Linked view/)
  await page.keyboard.type("tug")
  await page.getByRole("option", { name: "Tugas", exact: true }).click()
  const block = editor(page).getByRole("region", { name: "Table Tugas" })
  await block.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "Board" }).click()
  const group = (name: string) =>
    block.getByRole("region", { name, exact: true })
  await expect(group("No Status")).toContainText("Rapat")

  // Menarik kartu berjalan di dalam editor.
  const from = (await group("No Status").getByText("Rapat").boundingBox())!
  const to = (await group("In progress").boundingBox())!
  await page.mouse.move(from.x + 10, from.y + 8)
  await page.mouse.down()
  await page.mouse.move(from.x + 20, from.y + 16)
  await page.mouse.move(to.x + 60, to.y + 40, { steps: 8 })
  await page.waitForTimeout(150)
  await page.mouse.up()
  await expect(group("In progress")).toContainText("Rapat")
  await expectSaved(page)

  // dnd-kit menelan klik selama 50 md setelah kartunya dilepas.
  await page.waitForTimeout(60)
  await block.getByRole("button", { name: "Table", exact: true }).click()
  await fill(page, "Date", "Rapat", "2026-12-24")
  await expectSaved(page)
  await page.evaluate(() => localStorage.removeItem("ws-expanded"))
  await page.reload()
  await expect(cell(page, "Name", "Rapat")).toBeVisible()
})

test("tabel yang ditampilkan: duplikat, ekspor, sampah, dan salin-tempel", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await signIn(page)
  await createPage(page, "Beranda")
  await titleBox(page).press("Enter")
  await slash(page, "table view", /Table view/)
  await nameTable(page, "Tugas")
  await addRow(page, "Satu")
  await expectSaved(page)

  await pageMenu(page, "Duplicate")
  await expect(titleBox(page)).toHaveValue("Beranda (copy)")
  await fill(page, "Name", "Satu", "Milik salinan")
  await expectSaved(page)
  await link(page, "Beranda").click()
  await expect(cell(page, "Name", "Satu")).toBeVisible()

  const download = page.waitForEvent("download")
  await pageMenu(page, "Export")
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
  await editor(page)
    .getByRole("link", { name: "Open as full page" })
    .first()
    // BlockNote masih menyentuh editornya 10 ms setelah tombol mouse ditekan.
    .click({ delay: 50 })
  await expect(titleBox(page)).toHaveValue("Tugas")
  await pageMenu(page, "Move to Trash")
  await expect(page.getByText("This page is in the Trash.")).toBeVisible()
  await link(page, "Beranda").click()
  await expect(editor(page)).toContainText("is in the Trash")
  expect(errors).toEqual([])
})

test("tabel tidak terhapus oleh Backspace, tetapi bisa lewat menu blok", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Beranda")
  await titleBox(page).press("Enter")
  await slash(page, "table view", /Table view/)
  await nameTable(page, "Tugas")
  await addRow(page, "Satu")
  const block = editor(page).getByRole("region", { name: "Table Tugas" })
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
  await expect(cell(page, "Name", "Satu")).toBeVisible()

  // Blok bisa dihapus lewat menunya.
  await block.getByLabel("Table name").hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(block).toHaveCount(0)
  await expectSaved(page)
})

test("teks yang dipilih bisa diubah menjadi sorotan", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Notes", "Ingat ini")
  await page.keyboard.press("Shift+Home")
  await page.locator(".bn-formatting-toolbar").getByRole("combobox").click()
  await page.getByRole("option", { name: "Callout" }).click()
  await expect(editor(page).locator(".callout")).toContainText("Ingat ini")
  await expectSaved(page)
})

test("Delete di atas tabel tidak menghapusnya; di sampah hanya bisa dilihat", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Beranda", "atas")
  await page.keyboard.press("Enter")
  await slash(page, "table view", /Table view/)
  await nameTable(page, "Tugas")
  await addRow(page, "Satu")
  const block = editor(page).getByRole("region", { name: "Table Tugas" })
  await editor(page).getByText("atas", { exact: true }).click()
  await page.keyboard.press("End")
  await page.keyboard.press("Delete")
  await page.keyboard.press("Delete")
  await expect(block).toBeVisible()
  await expect(editor(page)).toContainText("atas")
  await expectSaved(page)

  const url = page.url()
  await link(page, "Beranda").hover()
  await page.getByRole("button", { name: "Beranda menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await page.goto(url)
  await expect(page.getByText("This page is in the Trash.")).toBeVisible()
  await expect(editor(page)).toContainText("is in the Trash")
  await expect(page.getByRole("button", { name: "Add icon" })).toHaveCount(0)
})

test("klik ruang kosong di bawah tulisan melanjutkan di baris baru", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Kosong", "Baris satu")
  const blocks = editor(page).locator(".bn-block-outer")
  const { width, height } = page.viewportSize()!
  const click = () => page.mouse.click(width / 2, height - 20)

  await click()
  await expect(blocks).toHaveCount(2)
  await click()
  await page.keyboard.type("Baris dua")
  await expect(blocks).toHaveText(["Baris satu", "Baris dua"])

  // Di samping tulisan, klik tidak menambah apa pun.
  await blocks.first().click()
  const { y } = (await blocks.first().boundingBox())!
  await page.mouse.click(width - 30, y + 10)
  await expect(blocks).toHaveCount(2)

  // Setelah blok yang bukan tulisan.
  await blocks.last().click()
  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await slash(page, "divider", /^Divider/)
  await click()
  await page.keyboard.type("Setelah garis")
  await expect(blocks.last()).toHaveText("Setelah garis")
  await expectSaved(page)

  await pageMenu(page, "Lock page")
  await expect(page.getByRole("button", { name: "Unlock page" })).toBeVisible()
  await click()
  await expect(blocks.last()).toHaveText("Setelah garis")
})
