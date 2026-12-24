import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  fill,
  openRow,
  signIn,
  test,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")

/** Bulan yang sedang berjalan, supaya batangnya langsung terlihat. */
const now = new Date()
const day = (date: number) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(date).padStart(2, "0")}`
const shown = (date: number) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(
    new Date(now.getFullYear(), now.getMonth(), date)
  )

test("nomor otomatis dan waktu diisi sendiri", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Tiket")
  await addRow(page, "Satu")
  await addRow(page, "Dua")

  // Baris yang sudah ada langsung mendapat nomor.
  await addColumn(page, "ID", "Nomor")
  await expect(cell(page, "Nomor", "Satu")).toHaveText("1")
  await expect(cell(page, "Nomor", "Dua")).toHaveText("2")
  await page.getByRole("button", { name: "Nomor column" }).click()
  await page.getByLabel("Prefix").fill("TKT")
  await page.keyboard.press("Escape")
  await addRow(page, "Tiga")
  await expect(cell(page, "Nomor", "Tiga")).toHaveText("TKT-3")
  await expectSaved(page)

  // Nomor baris yang dihapus tidak dipakai lagi.
  await rowNames(page).nth(2).hover()
  await page.getByRole("checkbox", { name: "Select Tiga" }).click()
  await page.getByRole("button", { name: "Delete", exact: true }).click()
  await expect(rowNames(page)).toHaveCount(2)
  await addRow(page, "Empat")
  await expect(cell(page, "Nomor", "Empat")).toHaveText("TKT-4")

  await addColumn(page, "Created time", "Dibuat")
  await addColumn(page, "Last edited time", "Diubah")
  await expect(cell(page, "Dibuat", "Satu")).toContainText(
    String(now.getFullYear())
  )
  await expect(cell(page, "Diubah", "Satu")).toContainText(
    String(now.getFullYear())
  )
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Nomor", "Empat")).toHaveText("TKT-4")

  // Di halaman barisnya, isinya terbaca tetapi tidak bisa diketik.
  await openRow(page, "Satu")
  await expect(cell(page, "Nomor", "Satu")).toHaveText("TKT-1")
})

test("baris dikelompokkan dua tingkat", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Pesanan")
  await addColumn(page, "Text", "Kota")
  for (const [name, city, status] of [
    ["A", "Solo", "Done"],
    ["B", "Medan", "Done"],
    ["C", "Solo", "Not started"],
    ["D", "Solo", "Done"],
  ]) {
    await addRow(page, name)
    await fill(page, "Kota", name, city)
    await cell(page, "Status", name).click()
    await page.getByRole("option", { name: status }).click()
  }
  await page.getByRole("button", { name: /^Table layout/ }).click()
  await page.getByRole("combobox", { name: "Group by" }).selectOption("Status")
  await page.getByRole("combobox", { name: "Then by" }).selectOption("Kota")
  await page.keyboard.press("Escape")
  await expect(rowNames(page)).toHaveText(["C", "B", "A", "D"])

  const solo = page.getByRole("button", { name: "Done, Solo, 2 rows" })
  await solo.click()
  await expect(rowNames(page)).toHaveText(["C", "B"])
  await expect(solo).toHaveAttribute("aria-expanded", "false")

  // Baris baru di kelompok dalam mendapat isi kedua kolomnya.
  await page.getByRole("button", { name: "Add row to Done, Solo" }).click()
  await expect(page.locator('input[aria-label="Name, Untitled"]')).toBeFocused()
  await page.keyboard.type("E")
  await page.keyboard.press("Enter")
  await expect(rowNames(page)).toHaveText(["C", "B", "A", "D", "E"])
  await expect(cell(page, "Kota", "E")).toHaveText("Solo")
  await expect(cell(page, "Status", "E")).toHaveText("Done")
  await expectSaved(page)
})

test("tugas di linimasa menunggu tugas lain", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Rencana")
  for (const [name, date] of [
    ["Desain", 6],
    ["Bangun", 10],
    ["Rilis", 14],
  ] as const) {
    await addRow(page, name)
    await cell(page, "Date", name).click()
    await page.locator("input[type=date]").first().fill(day(date))
    await page.keyboard.press("Enter")
    await expect(page.locator("input[type=date]")).toHaveCount(0)
  }
  await page.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "Timeline" }).click()
  await page.getByRole("button", { name: "Month", exact: true }).click()
  await page.getByRole("button", { name: /^Dependencies/ }).click()
  await page
    .getByRole("combobox", { name: "Dependencies" })
    .selectOption({ label: "On" })
  await page
    .getByRole("combobox", { name: "When rows overlap" })
    .selectOption({ label: "Move the later rows" })
  await page.keyboard.press("Escape")

  const bar = (name: string) => page.locator(`[data-bar="${name}"]`)
  const pull = async (from: string, to: string) => {
    await bar(from).hover()
    const dot = (await page.locator(`[data-link="${from}"]`).boundingBox())!
    const target = (await bar(to).boundingBox())!
    await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2)
    await page.mouse.down()
    await page.mouse.move(target.x + 5, target.y + 6, { steps: 8 })
    await page.waitForTimeout(150)
    await page.mouse.up()
  }
  const line = (name: string) => page.locator(`[data-dependency="${name}"]`)
  await pull("Desain", "Bangun")
  await expect(line("Desain → Bangun")).toHaveCount(1)
  await pull("Bangun", "Rilis")
  await expect(line("Bangun → Rilis")).toHaveCount(1)
  await pull("Rilis", "Desain")
  await expect(
    page.getByText("These rows would end up waiting for each other.")
  ).toBeVisible()
  await expect(page.locator("[data-dependency]")).toHaveCount(2)

  // Desain mundur enam hari: yang menunggu ikut, berurutan.
  const box = (await bar("Desain").boundingBox())!
  const width = (await bar("Rilis").boundingBox())!.x - box.x
  await page.mouse.move(box.x + box.width / 2, box.y + 8)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + (width / 8) * 6, box.y + 8, {
    steps: 8,
  })
  await page.mouse.up()
  const label = (name: string) => bar(name).getByRole("link")
  await expect(label("Desain")).toHaveAccessibleName(`Desain, ${shown(12)}`)
  await expect(label("Bangun")).toHaveAccessibleName(
    `Bangun, ${shown(13)}, waits for Desain`
  )
  await expect(label("Rilis")).toHaveAccessibleName(
    `Rilis, ${shown(14)}, waits for Bangun`
  )
  await expect(page.getByText("1 waiting row moved along.")).toBeVisible()
  await page.getByRole("button", { name: "Undo" }).first().click()
  await expect(label("Desain")).toHaveAccessibleName(`Desain, ${shown(6)}`)
  await expect(label("Bangun")).toHaveAccessibleName(
    `Bangun, ${shown(10)}, waits for Desain`
  )

  await line("Bangun → Rilis").locator("path").last().dispatchEvent("click")
  await expect(line("Bangun → Rilis")).toHaveCount(0)
  await expectSaved(page)
  await page.reload()
  await expect(line("Desain → Bangun")).toHaveCount(1)
})

test("menu halaman menghitung kata, juga di teks yang dipilih", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Hitung", "satu dua tiga")
  await page.getByRole("button", { name: "Page menu" }).click()
  await expect(page.getByText("3 words · 13 characters")).toBeVisible()
  await page.keyboard.press("Escape")
  await editor(page).getByText("satu dua tiga").click()
  await page.keyboard.press("End")
  await page.keyboard.press("Control+Shift+ArrowLeft")
  await page.keyboard.press("Control+Shift+ArrowLeft")
  await page.getByRole("button", { name: "Page menu" }).click()
  await expect(page.getByText("Selected: 2 words · 8 characters")).toBeVisible()
})
