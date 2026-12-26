import { expect, type Page } from "@playwright/test"
import {
  addRow,
  addView,
  cell,
  createTable,
  editor,
  expectSaved,
  openOption,
  signIn,
  test,
  uploadImage,
  pickOption,
} from "./helpers"

const closePanel = (page: Page) =>
  page.getByRole("button", { name: "Close panel" }).click()

test("kartu galeri ditampilkan sesuai pengaturannya", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Catatan")
  for (const name of ["Tulisan", "Gambar", "Kosong"]) await addRow(page, name)
  await cell(page, "Status", "Tulisan").dblclick()
  await page.getByRole("option", { name: "Done" }).click()

  const card = (name: string) =>
    page.locator("article li").filter({ hasText: name })
  await addView(page, "Gallery")
  await expect(card("Kosong")).toBeVisible()
  const plain = (await card("Kosong").boundingBox())!

  // Isi halamannya menjadi pratinjau, dan ikut berubah saat ditulis.
  await openOption(page, "Cards")
  const options = page.getByRole("dialog", { name: "Cards" })
  await pickOption(options.getByLabel("Card preview"), "Page content")
  await page.keyboard.press("Escape")
  await card("Tulisan").getByRole("link").click()
  await editor(page).last().click()
  await page.keyboard.type("# Belanja")
  await page.keyboard.press("Enter")
  await page.keyboard.type("- telur dan susu")
  await expect(card("Tulisan").locator("[data-preview]")).toContainText(
    "telur dan susu"
  )
  await expectSaved(page)
  await closePanel(page)

  await card("Gambar").getByRole("link").click()
  await editor(page).last().click()
  await uploadImage(page)
  await expectSaved(page)
  await closePanel(page)
  const image = card("Gambar").locator("img")
  await expect(image).toHaveCSS("object-fit", "cover")

  await openOption(page, "Cards")
  await options.getByRole("switch", { name: "Fit image" }).click()
  await expect(image).toHaveCSS("object-fit", "contain")
  await pickOption(options.getByLabel("Card size"), "Large")
  await expect
    .poll(async () => (await card("Kosong").boundingBox())!.width)
    .toBeGreaterThan(plain.width)
  await options.getByRole("button", { name: "Compact" }).click()
  await expect(
    options.getByRole("button", { name: "Compact" })
  ).toHaveAttribute("aria-pressed", "true")
  await expect(card("Tulisan").locator("dl")).toHaveCSS("flex-direction", "row")
  await page.keyboard.press("Escape")

  // Semuanya diingat.
  await expectSaved(page)
  await page.reload()
  await expect(image).toHaveCSS("object-fit", "contain")
  await expect(card("Tulisan").locator("[data-preview]")).toContainText(
    "Belanja"
  )

  await openOption(page, "Cards")
  await pickOption(options.getByLabel("Card preview"), "None")
  await expect(image).toHaveCount(0)
  await expect(page.locator("[data-preview]")).toHaveCount(0)
})

test("galeri membuka kartu di tempat pilihannya dan memuat sebagian", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Buku")
  for (let n = 1; n <= 12; n++) await addRow(page, `Buku ${n}`)
  await addView(page, "Gallery")
  const cards = page.locator("article li").filter({ hasText: /^Buku \d/ })
  await expect(cards).toHaveCount(12)

  await openOption(page, "Cards")
  const options = page.getByRole("dialog", { name: "Cards" })
  await pickOption(options.getByLabel("Load limit"), "10 cards")
  await pickOption(options.getByLabel("Open pages in"), "Center peek")
  await page.keyboard.press("Escape")
  await expect(cards).toHaveCount(10)

  // Di tengah layar, dan halaman di belakangnya tidak bisa dipakai.
  const first = page.getByRole("link", { name: "Buku 1", exact: true })
  const center = page.getByRole("dialog", { name: "Opened row" })
  await first.click()
  await expect(center.getByLabel("Page title")).toHaveValue("Buku 1")
  await expect(center).toBeFocused()
  const box = (await center.boundingBox())!
  const { width } = page.viewportSize()!
  expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2)
  await center.getByRole("button", { name: "Next row" }).click()
  await expect(center.getByLabel("Page title")).toHaveValue("Buku 2")
  await page.reload()
  await expect(center.getByLabel("Page title")).toHaveValue("Buku 2")
  await page.keyboard.press("Escape")
  await expect(center).toHaveCount(0)

  await first.click()
  await expect(center).toBeVisible()
  await page.getByTestId("peek-backdrop").click({ position: { x: 5, y: 5 } })
  await expect(center).toHaveCount(0)
  await expect(first).toBeFocused()

  // Menu barisnya tetap bisa membukanya di samping.
  await first.click({ button: "right" })
  await page.getByRole("menuitem", { name: "Open in side peek" }).click()
  await expect(
    page.getByRole("complementary", { name: "Opened row" })
  ).toBeVisible()
  await closePanel(page)

  // Kartu baru tetap tampil walau melewati batasnya.
  await page.getByRole("button", { name: "New row" }).click()
  await expect(center.getByLabel("Page title")).toBeFocused()
  await page.keyboard.type("Buku 13")
  await center.getByRole("button", { name: "Close panel" }).click()
  await expect(cards).toHaveCount(11)
  await expect(cards.last()).toHaveText(/^Buku 13/)
  await page.getByRole("button", { name: "Show 2 more rows" }).click()
  await expect(cards).toHaveCount(13)

  await openOption(page, "Cards")
  await pickOption(options.getByLabel("Open pages in"), "Full page")
  await page.keyboard.press("Escape")
  await first.click()
  await expect(page.getByLabel("Page title")).toHaveValue("Buku 1")
  await expect(page).not.toHaveURL(/row=/)
})
