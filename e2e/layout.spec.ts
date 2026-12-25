import { devices, expect } from "@playwright/test"
import {
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  signIn,
  test,
  trashRow,
} from "./helpers"

test("menu baris menggandakan, memilih, dan membuang", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  await addRow(page, "Gula")
  const menu = async (item: string) => {
    await page.getByRole("button", { name: "Move Beras", exact: true }).click()
    await page.getByRole("menuitem", { name: item }).click()
  }
  await menu("Duplicate")
  await expect(
    page.locator("tbody").getByText("Beras (copy)", { exact: true })
  ).toBeVisible()
  await menu("Select")
  await expect(page.getByText("1 selected")).toBeVisible()
  await page.getByRole("button", { name: "Clear selection" }).click()
  await trashRow(page, "Gula")
  await expect(cell(page, "Name", "Gula")).toHaveCount(0)
  await expectSaved(page)
})

test("pencarian menunjukkan letak halaman, Trash bisa dicari", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Rumah", "Isi")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/page")
  await page.getByRole("option", { name: "Page", exact: true }).click()
  await page.getByLabel("Page title").fill("Catatan")
  await expectSaved(page)
  await page.keyboard.press("Control+k")
  const dialog = page.getByRole("dialog")
  await dialog.getByPlaceholder(/^Search page/).fill("catatan")
  await expect(dialog.getByRole("option")).toContainText("CatatanRumahToday")
  await page.keyboard.press("Escape")

  await createPage(page, "Resep")
  for (const name of ["Resep", "Catatan"]) {
    await page.keyboard.press("Control+k")
    await dialog.getByPlaceholder(/^Search page/).fill(name)
    await dialog.getByRole("option").first().click()
    await expect(page.getByLabel("Page title")).toHaveValue(name)
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Page menu" })
      .click()
    await page.getByRole("menuitem", { name: "Move to Trash" }).click()
    await expect(page.getByText("This page is in the Trash.")).toBeVisible()
  }
  await page.getByRole("link", { name: "Trash", exact: true }).click()
  await expect(page.getByText("from Rumah")).toBeVisible()
  await page.getByLabel("Search Trash").fill("resep")
  await expect(page.getByText("from Rumah")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Restore" })).toHaveCount(1)
})

test("lebar sidebar bisa diatur dan diingat", async ({ page }) => {
  await signIn(page)
  const edge = page.getByRole("separator", { name: "Resize sidebar" })
  const box = (await edge.boundingBox())!
  await page.mouse.move(box.x + 4, 300)
  await page.mouse.down()
  await page.mouse.move(box.x + 84, 300, { steps: 4 })
  await page.mouse.up()
  await expect(edge).toHaveAttribute("aria-valuenow", "336")
  await page.reload()
  await expect(edge).toHaveAttribute("aria-valuenow", "336")
  await edge.dblclick()
  await expect(edge).toHaveAttribute("aria-valuenow", "256")
})

test("halaman kosong menawarkan awal, dan menu / mengingat pilihan", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Awal")
  const start = page.getByRole("region", { name: "Get started with" })
  await start.getByRole("button", { name: "Meeting notes" }).click()
  await expect(start).toHaveCount(0)
  await expect(editor(page)).toContainText("Agenda")

  await createPage(page, "Tabel")
  await start.getByRole("button", { name: "Board", exact: true }).click()
  await expect(page.locator(".database-block")).toBeVisible()
  await expect(start).toHaveCount(0)

  await createPage(page, "Menu")
  await editor(page).click()
  await page.keyboard.type("/callout")
  await page.getByRole("option", { name: "Callout" }).click()
  await page.keyboard.type("Isi")
  await expectSaved(page)
  await createPage(page, "Lain")
  await editor(page).click()
  await page.keyboard.type("/")
  await expect(page.getByText("Recently used")).toBeVisible()
  await expect(page.getByRole("option").first()).toHaveAccessibleName("Callout")
})

test("halaman berikutnya terbuka dari atas", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Panjang")
  for (let i = 1; i <= 3; i++) await addRow(page, `Baris ${i}`)
  await page.setViewportSize({ width: 1000, height: 260 })
  await cell(page, "Name", "Baris 3").scrollIntoViewIfNeeded()
  await page.getByRole("link", { name: "Trash", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Trash" })).toBeInViewport()
})

test("nama tabel tidak mengulang judul di atasnya", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Rumah", "# Belanja")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/table view")
  await page.getByRole("option", { name: /^Table view/ }).click()
  const name = page.getByLabel("Table name")
  await expect(name).toBeFocused()
  // Selama diketik, kotaknya tidak hilang walau namanya sudah sama.
  await page.keyboard.type("Belanja")
  await expect(name).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(name).toHaveCount(0)
  const block = page.getByRole("region", { name: "Table Belanja" })
  await expect(
    block.getByRole("button", { name: "Calculate Name" })
  ).toHaveText("0 rows")
  await editor(page).getByRole("heading").click()
  await page.keyboard.press("End")
  await page.keyboard.type(" bulanan")
  await expect(name).toHaveValue("Belanja")
  await expectSaved(page)
})

test("di ponsel, baris dipilih dari menunya", async ({ browser, page }) => {
  await signIn(page)
  await createTable(page, "Ponsel")
  await addRow(page, "Satu")
  await expectSaved(page)
  const { viewport, userAgent, isMobile, hasTouch } = devices["Pixel 7"]
  const context = await browser.newContext({
    viewport,
    userAgent,
    isMobile,
    hasTouch,
    storageState: await page.context().storageState(),
  })
  const phone = await context.newPage()
  await phone.goto(page.url())
  await expect(
    phone.getByRole("checkbox", { name: "Select Satu" })
  ).toBeHidden()
  await phone.getByRole("button", { name: "Move Satu" }).tap()
  await phone.getByRole("menuitem", { name: "Select" }).tap()
  await expect(
    phone.getByRole("checkbox", { name: "Select Satu" })
  ).toBeChecked()
  // Tidak ada yang melebar keluar layar.
  expect(
    await phone.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(viewport.width)
  await context.close()
})

test("sidebar yang ditutup melayang saat kursor di tepi kiri", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Catatan", "isi")
  const pages = page.getByRole("navigation", { name: "Pages" })
  const text = page.locator(".bn-editor").first()
  const away = () => page.mouse.move(900, 500, { steps: 3 })
  await page.getByRole("button", { name: "Collapse sidebar" }).click()
  await expect(pages).toHaveCount(0)
  const before = (await text.boundingBox())!

  await page.mouse.move(2, 400, { steps: 3 })
  await expect(pages).toBeVisible()
  // Melayang di atas halaman, yang tidak ikut bergeser.
  expect(await text.boundingBox()).toEqual(before)
  await page.mouse.move(120, 400, { steps: 3 })
  await page.waitForTimeout(500)
  await expect(pages).toBeVisible()
  await away()
  await expect(pages).toHaveCount(0)

  // Tetap terbuka selama menunya dipakai.
  await page.getByRole("button", { name: "Open sidebar" }).hover()
  await expect(pages).toBeVisible()
  await page.getByRole("button", { name: "Account menu" }).click()
  await expect(page.getByRole("menu")).toBeVisible()
  await away()
  await page.waitForTimeout(500)
  await expect(pages).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toHaveCount(0)
  await page.mouse.move(800, 450, { steps: 3 })
  await expect(pages).toHaveCount(0)

  // Diklik, atau lewat papan ketik, sidebarnya menetap.
  await page.getByRole("button", { name: "Open sidebar" }).click()
  await away()
  await page.waitForTimeout(500)
  await expect(pages).toBeVisible()
  await page.keyboard.press("Control+\\")
  await expect(pages).toHaveCount(0)
  await page.keyboard.press("Control+\\")
  await expect(pages).toBeVisible()
})
