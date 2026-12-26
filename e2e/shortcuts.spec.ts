import { expect } from "@playwright/test"
import { createPage, editor, expectSaved, signIn, test } from "./helpers"

test("daftar pintasan dan keterangan tombol ikon", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Catatan", "satu")
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" })
  await page.keyboard.press("Control+/")
  await expect(dialog).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await page.getByRole("button", { name: "Account menu" }).click()
  await page.getByRole("menuitem", { name: "Keyboard shortcuts" }).click()
  await expect(dialog).toContainText("Search pages")
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)

  const tip = page.locator("[data-slot=tooltip-content]")
  const star = page.getByRole("button", { name: "Add to Favorites" })
  await star.hover()
  await expect(tip).toHaveText("Add to Favorites")
  await page.mouse.move(600, 500)
  await expect(tip).toHaveCount(0)
  // Tombol yang menunya terbuka tidak perlu dijelaskan lagi.
  const menu = page.getByRole("button", { name: "Page menu", exact: true })
  await menu.click()
  await expect(page.getByRole("menu")).toBeVisible()
  await page.waitForTimeout(600)
  await expect(tip).toHaveCount(0)
  await page.keyboard.press("Escape")
})

test("pintasan tulisan yang tercantum memang bekerja", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Catatan", "satu")
  const text = editor(page).getByText("satu", { exact: true })
  await text.click()
  for (const [keys, block] of [
    ["Control+Alt+1", "heading"],
    ["Control+Shift+7", "numberedListItem"],
    ["Control+Shift+8", "bulletListItem"],
    ["Control+Shift+9", "checkListItem"],
    ["Control+Alt+0", "paragraph"],
  ]) {
    await page.keyboard.press(keys)
    await expect(
      editor(page).locator(`[data-content-type="${block}"]`).first()
    ).toHaveText("satu")
  }

  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("dua")
  const blocks = editor(page).locator("[data-content-type]").filter({
    hasText: /./,
  })
  await expect(blocks).toHaveText(["satu", "dua"])
  await page.keyboard.press("Control+Shift+ArrowUp")
  await expect(blocks).toHaveText(["dua", "satu"])
  await page.keyboard.press("Control+Shift+ArrowDown")
  await expect(blocks).toHaveText(["satu", "dua"])

  await page.keyboard.press("Shift+Home")
  for (const [keys, tag] of [
    ["Control+b", "strong"],
    ["Control+i", "em"],
    ["Control+u", "u"],
    ["Control+Shift+S", "s"],
    ["Control+e", "code"],
  ]) {
    await page.keyboard.press(keys)
    await expect(editor(page).locator(tag)).toHaveText("dua")
    await page.keyboard.press("Control+z")
    await expect(editor(page).locator(tag)).toHaveCount(0)
    await page.keyboard.press("Control+Shift+Z")
    await expect(editor(page).locator(tag)).toHaveText("dua")
    await page.keyboard.press(keys)
    await expect(editor(page).locator(tag)).toHaveCount(0)
  }
  await page.keyboard.press("Control+k")
  await page.getByPlaceholder(/url/i).fill("https://example.com")
  await page.keyboard.press("Enter")
  await expect(editor(page).getByRole("link", { name: "dua" })).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expectSaved(page)
})
