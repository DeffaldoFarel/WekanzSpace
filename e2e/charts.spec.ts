import { readFileSync } from "node:fs"
import { devices, expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createTable,
  expectSaved,
  openOption,
  paste,
  pickOption,
  signIn,
  test,
} from "./helpers"

const now = new Date()
/** Tanggal 1 bulan ini, atau `ago` bulan sebelumnya; selalu sudah lewat. */
const month = (ago: number) => {
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth() - ago, 1))
  return date.toISOString().slice(0, 10)
}

/** Tabel Belanja dengan status, tanggal, dan dua angka. */
async function shopping(page: Page) {
  await signIn(page)
  const url = await createTable(page, "Belanja")
  await addColumn(page, "Number", "Keluar")
  await addColumn(page, "Number", "Masuk")
  await addRow(page, "x")
  await cell(page, "Name", "x").focus()
  await paste(
    page,
    [
      ["Beras", "Done", month(1), "60", "100"],
      ["Telur", "Not started", month(1), "40", "50"],
      ["Kopi", "Done", month(0), "150", "200"],
    ]
      .map((cells) => cells.join("\t"))
      .join("\n")
  )
  await expect(page.getByText(/^Pasted/)).toBeVisible()
  await addView(page, "Chart")
  await openOption(page, "Chart settings")
  await choose(page, "What to measure", "Keluar")
  return url
}
const choose = (page: Page, label: string, option: string) =>
  pickOption(page.getByLabel(label, { exact: true }), option)
const kind = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Chart type" })
    .getByRole("button", { name })
    .click()
const close = async (page: Page) => {
  await page.keyboard.press("Escape")
  await expect(page.getByRole("group", { name: "Chart type" })).toHaveCount(0)
}
const bars = (page: Page) =>
  page.getByRole("list", { name: "Bars" }).getByRole("listitem")
const plot = (page: Page) => page.getByRole("img", { name: / chart, / })
const heading = (page: Page, name: string) =>
  expect(page.getByRole("heading", { name, exact: true })).toBeVisible()

test("hitungan kembali setelah melewati lingkaran", async ({ page }) => {
  await shopping(page)
  await choose(page, "Calculation", "Average")
  await heading(page, "Average Keluar by Status")
  await kind(page, "Pie")
  await heading(page, "Sum Keluar by Status")
  await kind(page, "Bar")
  await heading(page, "Average Keluar by Status")
})

test("batang, garis, dan potongan membuka baris di baliknya", async ({
  page,
}) => {
  await shopping(page)
  await close(page)
  await bars(page).filter({ hasText: "Done" }).getByRole("button").click()
  const dialog = page.getByRole("dialog", { name: "Done" })
  await expect(dialog).toContainText("2 rows")
  await expect(
    dialog.getByRole("list", { name: "Rows" }).getByRole("button")
  ).toHaveText([/Beras\s*60/, /Kopi\s*150/])
  await dialog.getByRole("button", { name: /Kopi/ }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/row=/)
  await page.goBack()

  // Dibagi lagi: yang diklik hanya bagiannya.
  await openOption(page, "Chart settings")
  await choose(page, "Group by", "Date")
  await choose(page, "Split by", "Status")
  await close(page)
  await expect(
    page.getByRole("list", { name: "Legend" }).getByRole("listitem")
  ).toHaveText(["Not started", "Done"])
  await plot(page).locator("[data-series='0']").first().click()
  await expect(page.getByRole("dialog")).toContainText("Not started")
  await expect(page.getByRole("dialog")).toContainText("1 row")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  // Papan ketik membaca semuanya, lalu Enter membuka barisnya.
  await plot(page).focus()
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  const reading = plot(page).getByRole("status")
  await expect(reading).toContainText("100")
  await expect(reading).toContainText("Not started40")
  await expect(reading).toContainText("Done60")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("dialog")).toContainText("2 rows")
})

test("urutan, kelompok, warna, arah, dan target", async ({ page }) => {
  await shopping(page)
  await expect(page.getByRole("button", { name: "Sort" })).toHaveCount(0)
  await choose(page, "Group by", "Name")
  await expect(bars(page)).toHaveText(["Kopi150", "Beras60", "Telur40"])
  await choose(page, "Order", "Smallest first")
  await expect(bars(page)).toHaveText(["Telur40", "Beras60", "Kopi150"])
  await page.getByRole("button", { name: "Groups" }).click()
  await page.getByRole("checkbox", { name: "Beras" }).click()
  await expect(bars(page)).toHaveText(["Telur40", "Kopi150"])
  await expect(page.getByText("1 group hidden.")).toBeVisible()

  await page.getByLabel("Target", { exact: true }).fill("120")
  await page.keyboard.press("Enter")
  await expect(page.getByText("Target 120")).toBeVisible()
  await choose(page, "Color", "Purple")
  await choose(page, "Direction", "Vertical")
  await page.getByRole("switch", { name: "Show values" }).click()
  await choose(page, "Size", "Large")
  await close(page)
  await expect(plot(page).locator("path").first()).toHaveAttribute(
    "style",
    /--chart-purple/
  )
  await expect(plot(page).locator("text", { hasText: /^150$/ })).toHaveCount(2)
  expect((await plot(page).boundingBox())!.height).toBe(380)
  await expectSaved(page)
  await page.reload()
  await expect(page.getByText("Target 120")).toBeVisible()
  await expect(plot(page)).toBeVisible()
})

test("dua ukuran, jumlah berjalan, kuartal, dan hari", async ({ page }) => {
  await shopping(page)
  await choose(page, "Group by", "Date")
  await choose(page, "Also measure", "Masuk")
  await kind(page, "Area")
  await heading(page, "Sum Keluar and Sum Masuk by month")
  await page.getByRole("switch", { name: "Running total" }).click()
  await heading(page, "Running sum Keluar and Sum Masuk by month")
  await close(page)
  await page.getByRole("button", { name: "Show the numbers" }).click()
  await expect(page.getByRole("row").last()).toHaveText(/250\s*350$/)
  await openOption(page, "Chart settings")
  await choose(page, "By", "quarter")
  await expect(page.getByRole("row").last()).toHaveText(/^Q\d \d{4}/)
  await choose(page, "By", "day of the week")
  await expect(page.getByRole("switch", { name: "Running total" })).toHaveCount(
    0
  )
  await expect(page.getByRole("row")).toHaveCount(8)
})

test("satu angka dibanding bulan lalu, dengan target", async ({ page }) => {
  await shopping(page)
  await kind(page, "Number")
  await choose(page, "Compare with", "Previous month")
  const number = page.getByRole("region", { name: "Sum Keluar this month" })
  await expect(number).toContainText("150")
  await expect(number).toContainText("▲ 50% from 100 in")
  await page.getByLabel("Target", { exact: true }).fill("200")
  await page.keyboard.press("Enter")
  await expect(number).toContainText("75% of 200")
  await close(page)
  await number.getByRole("button", { name: /show rows/ }).click()
  await expect(page.getByRole("dialog")).toContainText("1 row")
})

test("sebar membuka barisnya, dan grafik disimpan sebagai gambar", async ({
  page,
}) => {
  await shopping(page)
  await kind(page, "Scatter")
  await choose(page, "Horizontal axis", "Masuk")
  await choose(page, "Color by", "Status")
  await close(page)
  await heading(page, "Keluar by Masuk")
  await expect(plot(page).locator("circle")).toHaveCount(3)
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Save as image" }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe("Keluar by Masuk.png")
  const data = readFileSync(await file.path())
  expect(data.subarray(1, 4).toString()).toBe("PNG")
  expect(data.readUInt32BE(16)).toBeGreaterThan(800)

  await plot(page).locator("circle").last().hover()
  await expect(plot(page).getByRole("status")).toContainText("Keluar: 150")
  await plot(page).locator("circle").last().click()
  await expect(page).toHaveURL(/row=/)
})

const { userAgent } = devices["Pixel 7"]
test.describe("di ponsel", () => {
  test.use({
    userAgent,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 1280, height: 780 },
  })
  test("titik yang disentuh tetap terbaca dan membuka barisnya", async ({
    page,
  }) => {
    await shopping(page)
    await kind(page, "Line")
    await choose(page, "Group by", "Date")
    await close(page)
    await expectSaved(page)
    await page.setViewportSize({ width: 390, height: 780 })
    await page.reload()
    await expect(plot(page)).toBeVisible()
    const box = (await plot(page).boundingBox())!
    const y = box.y + 90
    const reading = plot(page).getByRole("status")
    await page.touchscreen.tap(box.x + box.width - 40, y)
    await expect(reading).toContainText("150")

    // Jari yang digeser membaca titik yang dilewatinya.
    const touch = await page.context().newCDPSession(page)
    const send = (type: string, x?: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type: type as "touchStart",
        touchPoints: x === undefined ? [] : [{ x, y }],
      })
    await send("touchStart", box.x + box.width - 40)
    for (let step = 1; step <= 5; step++) {
      await send("touchMove", box.x + box.width - 40 - step * 40)
      // Secepat jari sungguhan; yang dilempar membuat ketukan berikutnya batal.
      await page.waitForTimeout(60)
    }
    await expect(reading).toContainText("100")
    await page.waitForTimeout(200)
    await send("touchEnd")
    await expect(reading).toContainText("100")
    await reading.getByRole("button", { name: "Show 2 rows" }).tap()
    await expect(page.getByRole("dialog")).toContainText("2 rows")
    await page.getByRole("button", { name: "Close" }).tap()
    await page.getByRole("heading", { name: /Keluar by month/ }).tap()
    await expect(reading).toHaveCount(0)
  })
})
