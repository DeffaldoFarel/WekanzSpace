import { devices, expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  createPage,
  createTable,
  editor,
  expectSaved,
  fill,
  register,
  test,
} from "./helpers"

const { userAgent, hasTouch, isMobile } = devices["Pixel 7"]
// Mendaftar dan menyiapkan isinya di layar lebar, lalu dibuka selebar ponsel.
test.use({
  userAgent,
  hasTouch,
  isMobile,
  viewport: { width: 1280, height: 780 },
})

const PHONE = { width: 390, height: 780 }
/** Papan ketik Android memendekkan halamannya. */
const TYPING = { width: 390, height: 440 }

/** Dibuka ulang, supaya sidebar layar lebarnya tertutup. */
async function onPhone(page: Page) {
  await expectSaved(page)
  await page.setViewportSize(PHONE)
  await page.reload()
}

const inView = (y: number, height: number) => y >= 0 && y + height <= 440 - 44

test("bilah di atas papan ketik menambah, mengurutkan, dan mengurungkan", async ({
  page,
}) => {
  await register(page)
  const lines = Array.from({ length: 16 }, (_, i) => `Baris ${i + 1}`)
  await createPage(page, "Catatan", lines.join("\n"))
  await onPhone(page)
  const last = editor(page).getByText("Baris 16")
  await last.tap()
  await expect(page.getByRole("button", { name: "Add a block" })).toHaveCount(0)
  await page.setViewportSize(TYPING)

  const tool = (name: string) => page.getByRole("button", { name, exact: true })
  await expect(tool("Add a block")).toBeVisible()
  // Yang sedang ditulis tidak tertutup bilahnya.
  await expect(async () => {
    const box = (await last.boundingBox())!
    expect(inView(box.y, box.height)).toBe(true)
  }).toPass()

  await tool("Move up").tap()
  await expect(editor(page)).toContainText("Baris 14Baris 16Baris 15")
  await tool("Undo").tap()
  await expect(editor(page)).toContainText("Baris 15Baris 16")

  await tool("Add a block").tap()
  const option = page.getByRole("option", {
    name: "Heading 2",
    exact: true,
  })
  await expect(option).toBeVisible()
  expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(40)
  await option.tap()
  await page.keyboard.type("Bagian")
  const heading = editor(page).getByText("Bagian")
  // Judul di dalam tulisan tidak lebih besar dari judul halamannya.
  const size = await heading.evaluate((e) =>
    parseFloat(getComputedStyle(e).fontSize)
  )
  expect(size).toBeLessThan(30)
  await expect(async () => {
    const box = (await heading.boundingBox())!
    expect(inView(box.y, box.height)).toBe(true)
  }).toPass()
  await expectSaved(page)
})

test("kalender muat di layar ponsel dan isi harinya dibaca di bawahnya", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Acara")
  await addRow(page, "Rapat")
  const day = new Date()
  const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-15`
  await fill(page, "Date", "Rapat", iso)
  await addView(page, "Calendar")
  await onPhone(page)

  const grid = page.getByRole("button", { name: /15, \d{4}, 1 row$/ })
  await expect(grid).toHaveCount(1)
  await grid.tap()
  await expect(grid).toHaveAttribute("aria-pressed", "true")
  const list = page.getByRole("region", { name: / 15, \d{4}$/ })
  await expect(list.getByRole("link", { name: "Rapat" })).toBeVisible()
  await list.getByRole("button", { name: /^Add row on/ }).tap()
  await page.keyboard.type("Servis")
  await page.keyboard.press("Enter")
  await expect(list.getByRole("link", { name: "Servis" })).toBeVisible()
  await expect(
    page.getByRole("button", { name: /15, \d{4}, 2 rows$/ })
  ).toBeVisible()

  const next = (await page
    .getByRole("button", { name: "Next month" })
    .boundingBox())!
  expect(next.x + next.width).toBeLessThanOrEqual(390)
  const saturday = (await page.getByText("Sat", { exact: true }).boundingBox())!
  expect(saturday.x + saturday.width).toBeLessThanOrEqual(390)
})

test("menahan kartu di papan tidak membuka halamannya", async ({ page }) => {
  await register(page)
  await createTable(page, "Tugas")
  await addColumn(page, "Select", "Status")
  await addRow(page, "Cuci mobil")
  await addView(page, "Board")
  await onPhone(page)
  const card = page.getByRole("link", { name: "Cuci mobil" })
  const url = page.url()
  const box = (await card.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const touch = await page.context().newCDPSession(page)
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  })
  await page.waitForTimeout(600)
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  })
  await page.waitForTimeout(400)
  expect(page.url()).toBe(url)
  await card.tap()
  await expect(page).not.toHaveURL(url)
})
