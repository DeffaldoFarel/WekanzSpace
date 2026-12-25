import { expect } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createTable,
  expectSaved,
  fill,
  signIn,
  test,
  openOption,
  columnMenuItem,
  openColumnMenu,
} from "./helpers"

test("angka berformat: mata uang, kemajuan, bintang, dan durasi", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("option", { name: "Currency" }).click()
  await page.getByLabel("Column name").fill("Harga")
  await columnMenuItem(page, "Edit column").click()
  await page
    .getByRole("combobox", { name: "Currency", exact: true })
    .selectOption("IDR")
  await page.keyboard.press("Escape")
  await addColumn(page, "Progress", "Selesai")
  await addColumn(page, "Rating", "Nilai")
  await addColumn(page, "Duration", "Lama")
  await addRow(page, "Beras")
  await addRow(page, "Gula")

  // Gaya Indonesia juga terbaca sebagai lima belas ribu.
  await fill(page, "Harga", "Beras", "Rp15.000")
  await fill(page, "Harga", "Gula", "2500")
  await expect(cell(page, "Harga", "Beras")).toHaveText(/^Rp\s15,000$/)
  await fill(page, "Selesai", "Beras", "40%")
  await expect(cell(page, "Selesai", "Beras")).toHaveText("40%")
  await fill(page, "Lama", "Beras", "1h 30m")
  await fill(page, "Lama", "Gula", "45")
  await expect(cell(page, "Lama", "Beras")).toHaveText("1h 30m")
  await cell(page, "Lama", "Beras").dblclick()
  await expect(page.locator('input[aria-label="Lama, Beras"]')).toHaveValue(
    "1:30"
  )
  await page.keyboard.press("Escape")

  const rating = cell(page, "Nilai", "Beras")
  await rating.getByRole("button", { name: "Rate 4" }).click()
  await expect(page.getByLabel("Nilai, Beras: 4 of 5")).toBeVisible()
  await rating.getByRole("button", { name: "Rate 4" }).click()
  await expect(page.getByLabel("Nilai, Beras: empty")).toBeVisible()
  await rating.press("3")
  await expect(page.getByLabel("Nilai, Beras: 3 of 5")).toBeVisible()

  // Jumlahnya memakai format kolomnya.
  for (const [column, total] of [
    ["Harga", /Rp\s17,500$/],
    ["Lama", /2h 15m$/],
  ] as const) {
    await expect(page.getByRole("menu")).toHaveCount(0)
    await page.getByRole("button", { name: `Calculate ${column}` }).click()
    await page.getByRole("menuitem", { name: "Sum" }).click()
    await expect(
      page.getByRole("button", { name: `${column} calculation` })
    ).toHaveText(total)
  }

  // Rumus bisa diberi format juga.
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("option", { name: "Formula" }).click()
  await page.getByRole("textbox", { name: "Formula" }).fill("[Harga] * 2")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await columnMenuItem(page, "Format").click()
  await page
    .getByRole("combobox", { name: "Format", exact: true })
    .selectOption("currency")
  await page.keyboard.press("Escape")
  await expect(cell(page, "Formula", "Beras")).toHaveText(/30,000$/)
  await expectSaved(page)
  await page.reload()
  await expect(page.getByLabel("Nilai, Beras: 3 of 5")).toBeVisible()
  await expect(cell(page, "Harga", "Gula")).toHaveText(/^Rp\s2,500$/)
})

test("baris baru mulai dengan isi awal kolomnya", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Tugas")
  await addColumn(page, "Number", "Jumlah")
  const settings = page.getByRole("group", { name: "Value for new rows" })
  const start = page.getByRole("combobox", { name: "New rows" })
  await openColumnMenu(page, "Status", "Edit column")
  await start.selectOption("filled")
  await settings.getByLabel("Value", { exact: true }).selectOption({
    label: "Not started",
  })
  await page.keyboard.press("Escape")
  await expect(start).toHaveCount(0)
  await openColumnMenu(page, "Jumlah", "Edit column")
  await start.selectOption("filled")
  await settings.getByLabel("Value", { exact: true }).fill("5")
  await page.keyboard.press("Escape")
  await expect(start).toHaveCount(0)

  await addRow(page, "Satu")
  await expect(cell(page, "Status", "Satu")).toHaveText("Not started")
  await expect(cell(page, "Jumlah", "Satu")).toHaveText("5")

  // Di formulir isinya sudah tertulis, dan boleh dikosongkan.
  await page.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "Form" }).click()
  const form = page.getByRole("form", { name: "Form" })
  await expect(form.getByLabel("Jumlah")).toHaveValue("5")
  await form.getByLabel("Name").fill("Dua")
  await form.getByLabel("Jumlah").fill("")
  await form.getByRole("button", { name: "Submit" }).click()
  await expect(page.getByText("Your response was added")).toBeVisible()
  await page.getByRole("button", { name: "Table", exact: true }).click()
  await expect(cell(page, "Status", "Dua")).toHaveText("Not started")
  await expect(cell(page, "Jumlah", "Dua")).toHaveText("")

  // Kartu di kanban tetap mengikuti kelompoknya.
  await addView(page, "Board")
  await page.getByRole("button", { name: "Add card to Done" }).click()
  await page.getByLabel("Add card to Done").fill("Tiga")
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("region", { name: "Done" }).getByText("Tiga")
  ).toBeVisible()
})

test("tinggi baris menampilkan tulisan yang panjang", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Catatan")
  await addColumn(page, "Text", "Isi")
  await addRow(page, "Satu")
  await fill(page, "Isi", "Satu", "kata ".repeat(40).trim())
  const height = async () =>
    (await page.locator("tbody tr[data-row]").boundingBox())!.height
  const short = await height()
  await openOption(page, "Display")
  const choice = page.getByRole("combobox", { name: "Row height" })
  await choice.selectOption({ label: "Medium" })
  await expect.poll(height).toBeGreaterThan(short)
  const medium = await height()
  await choice.selectOption({ label: "Fit content" })
  await expect.poll(height).toBeGreaterThan(medium)

  // Seluruh selnya bisa diklik, juga yang isinya pendek.
  await page.keyboard.press("Escape")
  const box = (await cell(page, "Status", "Satu").boundingBox())!
  expect(box.height).toBeGreaterThan(medium)
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Isi", "Satu")).toBeVisible()
  expect(await height()).toBeGreaterThan(medium)
})

test("batas baris berlaku per tampilan dan tidak menyembunyikan baris baru", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Panjang")
  await addRow(page, "Baris 1")
  // Sisanya ditempel sekaligus di bawahnya.
  const names = Array.from({ length: 27 }, (_, i) => `Baris ${i + 1}`)
  await page.evaluate(
    (text) => navigator.clipboard.writeText(text),
    names.join("\n")
  )
  await cell(page, "Name", "Baris 1").focus()
  await page.keyboard.press("Control+v")
  const rows = page.locator("tbody tr[data-row]")
  await expect(rows).toHaveCount(27)

  const limit = async (label: string) => {
    await openOption(page, "Display")
    await page
      .getByRole("combobox", { name: "Load limit" })
      .selectOption({ label })
    await page.keyboard.press("Escape")
  }
  await limit("10 rows")
  await expect(rows).toHaveCount(10)
  // Jumlahnya tetap menghitung semua baris.
  await expect(page.getByText("27 rows", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Show 10 more rows" }).click()
  await expect(rows).toHaveCount(20)
  await page.getByRole("button", { name: "Show 7 more rows" }).click()
  await expect(rows).toHaveCount(27)

  await limit("25 rows")
  await expect(rows).toHaveCount(25)
  await limit("10 rows")
  await addRow(page, "Baru")
  await expect(rows).toHaveCount(11)
  await expect(rows.last()).toContainText("Baru")

  await expectSaved(page)
  await page.reload()
  await expect(rows).toHaveCount(10)
})
