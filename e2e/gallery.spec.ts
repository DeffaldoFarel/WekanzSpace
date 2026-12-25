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
  await options.getByLabel("Card preview").selectOption("Page content")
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
  await options.getByLabel("Card size").selectOption("Large")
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
  await options.getByLabel("Card preview").selectOption("None")
  await expect(image).toHaveCount(0)
  await expect(page.locator("[data-preview]")).toHaveCount(0)
})
