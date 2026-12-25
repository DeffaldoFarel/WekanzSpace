import { expect, type Page } from "@playwright/test"
import {
  addRow,
  addView,
  cell,
  createTable,
  drag,
  expectSaved,
  fill,
  panel,
  titleBox,
  signIn,
  test,
} from "./helpers"

// Seluruh bulan dan daftar tanpa tanggal muat di layar, jadi bisa ditarik.
test.use({ viewport: { width: 1280, height: 1200 } })

const now = new Date()
const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
const long = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
})
const day = (page: Page, date: string) =>
  page.getByRole("region", {
    name: long.format(new Date(`${date}T00:00:00Z`)),
    exact: true,
  })
const undated = (page: Page) => page.getByRole("region", { name: "No Date" })

test("baris dijadwalkan, digeser, dan dilepas tanggalnya", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Schedule")
  await addRow(page, "Rapat")
  await fill(page, "Date", "Rapat", `${month}-10`)
  await addRow(page, "Ide")
  await addView(page, "Calendar")
  await expect(day(page, `${month}-10`).getByRole("link")).toHaveText(["Rapat"])
  await expect(undated(page).getByRole("link")).toHaveText(["Ide"])

  await drag(
    page,
    undated(page).getByRole("link", { name: "Ide" }),
    day(page, `${month}-17`)
  )
  await expect(day(page, `${month}-17`).getByRole("link")).toHaveText(["Ide"])
  await drag(
    page,
    page.getByRole("link", { name: "Rapat" }),
    day(page, `${month}-18`)
  )
  await expect(day(page, `${month}-18`).getByRole("link")).toHaveText(["Rapat"])
  // Tanpa isi, daftarnya tidak memakan tempat; tombolnya menerima jatuhan.
  await expect(undated(page)).toHaveCount(0)
  const button = page.getByRole("button", { name: /^No Date/ })
  await drag(page, page.getByRole("link", { name: "Ide" }), button)
  await expect(undated(page).getByRole("link")).toHaveText(["Ide"])

  await expectSaved(page)
  await page.reload()
  await expect(day(page, `${month}-18`).getByRole("link")).toHaveText(["Rapat"])
  await expect(undated(page).getByRole("link")).toHaveText(["Ide"])
  await button.click()
  await expect(undated(page)).toHaveCount(0)
  await page.getByRole("button", { name: "Table", exact: true }).click()
  await expect(cell(page, "Date", "Rapat")).toHaveText(/^[A-Z][a-z]{2} 18, /)
  await expect(cell(page, "Date", "Ide")).toHaveText("")
})

test("menambah di kalender, hari yang penuh, dan pindah bulan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Acara")
  await addView(page, "Calendar")
  const target = day(page, `${month}-15`)
  await target.hover()
  await target.getByRole("button", { name: "Add row on" }).click()
  for (const name of ["Satu", "Dua", "Tiga", "Empat", "Lima"]) {
    await target.getByLabel("Add row on").fill(name)
    await page.keyboard.press("Enter")
    await expect(target.getByLabel("Add row on")).toHaveValue("")
  }
  await page.keyboard.press("Escape")
  await expect(target.getByRole("link")).toHaveCount(4)
  await target.getByRole("button", { name: "1 more" }).click()
  await expect(target.getByRole("link")).toHaveText([
    "Satu",
    "Dua",
    "Tiga",
    "Empat",
    "Lima",
  ])
  await expect(page.locator('[aria-current="date"]')).toHaveCount(1)

  // Bulan yang dibuka tetap sama setelah melihat isi baris.
  const heading = page.getByRole("heading", { level: 2 }).first()
  await page.getByRole("button", { name: "Next month" }).click()
  const next = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 12))
  const nextDay = next.toISOString().slice(0, 10)
  await day(page, nextDay).hover()
  await day(page, nextDay).getByRole("button").click()
  await day(page, nextDay).getByRole("textbox").fill("Nanti")
  await page.keyboard.press("Enter")
  const title = (await heading.textContent())!
  await day(page, nextDay).getByRole("link", { name: "Nanti" }).click()
  await expect(titleBox(panel(page))).toHaveValue("Nanti")
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  await expect(heading).toHaveText(title)
  await page.getByRole("button", { name: "Today" }).click()
  await expect(target.getByRole("link").first()).toHaveText("Satu")

  // "Baru" di kalender memakai tanggal hari ini dan langsung dibuka.
  await page.getByRole("button", { name: "New", exact: true }).click()
  await expect(titleBox(panel(page))).toHaveValue("")
  await expect(cell(page, "Date", "Untitled")).not.toHaveText("")
})

test("rentang tampil di setiap harinya dan digeser utuh", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Cuti")
  await addRow(page, "Liburan")
  await cell(page, "Date", "Liburan").dblclick()
  await page.getByLabel("Date, Liburan", { exact: true }).fill(`${month}-10`)
  await page.getByRole("checkbox", { name: "End date" }).click()
  await page.locator('input[aria-label="End date"]').fill(`${month}-12`)
  await page.getByRole("checkbox", { name: "Include time" }).click()
  await page.getByRole("button", { name: "Save" }).click()
  await addView(page, "Calendar")
  const on = (date: string) => day(page, `${month}-${date}`).getByRole("link")
  await expect(on("10")).toHaveText(["9:00 AMLiburan"])
  await expect(on("12")).toHaveText(["Liburan"])
  await expect(on("13")).toHaveCount(0)

  // Dipegang di hari kedua, jadi awalnya ikut bergeser sejauh yang sama.
  await drag(page, on("11"), day(page, `${month}-18`))
  await expect(on("10")).toHaveCount(0)
  await expect(on("17")).toHaveText(["9:00 AMLiburan"])
  await expect(on("19")).toHaveText(["Liburan"])
  await expectSaved(page)
  await page.reload()
  await expect(on("19")).toHaveText(["Liburan"])
  await drag(page, on("19"), page.getByRole("button", { name: /^No Date/ }))
  await expect(undated(page).getByRole("link")).toHaveText(["Liburan"])
})

test("seluruh minggu terlihat di tempat yang sempit", async ({ page }) => {
  // Kira-kira selebar kalender di dalam kolom halaman yang lebar.
  await page.setViewportSize({ width: 1010, height: 1000 })
  await signIn(page)
  await createTable(page, "Schedule")
  await addView(page, "Calendar")
  const grid = page.getByText("Sat", { exact: true }).locator("../..")
  await expect(grid).toBeVisible()
  const { hidden, width } = await grid.evaluate((e) => ({
    hidden: e.scrollWidth - e.clientWidth,
    width: e.clientWidth,
  }))
  expect(width).toBeLessThan(700)
  expect(hidden).toBeLessThanOrEqual(0)
})
