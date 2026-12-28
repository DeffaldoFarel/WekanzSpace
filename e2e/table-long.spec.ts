import { expect, type Page } from "@playwright/test"
import {
  addRow,
  cell,
  createTable,
  expectSaved,
  paste,
  signIn,
  test,
} from "./helpers"

const drawn = (page: Page) => page.locator("tbody tr[data-row]")
const focusedRow = (page: Page) =>
  page.evaluate(
    () =>
      document.activeElement
        ?.closest("tr")
        ?.querySelector("[data-name] [data-cell]")?.textContent
  )

test("tabel panjang hanya menggambar baris di sekitar layar", async ({
  page,
}) => {
  // Ratusan baris butuh waktu bila tes lain berjalan bersamaan.
  test.slow()
  await signIn(page)
  await createTable(page, "Panjang")
  await addRow(page, "x")
  await cell(page, "Name", "x").focus()
  await paste(
    page,
    Array.from({ length: 400 }, (_, i) => `Baris ${i + 1}`).join("\n")
  )
  await expect(page.getByText("Pasted 400 cells.")).toBeVisible()
  await expectSaved(page)
  await page.reload()
  await expect(drawn(page)).toHaveCount(100)
  for (const more of [300, 200, 100]) {
    const button = page.getByRole("button", { name: /^Show 100 more rows/ })
    await button.click()
    await expect(button).toHaveCount(more > 100 ? 1 : 0)
  }
  // Semuanya sudah dimuat, tetapi yang jauh hanya ada tempatnya.
  expect(await drawn(page).count()).toBeLessThan(200)
  const height = await page
    .locator("table")
    .evaluate((table) => table.offsetHeight)
  expect(height).toBeGreaterThan(400 * 36)

  // Digulir ke ujung dan kembali.
  await page.getByRole("button", { name: "New row" }).scrollIntoViewIfNeeded()
  await expect(cell(page, "Name", "Baris 400")).toBeVisible()
  await expect(cell(page, "Name", "Baris 1")).toHaveCount(0)

  // Panah berjalan melewati batas potongannya.
  await cell(page, "Name", "Baris 398").focus()
  for (let step = 0; step < 90; step++) await page.keyboard.press("ArrowUp")
  expect(await focusedRow(page)).toBe("Baris 308")
  await expect(cell(page, "Name", "Baris 308")).toBeInViewport()

  // Sel yang fokus tetap ada walau halamannya digulir jauh.
  await page.locator("table").evaluate((table) => {
    let box: Element | null = table
    while (box && box.scrollHeight <= box.clientHeight + 1000)
      box = box.parentElement
    ;(box ?? document.documentElement).scrollTop = 0
  })
  await expect(cell(page, "Name", "Baris 1")).toBeInViewport()
  expect(await focusedRow(page)).toBe("Baris 308")
  await page.keyboard.press("ArrowDown")
  expect(await focusedRow(page)).toBe("Baris 309")
  await expect(cell(page, "Name", "Baris 309")).toBeInViewport()

  // Memilih, menyalin, dan mengosongkan juga berlaku untuk yang tidak digambar.
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Delete")
  await expect(page.getByText(/^Cleared 92 cells/)).toBeVisible()
  await page.keyboard.press("Control+z")
  await expect(cell(page, "Name", "Baris 309")).toBeVisible()

  // Baris baru langsung bisa diketik.
  await page.getByRole("button", { name: "New row" }).click()
  await page.keyboard.type("Terakhir")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Name", "Terakhir")).toBeInViewport()
})
