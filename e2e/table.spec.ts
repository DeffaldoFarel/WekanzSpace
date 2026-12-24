import { expect, test, type Page } from "@playwright/test"
import {
  addRow,
  cell,
  createTable,
  editor,
  expectSaved,
  fill,
  register,
  saveStatus,
  sidebar,
  titleBox,
} from "./helpers"

async function addColumn(page: Page, type: string, name: string) {
  await page.getByRole("button", { name: "Tambah kolom" }).click()
  await page.getByRole("menuitem", { name: type }).click()
  await page.getByLabel("Nama kolom").fill(name)
  await page.keyboard.press("Enter")
  await expect(page.getByLabel("Nama kolom")).toHaveCount(0)
}

const rowNames = (page: Page) =>
  page.locator("tbody tr td:first-child button[aria-label^='Nama,']")

test("mengisi semua jenis kolom dan bertahan setelah dimuat ulang", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Angka", "Harga")
  await addColumn(page, "Centang", "Lunas")
  await addColumn(page, "Teks", "Catatan")
  await addRow(page, "Kopi")

  await fill(page, "Harga", "Kopi", "1.234.500,5")
  await fill(page, "Tanggal", "Kopi", "2026-12-24")
  await fill(page, "Catatan", "Kopi", "arabika")
  await cell(page, "Lunas", "Kopi").click()
  await cell(page, "Status", "Kopi").click()
  await page.getByPlaceholder("Cari atau buat pilihan…").fill("Ditunda")
  await page.getByRole("option", { name: "Buat “Ditunda”" }).click()

  await fill(page, "Harga", "Kopi", "bukan angka")
  await expect(page.getByText("“bukan angka” bukan angka")).toBeVisible()

  const check = async () => {
    await expect(cell(page, "Harga", "Kopi")).toHaveText("1.234.500,5")
    await expect(cell(page, "Tanggal", "Kopi")).toHaveText("24 Des 2026")
    await expect(cell(page, "Catatan", "Kopi")).toHaveText("arabika")
    await expect(cell(page, "Status", "Kopi")).toHaveText("Ditunda")
    await expect(cell(page, "Lunas", "Kopi")).toBeChecked()
  }
  await check()
  await expectSaved(page)
  await page.reload()
  await check()
})

test("filter, urutan, dan baris baru yang mengikuti filter", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Tugas")
  await addColumn(page, "Angka", "Bobot")
  for (const [name, weight] of [
    ["Satu", "10"],
    ["Dua", "9"],
    ["Tiga", ""],
  ]) {
    await addRow(page, name)
    if (weight) await fill(page, "Bobot", name, weight)
  }
  await cell(page, "Status", "Dua").click()
  await page.getByRole("option", { name: "Selesai" }).click()

  await page.getByRole("button", { name: "Kolom Bobot" }).click()
  await page.getByRole("button", { name: "Urutkan naik" }).click()
  await expect(rowNames(page)).toHaveText(["Dua", "Satu", "Tiga"])

  await page.getByRole("button", { name: "Filter" }).click()
  await page.getByRole("button", { name: "Tambah filter" }).click()
  await page.getByLabel("Kolom", { exact: true }).selectOption("Status")
  await page.getByLabel("Nilai").selectOption("Selesai")
  await page.keyboard.press("Escape")
  await expect(rowNames(page)).toHaveText(["Dua"])
  await expect(page.getByText("1 dari 3 baris")).toBeVisible()

  await addRow(page, "Empat")
  await expect(cell(page, "Status", "Empat")).toHaveText("Selesai")
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Dua", "Empat"])
})

test("baris dibuka sebagai halaman lengkap dan tidak memenuhi sidebar", async ({
  page,
}) => {
  await register(page)
  const table = await createTable(page, "Buku")
  await addRow(page, "Laskar Pelangi")
  await expect(sidebar(page).getByRole("link")).toHaveText(["Buku"])

  await cell(page, "Nama", "Laskar Pelangi").hover()
  await page.getByRole("link", { name: "Buka Laskar Pelangi" }).click()
  await expect(titleBox(page)).toHaveValue("Laskar Pelangi")
  await cell(page, "Status", "Laskar Pelangi").click()
  await page.getByRole("option", { name: "Dikerjakan" }).click()
  await editor(page).click()
  await page.keyboard.type("Ulasan tentang Belitung")
  await expect(saveStatus(page)).not.toHaveText("Tersimpan")
  await expectSaved(page)

  await page.goto(table)
  await expect(cell(page, "Status", "Laskar Pelangi")).toHaveText("Dikerjakan")
  await page.keyboard.press("Control+k")
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("combobox").fill("belitung")
  await expect(dialog.getByRole("option")).toContainText("Laskar Pelangi")
})

test("dua tab mengubah sel berbeda di baris yang sama", async ({
  page,
  context,
}) => {
  await register(page)
  const url = await createTable(page, "Bersama")
  await addColumn(page, "Teks", "Satu")
  await addColumn(page, "Teks", "Dua")
  await addRow(page, "Baris")
  await fill(page, "Satu", "Baris", "awal")
  await expectSaved(page)
  const other = await context.newPage()
  await other.goto(url)
  await expect(cell(other, "Satu", "Baris")).toHaveText("awal")

  await fill(page, "Satu", "Baris", "dari tab satu")
  await expectSaved(page)
  await fill(other, "Dua", "Baris", "dari tab dua")
  await expectSaved(other)
  for (const tab of [page, other]) {
    await tab.reload()
    await expect(cell(tab, "Satu", "Baris")).toHaveText("dari tab satu")
    await expect(cell(tab, "Dua", "Baris")).toHaveText("dari tab dua")
  }
})

test("sel tersimpan setelah server kembali terhubung", async ({ page }) => {
  await register(page)
  await createTable(page, "Putus")
  await addColumn(page, "Teks", "Isi")
  await addRow(page, "Baris")
  await expectSaved(page)
  await page.route("**/api/p/**", (route) => route.abort())
  await fill(page, "Isi", "Baris", "di kereta")
  await expect(saveStatus(page)).toContainText("Belum tersimpan")
  await expect(cell(page, "Isi", "Baris")).toHaveText("di kereta")
  await page.unroute("**/api/p/**")
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Isi", "Baris")).toHaveText("di kereta")
})

test("mengatur kolom, membuang baris, dan menghapus tabel", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Atur")
  await addRow(page, "Pertama")
  const headers = page.locator("thead button[aria-label^='Kolom']")
  await page.getByRole("button", { name: "Kolom Tanggal" }).click()
  await page.getByRole("button", { name: "Geser ke kiri" }).click()
  await expect(headers).toHaveText(["Nama", "Tanggal", "Status"])

  const handle = page.locator("th").first().locator("div[aria-hidden]")
  const box = (await handle.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + 104, box.y + 10, { steps: 4 })
  await page.mouse.up()
  const width = () =>
    page
      .locator("th")
      .first()
      .evaluate((el) => (el as HTMLElement).offsetWidth)
  await expect.poll(width).toBe(380)

  await page.getByRole("button", { name: "Kolom Status" }).click()
  await page.getByRole("button", { name: "Hapus kolom" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Hapus kolom" })
    .click()
  await expect(headers).toHaveText(["Nama", "Tanggal"])

  await cell(page, "Nama", "Pertama").hover()
  await page.getByRole("button", { name: "Hapus Pertama" }).click()
  await expect(page.getByText("0 baris")).toBeVisible()
  await page.getByRole("button", { name: "Urungkan" }).click()
  await expect(rowNames(page)).toHaveText(["Pertama"])
  await expectSaved(page)
  await page.reload()
  await expect(headers).toHaveText(["Nama", "Tanggal"])
  await expect.poll(width).toBe(380)

  await sidebar(page).getByRole("link", { name: "Atur" }).hover()
  await page.getByRole("button", { name: "Menu Atur" }).click()
  await page.getByRole("menuitem", { name: "Pindahkan ke sampah" }).click()
  await page.getByRole("link", { name: "Sampah" }).click()
  await page.getByRole("button", { name: "Hapus permanen" }).click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("1 sub-halamannya")
  await dialog.getByRole("button", { name: "Hapus permanen" }).click()
  await expect(page.getByText("Sampah kosong.")).toBeVisible()
})

test("tabel tidak bisa dibaca atau diubah pengguna lain", async ({
  page,
  browser,
  request,
}) => {
  // Alamat dan token diambil dari permintaan yang memang dikirim aplikasi.
  const track = (target: Page) => {
    const seen = { api: "", headers: { Authorization: "" } }
    target.on("request", (sent) => {
      const match = sent.url().match(/^(.*\/)databases(\/|\?|$)/)
      const token = sent.headers().authorization
      if (match && token) {
        seen.api = match[1]
        seen.headers.Authorization = token
      }
    })
    return seen
  }
  const owner = track(page)
  await register(page)
  const id = (await createTable(page, "Rahasia")).split("/").pop()!
  await addColumn(page, "Teks", "Isi")
  await addRow(page, "Baris")
  const saved = page.waitForResponse(
    (r) => r.url().includes("page_properties") && r.request().method() !== "GET"
  )
  await fill(page, "Isi", "Baris", "privat")
  const row = (await (await saved).json()).record.id as string
  await expectSaved(page)
  await page.getByRole("button", { name: "Menu halaman" }).click()
  const starred = page.waitForResponse(
    (r) => r.url().includes("/favorites/") && r.request().method() === "POST"
  )
  await page.getByRole("menuitem", { name: "Tambah ke favorit" }).click()
  expect((await starred).ok()).toBe(true)

  const guest = await (await browser.newContext()).newPage()
  const stranger = track(guest)
  await register(guest)
  await expect.poll(() => stranger.headers.Authorization).not.toBe("")
  const { api } = owner

  for (const [collection, record] of [
    ["databases", id],
    ["page_properties", row],
    ["favorites", id],
  ]) {
    const url = `${api}${collection}/records`
    // Pembanding: alamat yang sama memang berfungsi untuk pemiliknya.
    const own = await request.get(`${url}/${record}`, owner)
    expect(own.status()).toBe(200)
    for (const headers of [stranger.headers, {}]) {
      const read = await request.get(`${url}/${record}`, { headers })
      expect([401, 403, 404]).toContain(read.status())
      const list = await request.get(url, { headers })
      expect(await list.text()).not.toContain(record)
      const edit = await request.patch(`${url}/${record}`, {
        headers,
        data: { columns: [], properties: {} },
      })
      expect([401, 403, 404]).toContain(edit.status())
      const remove = await request.delete(`${url}/${record}`, { headers })
      expect([401, 403, 404]).toContain(remove.status())
    }
  }
  await page.reload()
  await expect(cell(page, "Isi", "Baris")).toHaveText("privat")
})
