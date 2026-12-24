import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createTable,
  drag,
  expectSaved,
  fill,
  signIn,
  test,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")
const setStatus = async (page: Page, row: string, status: string) => {
  await cell(page, "Status", row).click()
  await page.getByRole("option", { name: status }).click()
}
const groupBy = async (page: Page, column: string) => {
  await page.getByRole("button", { name: /^Table layout/ }).click()
  await page.getByRole("combobox", { name: "Group by" }).selectOption(column)
  await page.keyboard.press("Escape")
}

test("baris dikelompokkan dengan subtotal, dilipat, dan dipindah", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  for (const [name, price, status] of [
    ["Beras", "60", "Done"],
    ["Gula", "15", "Not started"],
    ["Teh", "8", "Done"],
    ["Kopi", "20", ""],
  ]) {
    await addRow(page, name)
    await fill(page, "Harga", name, price)
    if (status) await setStatus(page, name, status)
  }
  await page.getByRole("button", { name: "Calculate Harga" }).click()
  await page.getByRole("menuitem", { name: "Sum" }).click()
  await groupBy(page, "Status")

  await expect(rowNames(page)).toHaveText(["Gula", "Beras", "Teh", "Kopi"])
  await expect(page.getByLabel("Harga in Done: Sum 68")).toBeVisible()
  await expect(page.getByLabel("Harga in No Status: Sum 20")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Harga calculation: Sum 103" })
  ).toBeVisible()

  // Panah melewati judul kelompok.
  await cell(page, "Name", "Gula").focus()
  await page.keyboard.press("ArrowDown")
  await expect(cell(page, "Name", "Beras")).toBeFocused()

  const done = page.getByRole("button", { name: /^Done, \d+ rows?$/ })
  await done.click()
  await expect(rowNames(page)).toHaveText(["Gula", "Kopi"])
  await expectSaved(page)
  await page.reload()
  await expect(done).toHaveAttribute("aria-expanded", "false")
  await expect(rowNames(page)).toHaveText(["Gula", "Kopi"])

  // Menambah baris ke kelompok yang dilipat membukanya kembali.
  await done.hover()
  await page.getByRole("button", { name: "Add row to Done" }).click()
  await expect(page.locator('input[aria-label="Name, Untitled"]')).toBeFocused()
  await page.keyboard.type("Susu")
  await page.keyboard.press("Enter")
  await expect(rowNames(page)).toHaveText([
    "Gula",
    "Beras",
    "Teh",
    "Susu",
    "Kopi",
  ])
  await expect(cell(page, "Status", "Susu")).toHaveText("Done")

  // Baris yang dijatuhkan di kelompok lain mendapat isi kelompok itu.
  await cell(page, "Name", "Kopi").hover()
  await drag(
    page,
    page.getByRole("button", { name: "Move Kopi" }),
    page.locator("tr", { has: cell(page, "Name", "Gula") }),
    0.9
  )
  await expect(cell(page, "Status", "Kopi")).toHaveText("Not started")
  await expect(rowNames(page)).toHaveText([
    "Gula",
    "Kopi",
    "Beras",
    "Teh",
    "Susu",
  ])
})

test("warna otomatis untuk baris dan sel", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Stok")
  await addColumn(page, "Number", "Sisa")
  await addRow(page, "Beras")
  await addRow(page, "Gula")
  await fill(page, "Sisa", "Beras", "2")
  await fill(page, "Sisa", "Gula", "50")
  const tint = (row: string, column: string) =>
    cell(page, column, row).evaluate((el) =>
      getComputedStyle(el.closest("td")!).getPropertyValue("--tint")
    )
  await page.getByRole("button", { name: "Conditional colors" }).click()
  await page.getByRole("button", { name: "Add color" }).click()
  const first = page.getByRole("region", { name: "Color rule 1" })
  await first.getByRole("combobox", { name: "Columns" }).selectOption("Sisa")
  await first.getByRole("combobox", { name: "Condition" }).selectOption("lt")
  await first.getByRole("spinbutton", { name: "Value" }).fill("10")
  await first
    .getByRole("combobox", { name: "Color", exact: true })
    .selectOption("red")
  await expect.poll(() => tint("Beras", "Name")).not.toBe("")
  expect(await tint("Gula", "Name")).toBe("")

  await first.getByRole("combobox", { name: "Apply to" }).selectOption("Sisa")
  await expect.poll(() => tint("Beras", "Name")).toBe("")
  expect(await tint("Beras", "Sisa")).not.toBe("")
  await page.keyboard.press("Escape")
  await fill(page, "Sisa", "Beras", "30")
  await expect.poll(() => tint("Beras", "Sisa")).toBe("")
})

test("filter di dalam kelompok", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Tugas")
  await addColumn(page, "Number", "Nilai")
  for (const [name, value, status] of [
    ["Satu", "1", "Done"],
    ["Dua", "2", "Done"],
    ["Tiga", "3", "Done"],
    ["Empat", "3", "In progress"],
  ]) {
    await addRow(page, name)
    await fill(page, "Nilai", name, value)
    await setStatus(page, name, status)
  }
  // Status = Done dan (Nilai = 1 atau Nilai = 3)
  await page.getByRole("button", { name: "Filter" }).click()
  await page.getByRole("button", { name: "Add filter" }).click()
  const status = page.getByRole("group", { name: "Name filter" }).first()
  await status.getByLabel("Columns").selectOption("Status")
  await page
    .getByRole("group", { name: "Status filter" })
    .getByLabel("Value")
    .selectOption("Done")
  await page.getByRole("button", { name: "Add group" }).click()
  const group = page.getByRole("group", { name: "Filter group" })
  await expect(group.getByLabel("Group matching")).toHaveValue("any")
  await group.getByRole("button", { name: "Add filter" }).click()
  for (const value of ["1", "3"]) {
    await group
      .getByRole("group", { name: "Name filter" })
      .first()
      .getByLabel("Columns")
      .selectOption("Nilai")
    await group
      .getByRole("group", { name: "Nilai filter" })
      .getByLabel("Value")
      .nth(value === "1" ? 0 : 1)
      .fill(value)
  }
  await expect(rowNames(page)).toHaveText(["Satu", "Tiga"])
  await group.getByLabel("Group matching").selectOption("all")
  await expect(rowNames(page)).toHaveCount(0)
  await page.getByRole("button", { name: "Remove filter group" }).click()
  await expect(rowNames(page)).toHaveText(["Satu", "Dua", "Tiga"])
  await expectSaved(page)
})
