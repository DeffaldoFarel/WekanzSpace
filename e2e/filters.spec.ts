import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addFilter,
  addRow,
  cell,
  createTable,
  expectSaved,
  fill,
  openOption,
  pickOption,
  pickValues,
  signIn,
  test,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")
const chips = (page: Page) =>
  page.getByRole("group", { name: "Active sorts and filters" })

/** Hari ini ditambah sekian hari, menurut jam browsernya. */
const day = (page: Page, by: number) =>
  page.evaluate((by) => {
    const date = new Date()
    date.setDate(date.getDate() + by)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  }, by)

async function setDate(page: Page, row: string, value: string) {
  await cell(page, "Date", row).dblclick()
  const input = page.locator("input[type=date]")
  await input.fill(value)
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(input).toHaveCount(0)
}

test("filter tanggal: rentang yang mengikuti hari ini dan perbandingan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Tagihan")
  for (const [name, by] of [
    ["Lama", -400],
    ["Kemarin", -1],
    ["Sekarang", 0],
    ["Nanti", 20],
  ] as const) {
    await addRow(page, name)
    await setDate(page, name, await day(page, by))
  }
  await openOption(page, "Filter")
  await addFilter(page, "Date")
  const filter = page.getByRole("group", { name: "Date filter" })
  const condition = filter.getByLabel("Condition", { exact: true })
  const value = filter.getByRole("combobox", { name: "Value" })
  // Belum diisi, jadi belum menyaring.
  await expect(rowNames(page)).toHaveCount(4)
  await pickOption(value, "Today")
  await expect(rowNames(page)).toHaveText(["Sekarang"])
  await expect(chips(page)).toContainText("Date is Today")
  await pickOption(value, "Last 7 days")
  await expect(rowNames(page)).toHaveText(["Kemarin", "Sekarang"])
  await pickOption(condition, "is not")
  await expect(rowNames(page)).toHaveText(["Lama", "Nanti"])

  await pickOption(value, "Exact date")
  await pickOption(condition, "is on or after")
  await expect(rowNames(page)).toHaveText(["Sekarang", "Nanti"])
  await filter.getByLabel("Date", { exact: true }).fill(await day(page, 1))
  await expect(rowNames(page)).toHaveText(["Nanti"])

  await pickOption(condition, "is between")
  await filter.getByLabel("From").fill(await day(page, -1))
  await filter.getByLabel("To").fill(await day(page, 0))
  await expect(rowNames(page)).toHaveText(["Kemarin", "Sekarang"])
  await pickOption(condition, "is not between")
  await expect(rowNames(page)).toHaveText(["Lama", "Nanti"])
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Lama", "Nanti"])
})

test("beberapa pilihan sekaligus, dan baris baru mengikuti yang pertama", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Tugas")
  for (const [name, status] of [
    ["Satu", "Not started"],
    ["Dua", "In progress"],
    ["Tiga", "Done"],
  ]) {
    await addRow(page, name)
    await cell(page, "Status", name).dblclick()
    await page.getByRole("option", { name: status }).click()
  }
  await openOption(page, "Filter")
  await addFilter(page, "Status")
  await pickValues(page, "In progress", "Done")
  await expect(rowNames(page)).toHaveText(["Dua", "Tiga"])
  await expect(chips(page)).toContainText("Status is In progress or Done")
  await pickOption(page.getByLabel("Condition", { exact: true }), "is not")
  await expect(rowNames(page)).toHaveText(["Satu"])
  await pickOption(page.getByLabel("Condition", { exact: true }), "is")
  await page.keyboard.press("Escape")
  await addRow(page, "Empat")
  await expect(cell(page, "Status", "Empat")).toHaveText("In progress")
  await expectSaved(page)
})

test("kolom dicari dulu, lalu perbandingan teks dan angka", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Barang")
  await addColumn(page, "Number", "Harga")
  for (const [name, price] of [
    ["Kopi", "5"],
    ["Kopiah", "20"],
    ["Teh", "9"],
  ]) {
    await addRow(page, name)
    await fill(page, "Harga", name, price)
  }
  await openOption(page, "Filter")
  await page.getByRole("button", { name: "Add filter" }).click()
  const menu = page.getByRole("dialog", { name: "Add filter" })
  await expect(menu.getByRole("option", { name: "Formula" })).toBeVisible()
  await menu.getByRole("combobox").fill("har")
  await expect(menu.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(menu).toHaveCount(0)

  const price = page.getByRole("group", { name: "Harga filter" })
  const condition = price.getByLabel("Condition", { exact: true })
  await price.getByLabel("Value", { exact: true }).fill("5")
  await pickOption(condition, "≠")
  await expect(rowNames(page)).toHaveText(["Kopiah", "Teh"])
  // Angkanya menjadi ujung pertama rentangnya.
  await pickOption(condition, "is between")
  await expect(price.getByLabel("From")).toHaveValue("5")
  await expect(rowNames(page)).toHaveCount(3)
  await price.getByLabel("To").fill("10")
  await expect(rowNames(page)).toHaveText(["Kopi", "Teh"])
  await page.getByRole("button", { name: "Remove Harga filter" }).click()

  await addFilter(page, "Name")
  const name = page.getByRole("group", { name: "Name filter" })
  await pickOption(name.getByLabel("Condition", { exact: true }), "ends with")
  await name.getByLabel("Value", { exact: true }).fill("AH")
  await expect(rowNames(page)).toHaveText(["Kopiah"])
  await expectSaved(page)
})
