import { expect, test, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  enlargeRow,
  expectSaved,
  fill,
  nameTable,
  panel,
  register,
  sidebar,
  titleBox,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Nama,']")
const headers = (page: Page) =>
  page.locator("thead button[aria-label^='Kolom']")
const columnMenu = async (page: Page, column: string, item: string) => {
  // Menu sebelumnya masih ada sebentar selama menutup.
  await expect(page.getByLabel("Nama kolom")).toHaveCount(0)
  await page.getByRole("button", { name: `Kolom ${column}` }).click()
  await page.getByRole("button", { name: item, exact: true }).click()
}

test("tabel langsung jadi di halaman, dan namanya diketik di judulnya", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Rumah")
  await titleBox(page).press("Enter")
  await page.keyboard.type("/tabel")
  await expect(page.getByRole("option").first()).toContainText("Tabel data")
  await page.keyboard.press("Enter")
  await nameTable(page, "Belanja")
  const block = page.getByRole("region", { name: "Tabel Belanja" })
  await page.getByRole("button", { name: "Buka Rumah", exact: true }).click()
  await expect(sidebar(page).getByRole("link")).toHaveText(["Rumah", "Belanja"])

  // Satu tampilan: tanpa tab, dan toolbarnya baru terlihat saat disorot.
  await expect(block.getByRole("group", { name: "Tampilan" })).toHaveCount(0)
  await block.getByRole("button", { name: "Baris baru" }).click()
  await page.keyboard.type("Beras")
  await page.keyboard.press("Enter")
  await expect(rowNames(page)).toHaveText(["Beras"])
  const filter = block.getByRole("button", { name: "Filter" })
  const opacity = () =>
    filter.evaluate((el) => getComputedStyle(el.parentElement!).opacity)
  await titleBox(page).click()
  await titleBox(page).hover()
  await expect.poll(opacity).toBe("0")
  await cell(page, "Nama", "Beras").hover()
  await expect.poll(opacity).toBe("1")

  await block.getByLabel("Nama tabel").fill("Belanja bulanan")
  await expect(sidebar(page).getByRole("link")).toHaveText([
    "Rumah",
    "Belanja bulanan",
  ])
  await block.getByRole("button", { name: "Tambah tampilan" }).click()
  await page.getByRole("menuitem", { name: "Kanban" }).click()
  await expect(block.getByRole("group", { name: "Tampilan" })).toBeVisible()
  await expectSaved(page)
  await page.reload()
  await expect(block.getByLabel("Nama tabel")).toHaveValue("Belanja bulanan")
  await expect(block.getByRole("button", { name: "Kanban" })).toBeVisible()
})

test("baris dibuka di panel samping, lalu diperbesar", async ({ page }) => {
  await register(page)
  const table = await createTable(page, "Buku")
  await addRow(page, "Satu")
  await addRow(page, "Dua")
  await cell(page, "Nama", "Satu").hover()
  await page.getByRole("link", { name: "Buka Satu" }).click()
  await expect(titleBox(panel(page))).toHaveValue("Satu")
  await expect(rowNames(page)).toHaveText(["Satu", "Dua"])

  // Isi panel dan tabelnya selalu sama.
  await titleBox(panel(page)).fill("Satu lagi")
  await expect(rowNames(page)).toHaveText(["Satu lagi", "Dua"])
  await cell(panel(page), "Status", "Satu lagi").click()
  await page.getByRole("option", { name: "Selesai" }).click()
  await expect(
    page.getByRole("table").getByLabel("Status, Satu lagi: Selesai")
  ).toBeVisible()
  await fill(page, "Nama", "Satu lagi", "Kesatu")
  await expect(titleBox(panel(page))).toHaveValue("Kesatu")

  // Menulis di dalamnya; Escape di menu "/" tidak menutup panelnya.
  await editor(panel(page)).click()
  await page.waitForTimeout(150)
  await page.keyboard.type("Isi buku /")
  await expect(page.getByRole("option").first()).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press("Backspace")

  // Baris lain menggantikannya, dan muat ulang mempertahankannya.
  await page.getByRole("link", { name: "Buka Dua" }).click()
  await expect(titleBox(panel(page))).toHaveValue("Dua")
  await page.reload()
  await expect(titleBox(panel(page))).toHaveValue("Dua")
  await cell(page, "Nama", "Dua").focus()
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)
  await expect(page).toHaveURL(table)

  await page.getByRole("link", { name: "Buka Kesatu" }).click()
  await enlargeRow(page)
  await expect(titleBox(page)).toHaveValue("Kesatu")
  await expect(editor(page)).toContainText("Isi buku")
})

test("di layar sempit baris dibuka sebagai halaman", async ({ page }) => {
  await register(page)
  await createTable(page, "Buku")
  await addRow(page, "Satu")
  await page.getByRole("button", { name: "Sembunyikan sidebar" }).click()
  await page.setViewportSize({ width: 390, height: 800 })
  await page.getByRole("link", { name: "Buka Satu" }).click()
  await expect(titleBox(page)).toHaveValue("Satu")
  await expect(panel(page)).toHaveCount(0)
})

test("papan ketik: panah berpindah sel, Enter membukanya", async ({ page }) => {
  await register(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Angka", "Harga")
  await addColumn(page, "Centang", "Lunas")
  await addRow(page, "Beras")
  await addRow(page, "Gula")

  // Setelah mengetik, selnya tetap terpilih.
  await expect(cell(page, "Nama", "Gula")).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(cell(page, "Nama", "Beras")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(cell(page, "Status", "Beras")).toBeFocused()
  await page.keyboard.press("Enter")
  // Panah di dalam menunya memilih pilihan, bukan berpindah sel.
  await expect(page.getByPlaceholder("Cari atau buat pilihan…")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Status", "Beras")).toHaveText("Dikerjakan")
  await expect(cell(page, "Status", "Beras")).toBeFocused()

  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await page.keyboard.type("15000")
  await page.keyboard.press("Tab")
  await expect(cell(page, "Harga", "Beras")).toHaveText("15.000")
  await expect(cell(page, "Lunas", "Beras")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(cell(page, "Lunas", "Beras")).toBeChecked()
  await page.keyboard.press("End")
  await expect(cell(page, "Lunas", "Beras")).toBeFocused()

  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  await expect(page.getByRole("button", { name: "Baris baru" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(
    page.locator('input[aria-label="Nama, Tanpa judul"]')
  ).toBeFocused()
  await page.keyboard.type("Teh")
  await page.keyboard.press("Enter")
  await expect(rowNames(page)).toHaveText(["Beras", "Gula", "Teh"])
})

test("banyak baris: ubah dan hapus sekaligus, lalu urungkan", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Tugas")
  await addColumn(page, "Pilihan ganda", "Label")
  for (const name of ["Satu", "Dua", "Tiga"]) await addRow(page, name)
  await cell(page, "Label", "Satu").click()
  await page.getByPlaceholder("Cari atau buat pilihan…").fill("penting")
  await page.getByRole("option", { name: "Buat “penting”" }).click()
  await page.keyboard.press("Escape")

  const bar = page.getByRole("toolbar", { name: "Baris yang dipilih" })
  await page.getByRole("checkbox", { name: "Pilih Satu" }).click()
  await page.getByRole("checkbox", { name: "Pilih Dua" }).click()
  await expect(bar).toContainText("2 dipilih")
  await bar.getByRole("button", { name: "Ubah" }).click()
  await cell(page, "Status", "2 baris").click()
  await page.getByRole("option", { name: "Selesai" }).click()
  await expect(cell(page, "Status", "Satu")).toHaveText("Selesai")
  await expect(cell(page, "Status", "Dua")).toHaveText("Selesai")
  await expect(cell(page, "Status", "Tiga")).toHaveText("")

  // Pilihan ganda ditambahkan; yang sudah ada di tiap baris tidak hilang.
  await cell(page, "Label", "2 baris").click()
  await page.getByPlaceholder("Cari atau buat pilihan…").fill("rumah")
  await page.getByRole("option", { name: "Buat “rumah”" }).click()
  await expect(cell(page, "Label", "Satu")).toHaveText("pentingrumah")
  await expect(cell(page, "Label", "Dua")).toHaveText("rumah")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Urungkan" }).click()
  await expect(cell(page, "Label", "Satu")).toHaveText("penting")
  await expect(cell(page, "Label", "Dua")).toHaveText("")

  await bar.getByRole("button", { name: "Hapus" }).click()
  await expect(rowNames(page)).toHaveText(["Tiga"])
  await expect(bar).toHaveCount(0)
  await expect(page.getByText("2 baris dipindahkan ke sampah.")).toBeVisible()
  await page
    .getByRole("listitem")
    .filter({ hasText: "ke sampah" })
    .getByRole("button", { name: "Urungkan" })
    .click()
  await expect(rowNames(page)).toHaveText(["Satu", "Dua", "Tiga"])

  await page.getByRole("checkbox", { name: "Pilih semua baris" }).click()
  await expect(bar).toContainText("3 dipilih")
  await page.keyboard.press("Escape")
  await expect(bar).toHaveCount(0)
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Status", "Dua")).toHaveText("Selesai")
})

test("menu kolom: sisipkan, duplikat, sembunyikan, dan bekukan", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  await cell(page, "Status", "Beras").click()
  await page.getByRole("option", { name: "Selesai" }).click()

  // Kolom baru langsung menunggu namanya.
  const insert = async (item: string, name: string) => {
    await columnMenu(page, "Status", item)
    await expect(page.getByLabel("Nama kolom")).toHaveCount(1)
    await expect(page.getByLabel("Nama kolom")).toHaveValue("Teks")
    await expect(page.getByLabel("Nama kolom")).toBeFocused()
    await page.keyboard.type(name)
    await page.keyboard.press("Enter")
  }
  await insert("Sisipkan di kiri", "Toko")
  await insert("Sisipkan di kanan", "Catatan")
  await expect(headers(page)).toHaveText([
    "Nama",
    "Toko",
    "Status",
    "Catatan",
    "Tanggal",
  ])

  await columnMenu(page, "Status", "Duplikat")
  await expect(cell(page, "Status \\(salinan\\)", "Beras")).toHaveText(
    "Selesai"
  )
  await cell(page, "Status", "Beras").click()
  await page.getByRole("option", { name: "Belum" }).click()
  await expect(cell(page, "Status \\(salinan\\)", "Beras")).toHaveText(
    "Selesai"
  )

  await columnMenu(page, "Catatan", "Sembunyikan")
  await columnMenu(page, "Tanggal", "Sembunyikan")
  const shown = ["Nama", "Toko", "Status", "Status (salinan)"]
  await expect(headers(page)).toHaveText(shown)
  await expectSaved(page)
  await page.reload()
  await expect(headers(page)).toHaveText(shown)
  await page.getByRole("button", { name: "Kolom tersembunyi (2)" }).click()
  await page.getByRole("checkbox", { name: "Tanggal" }).click()
  await page.keyboard.press("Escape")
  await expect(headers(page)).toHaveText([...shown, "Tanggal"])

  // Kolom beku diam saat tabelnya digulir ke samping.
  await page.setViewportSize({ width: 800, height: 700 })
  await page.getByRole("button", { name: "Sembunyikan sidebar" }).click()
  await columnMenu(page, "Nama", "Bekukan sampai sini")
  const left = async (column: string) =>
    (await cell(page, column, "Beras").boundingBox())!.x
  const before = { name: await left("Nama"), shop: await left("Toko") }
  const scroll = () =>
    page
      .getByRole("table")
      .evaluate((table) => table.parentElement!.scrollTo(150, 0))
  await scroll()
  await expect.poll(() => left("Toko")).toBe(before.shop - 150)
  expect(await left("Nama")).toBe(before.name)
  await columnMenu(page, "Nama", "Lepas bekuan")
  await scroll()
  await expect.poll(() => left("Nama")).toBeLessThan(before.name)
})
