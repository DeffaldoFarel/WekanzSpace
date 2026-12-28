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

test("daftar blok memenuhi layar dan batal tidak mengubah apa pun", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Catatan", "Pertama")
  await onPhone(page)
  const lines = editor(page).locator("[data-content-type=paragraph]")
  await expect(lines.first()).toHaveText("Pertama")
  const before = await lines.count()
  const write = async () => {
    await page.setViewportSize(PHONE)
    await lines.first().tap()
    await page.setViewportSize(TYPING)
    await page.getByRole("button", { name: "Add a block" }).tap()
    // Fokusnya lepas dari tulisan, jadi papan ketiknya turun.
    await expect(list).toBeVisible()
    await expect(editor(page)).not.toBeFocused()
    await page.setViewportSize(PHONE)
  }
  const list = page.getByRole("dialog", { name: "Add a block" })
  await write()
  await expect(async () => {
    const box = (await list.boundingBox())!
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 390, 780])
  }).toPass()
  const shown = await list
    .getByRole("option")
    .evaluateAll(
      (all) => all.filter((e) => e.getBoundingClientRect().bottom <= 780).length
    )
  expect(shown).toBeGreaterThan(12)
  await list.getByRole("button", { name: "Cancel" }).tap()
  await expect(list).toHaveCount(0)
  await expect(lines).toHaveCount(before)
  await expect(editor(page)).toBeFocused()

  // Dicari, lalu menulis langsung di bloknya.
  await write()
  await list.getByRole("combobox").fill("quote")
  await list.getByRole("option", { name: "Quote", exact: true }).tap()
  await expect(list).toHaveCount(0)
  await page.keyboard.type("Kata bijak")
  await expect(editor(page).locator("[data-content-type=quote]")).toHaveText(
    "Kata bijak"
  )
  await expect(lines.first()).toHaveText("Pertama")

  // Yang disisipkan di dalam kalimat masuk ke tempat kursornya.
  await write()
  await list.getByRole("option", { name: "Date or page mention" }).tap()
  await page.getByRole("option", { name: /^Today/ }).tap()
  await expect(lines.first()).toHaveText(/^PertamaToday\s*$/)
  await expectSaved(page)
})

test("papan ketik ditutup dari bilahnya", async ({ page }) => {
  await register(page)
  await createPage(page, "Catatan", "Pertama")
  await onPhone(page)
  await editor(page).getByText("Pertama").tap()
  await page.setViewportSize(TYPING)
  const hide = page.getByRole("button", { name: "Hide keyboard" })
  // Terlihat tanpa menggeser bilahnya.
  const box = (await hide.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  await hide.tap()
  await expect(editor(page)).not.toBeFocused()
  await expect(hide).toHaveCount(0)
})

test("kotak centang mudah disentuh dan dibacakan dengan tulisannya", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Belanja")
  await editor(page).click()
  await page.keyboard.type("[] Beli galon")
  await onPhone(page)
  const box = page.getByRole("checkbox", { name: "Beli galon" })
  await expect(box).not.toBeChecked()
  // Sedikit di luar kotaknya.
  const { x, y } = (await box.boundingBox())!
  await page.touchscreen.tap(x - 8, y + 12)
  await expect(box).toBeChecked()
  await expect(editor(page)).not.toBeFocused()
  await box.tap()
  await expect(box).not.toBeChecked()
  await expectSaved(page)
})

test("pencarian memenuhi layar ponsel", async ({ page }) => {
  await register(page)
  await createPage(page, "Catatan rapat mingguan bersama seluruh tim kantor")
  await onPhone(page)
  await page.getByRole("button", { name: "Open sidebar" }).tap()
  // Baris dan tombolnya cukup besar untuk jari.
  const more = page.getByRole("button", { name: /^Catatan.* menu$/ })
  const size = (await more.boundingBox())!
  expect(size.width).toBeGreaterThanOrEqual(40)
  expect(size.height).toBeGreaterThanOrEqual(44)
  await page.getByRole("button", { name: "Search" }).tap()
  const search = page.getByRole("dialog", { name: "Search pages" })
  await expect(search.getByRole("combobox")).toBeFocused()
  await expect(async () => {
    const box = (await search.boundingBox())!
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 390, 780])
  }).toPass()
  await search.getByRole("button", { name: "Cancel" }).tap()
  await expect(search).toHaveCount(0)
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
