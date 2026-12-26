import { expect, type Page } from "@playwright/test"
import {
  PNG,
  addColumn,
  addRow,
  cell,
  columnMenuItem,
  createTable,
  expectSaved,
  fill,
  openColumnMenu,
  openPage,
  pickOption,
  signIn,
  test,
} from "./helpers"

const setting = (page: Page, name: string) =>
  page.getByRole("combobox", { name, exact: true })
/** Menu kolomnya tertutup sebelum yang berikutnya dibuka. */
const close = async (page: Page, panel: string) => {
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog", { name: panel })).toHaveCount(0)
}

test("format tanggal dan jam, juga untuk waktu dibuat dan rumus", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Acara")
  await addRow(page, "Rapat")
  await cell(page, "Date", "Rapat").dblclick()
  await page.locator("input[type=date]").first().fill("2026-12-05")
  await page.getByRole("checkbox", { name: "Include time" }).click()
  await page.getByLabel("Start time").fill("14:30")
  await page.keyboard.press("Enter")
  const date = cell(page, "Date", "Rapat")
  await expect(date).toHaveText("Dec 5, 2026, 2:30 PM")

  await openColumnMenu(page, "Date", "Edit column")
  await pickOption(setting(page, "Date format"), "31 December 2026")
  await pickOption(setting(page, "Time format"), "14:30")
  await close(page, "Edit column")
  await expect(date).toHaveText("5 December 2026, 14:30")

  await addColumn(page, "Created time", "Dibuat")
  await openColumnMenu(page, "Dibuat", "Format")
  await pickOption(setting(page, "Date format"), "Today, In 3 days")
  await pickOption(setting(page, "Time format"), "Hidden")
  await close(page, "Format")
  await expect(cell(page, "Dibuat", "Rapat")).toHaveText("Today")
  await expectSaved(page)
  await page.reload()
  await expect(date).toHaveText("5 December 2026, 14:30")
})

test("kemajuan berwarna, penggeser, dan ikon peringkat", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Buku")
  await addRow(page, "Novel")
  await addColumn(page, "Progress", "Bab")
  await addColumn(page, "Slider", "Minat")
  await addColumn(page, "Rating", "Suka")

  await openColumnMenu(page, "Bab", "Edit column")
  await pickOption(setting(page, "Show as"), "Ring")
  await pickOption(setting(page, "Color"), "Green")
  await page.getByLabel("Full at").fill("12")
  await page.getByLabel("Full at").press("Enter")
  await close(page, "Edit column")
  await fill(page, "Bab", "Novel", "3")
  await expect(cell(page, "Bab", "Novel")).toHaveText("3/12")
  await expect(
    cell(page, "Bab", "Novel").locator("circle").last()
  ).toHaveAttribute("stroke-dasharray", "25 100")

  await openColumnMenu(page, "Minat", "Edit column")
  await page.getByLabel("Maximum").fill("10")
  await page.getByLabel("Maximum").press("Enter")
  await close(page, "Edit column")
  const slider = page.getByRole("slider", { name: "Slide Minat, Novel" })
  await expect(slider).toHaveAttribute("max", "10")
  const box = (await slider.boundingBox())!
  await page.mouse.click(box.x + box.width - 3, box.y + box.height / 2)
  await expect(cell(page, "Minat", "Novel")).toHaveText("10")
  // Angkanya juga bisa diketik, dan berhenti di ujungnya.
  await fill(page, "Minat", "Novel", "4")
  await expect(slider).toHaveValue("4")
  await fill(page, "Minat", "Novel", "50")
  await expect(slider).toHaveValue("10")

  await openColumnMenu(page, "Suka", "Edit column")
  await pickOption(setting(page, "Icon"), "Heart")
  await pickOption(setting(page, "Maximum"), "7")
  await close(page, "Edit column")
  await cell(page, "Suka", "Novel")
    .getByRole("button", { name: "Rate 6" })
    .click()
  await expect(page.getByLabel("Suka, Novel: 6 of 7")).toBeVisible()
  await expectSaved(page)
  await page.reload()
  await expect(slider).toHaveValue("10")
  await expect(page.getByLabel("Suka, Novel: 6 of 7")).toBeVisible()
})

test("pilihan diurutkan, digeser, dan diberi warna", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Barang")
  await addColumn(page, "Select", "Jenis")
  await openColumnMenu(page, "Jenis", "Edit column")
  for (const name of ["Buah", "Alat", "Cat"]) {
    await page.getByLabel("New option").fill(name)
    await page.keyboard.press("Enter")
  }
  const names = () =>
    page
      .getByLabel(/^Name of option /)
      .evaluateAll((list) => list.map((i) => (i as HTMLInputElement).value))
  await expect.poll(names).toEqual(["Buah", "Alat", "Cat"])
  await pickOption(setting(page, "Sort options"), "A to Z")
  await expect.poll(names).toEqual(["Alat", "Buah", "Cat"])

  // Menggesernya melepas urutan abjadnya.
  const grip = (await page.getByLabel("Move Cat").boundingBox())!
  const first = (await page.getByLabel("Move Alat").boundingBox())!
  await page.mouse.move(grip.x + 5, grip.y + 10)
  await page.mouse.down()
  await page.mouse.move(grip.x + 8, grip.y - 5)
  await page.mouse.move(first.x + 8, first.y + 3, { steps: 6 })
  await page.mouse.up()
  await expect.poll(names).toEqual(["Cat", "Alat", "Buah"])
  await expect(setting(page, "Sort options")).toHaveText("Manual order")
  await page.getByLabel("Move Cat").press("ArrowDown")
  await expect.poll(names).toEqual(["Alat", "Cat", "Buah"])

  await page.getByLabel("Color of Cat").click()
  await page.getByRole("menuitem", { name: "Purple" }).click()
  await expect(page.getByLabel("Color of Cat")).toHaveClass(/purple/)
  await expect(page.getByLabel("New option")).toBeVisible()
  await expectSaved(page)
})

test("status bertahap, dan pilihan biasa bisa menjadi status", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Tugas")
  await addColumn(page, "Status", "Tahap")
  await addRow(page, "Satu")
  await addRow(page, "Dua")
  await openColumnMenu(page, "Tahap", "Edit column")
  await page.getByLabel("New option in Complete").fill("Batal")
  await page.keyboard.press("Enter")
  await expect(
    page
      .getByRole("group", { name: "Complete" })
      .getByLabel("Name of option Batal")
  ).toBeVisible()
  // Panah melewati batas tahapnya.
  await page.getByLabel("Move Done").press("ArrowUp")
  await expect(
    page
      .getByRole("group", { name: "In progress" })
      .getByLabel("Name of option Done")
  ).toBeVisible()
  await page.getByLabel("Move Done").press("ArrowDown")
  await close(page, "Edit column")

  await cell(page, "Tahap", "Satu").dblclick()
  await expect(page.getByText("To-do", { exact: true })).toBeVisible()
  await page.getByRole("option", { name: "Batal" }).click()
  await page.getByRole("button", { name: "Calculate Tahap" }).click()
  await page.getByRole("menuitem", { name: "Percent complete" }).click()
  await expect(
    page.getByRole("button", { name: "Tahap calculation" })
  ).toHaveText(/50%$/)

  await addColumn(page, "Select", "Jenis")
  await openColumnMenu(page, "Jenis", "Column type")
  await page.getByRole("button", { name: "Status", exact: true }).click()
  await openColumnMenu(page, "Jenis", "Edit column")
  await expect(page.getByRole("group", { name: "To-do" })).toBeVisible()
})

test("sakelar, tautan, email, telepon, dan ukuran gambar", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Kontak")
  await addRow(page, "Budi")
  await addColumn(page, "Checkbox", "Aktif")
  await addColumn(page, "URL", "Situs")
  await addColumn(page, "Email", "Surel")
  await addColumn(page, "Phone", "Telepon")
  await addColumn(page, "File", "Foto")

  await openColumnMenu(page, "Aktif", "Edit column")
  await pickOption(setting(page, "Show as"), "Toggle")
  await close(page, "Edit column")
  const toggle = page.getByRole("switch", { name: "Aktif, Budi" })
  await toggle.click()
  await expect(toggle).toBeChecked()

  await fill(page, "Situs", "Budi", "https://www.contoh.com/profil/budi")
  await openColumnMenu(page, "Situs", "Edit column")
  await pickOption(setting(page, "Show as"), "Website name")
  await close(page, "Edit column")
  await expect(cell(page, "Situs", "Budi")).toHaveText("contoh.com")
  await fill(page, "Surel", "Budi", "budi@contoh.com")
  await expect(
    page.getByRole("link", { name: "Write to budi@contoh.com" })
  ).toHaveAttribute("href", "mailto:budi@contoh.com")
  await fill(page, "Telepon", "Budi", "+62 812-3456")
  await expect(
    page.getByRole("link", { name: "Call +62 812-3456" })
  ).toHaveAttribute("href", "tel:+628123456")

  await cell(page, "Foto", "Budi").dblclick()
  await page
    .getByRole("dialog")
    .locator('input[type="file"]')
    .setInputFiles({ name: "titik.png", mimeType: "image/png", buffer: PNG })
  const photo = cell(page, "Foto", "Budi").locator("img")
  await expect(photo).toBeVisible()
  await page.keyboard.press("Escape")
  const width = async () => (await photo.boundingBox())!.width
  expect(await width()).toBe(24)
  await openColumnMenu(page, "Foto", "Edit column")
  await pickOption(setting(page, "Image size"), "Large")
  await close(page, "Edit column")
  await expect.poll(width).toBe(96)
})

test("relasi satu baris, dan sisi baliknya menyusul", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Klien")
  await addRow(page, "Andi")
  await addRow(page, "Bela")
  await createTable(page, "Proyek")
  await addRow(page, "Situs")
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("option", { name: "Relation" }).click()
  await pickOption(page.getByRole("dialog").getByLabel("Relate to"), "Klien")
  await page.getByRole("dialog").getByRole("checkbox").click()
  await page.getByRole("button", { name: "Create relation" }).click()
  await columnMenuItem(page, "Edit column").click()
  await pickOption(setting(page, "Limit"), "1 row")
  await page.getByRole("switch", { name: "Also show in “Klien”" }).click()
  await close(page, "Edit column")

  const client = cell(page, "Klien", "Situs")
  for (const name of ["Andi", "Bela"]) {
    await client.dblclick()
    await page.getByRole("option", { name }).click()
    await expect(client).toHaveText(name)
  }
  await openPage(page, "Klien")
  await expect(cell(page, "Proyek", "Bela")).toHaveText("Situs")
  await expect(cell(page, "Proyek", "Andi")).toHaveText("")
  // Menghubungkannya dari sisi ini juga memindahkannya.
  await cell(page, "Proyek", "Andi").dblclick()
  await page.getByRole("option", { name: "Situs" }).click()
  await page.keyboard.press("Escape")
  await expect(cell(page, "Proyek", "Bela")).toHaveText("")
})
