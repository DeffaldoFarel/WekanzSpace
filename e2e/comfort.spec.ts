import { expect, type Locator, type Page } from "@playwright/test"
import {
  lockPage,
  createPage,
  editor,
  expectSaved,
  insertTable,
  sidebar,
  titleBox,
  signIn,
  test,
  pickOption,
} from "./helpers"

const blockWith = (page: Page | Locator, text: string) =>
  editor(page).locator(".bn-block-outer").filter({ hasText: text }).last()

async function blockMenu(page: Page, text: string, item: string | RegExp) {
  await blockWith(page, text).hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: item }).click()
}

async function pageMenu(page: Page, item: string) {
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: item }).click()
}

const choose = (page: Page, name: string | RegExp) =>
  page.getByRole("option", { name }).first().click()

/** Isi papan klip, setelah izinnya diberikan. */
const clipboard = (page: Page) =>
  page.evaluate(() => navigator.clipboard.readText())

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
})

test("menu blok: ubah jenis, duplikat, dan tautan ke blok", async ({
  page,
}) => {
  await signIn(page)
  const url = await createPage(page, "Notes", "Belanja")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Terakhir")

  await blockMenu(page, "Belanja", "Turn into")
  await page.getByRole("menuitem", { name: "Heading 2", exact: true }).click()
  await expect(editor(page).locator("h2")).toHaveText("Belanja")

  await blockMenu(page, "Belanja", "Duplicate")
  await expect(editor(page).locator("h2")).toHaveText(["Belanja", "Belanja"])

  await blockMenu(page, "Terakhir", "Copy link to block")
  await expect(page.getByText("Link copied.")).toBeVisible()
  const link = await clipboard(page)
  expect(link.startsWith(`${url}#`)).toBe(true)
  await expectSaved(page)
  await page.goto(link)
  await expect(blockWith(page, "Terakhir")).toBeInViewport()
  await expect(blockWith(page, "Terakhir")).toHaveCSS(
    "animation-name",
    "linked-block"
  )
})

test("blok pindah ke halaman lain beserta tabelnya", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Tujuan", "Isi lama")
  await createPage(page, "Asal", "Kalimat pindahan")
  const source = page.url()
  await insertTable(page, "Tugas")
  await page.goto(source)

  await blockMenu(page, "Kalimat pindahan", "Move to…")
  await choose(page, /Tujuan/)
  await expect(page.getByText("Moved to “Tujuan”.")).toBeVisible()
  await expect(editor(page)).not.toContainText("Kalimat pindahan")

  await page.getByRole("region", { name: "Table Tugas" }).hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: "Move to…" }).click()
  await page
    .getByRole("combobox", { name: "Search for a destination page" })
    .fill("tuj")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("region", { name: "Table Tugas" })).toHaveCount(0)
  await expectSaved(page)

  await sidebar(page).getByRole("link", { name: "Tujuan", exact: true }).click()
  await expect(titleBox(page)).toHaveValue("Tujuan")
  await expect(editor(page)).toContainText("Isi lama")
  await expect(editor(page)).toContainText("Kalimat pindahan")
  const table = page.getByRole("region", { name: "Table Tugas" })
  await table.getByRole("link", { name: "Open as full page" }).click()
  await expect(titleBox(page)).toHaveValue("Tugas")
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Tujuan" })
  ).toBeVisible()
})

test("tanggal dan pengingat di tengah tulisan", async ({ page }) => {
  await signIn(page)
  const url = await createPage(page, "Rapat", "Kirim laporan ")
  await page.keyboard.type("@tomorrow")
  await choose(page, /^Tomorrow/)
  const date = editor(page).getByRole("button", { name: "Date: Tomorrow" })
  await expect(date).toBeVisible()

  // Diubah menjadi kemarin lusa dengan pengingat: langsung terlewat.
  await date.click()
  const day = page.getByRole("textbox", { name: "Date", exact: true })
  const past = new Date(Date.now() - 2 * 86_400_000)
  const pad = (n: number) => String(n).padStart(2, "0")
  await day.fill(
    `${past.getFullYear()}-${pad(past.getMonth() + 1)}-${pad(past.getDate())}`
  )
  await pickOption(page.getByLabel("Remind"), "On the day")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(editor(page).getByLabel("With reminder")).toBeVisible()
  await expectSaved(page)

  const bell = page.getByRole("button", { name: /^Reminders/ })
  await expect(bell).toContainText("1")
  await createPage(page, "Lain")
  await bell.click()
  await page.getByRole("link", { name: /Rapat.*Kirim laporan/ }).click()
  await expect(page).toHaveURL(new RegExp(`^${url}#`))
  await expect(blockWith(page, "Kirim laporan")).toBeInViewport()

  await bell.click()
  await page.getByRole("button", { name: "Stop reminding about Rapat" }).click()
  await expect(page.getByText("No reminders right now")).toBeVisible()
  await page.reload()
  await expect(editor(page)).toContainText("Kirim laporan")
  await expect(bell).toHaveText("Reminders")
})

test("sub-halaman dari menu / dan dari @", async ({ page }) => {
  await signIn(page)
  const url = await createPage(page, "Induk", "Isi")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/page")
  await choose(page, /^Page$/)
  await expect(page).not.toHaveURL(url)
  await expect(titleBox(page)).toBeFocused()
  await page.keyboard.type("Anak satu")
  await expectSaved(page)
  await page.getByRole("banner").getByRole("link", { name: "Induk" }).click()
  await expect(
    editor(page).getByRole("link", { name: "Anak satu" })
  ).toBeVisible()

  await editor(page).locator(".bn-block-outer").last().click()
  await page.waitForTimeout(150)
  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("@Anak dua")
  await choose(page, /Anak dua.*Sub-page/)
  await editor(page).getByRole("link", { name: "Anak dua" }).click()
  await expect(titleBox(page)).toHaveValue("Anak dua")
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Induk" })
  ).toBeVisible()
})

test("halaman: salin tautan, jumlah kata, dan kunci", async ({ page }) => {
  await signIn(page)
  const url = await createPage(page, "Resep", "Dua sendok gula pasir")
  await pageMenu(page, "Copy link")
  await expect(page.getByText("Link copied.")).toBeVisible()
  expect(await clipboard(page)).toBe(url)

  await page.getByRole("button", { name: "Page menu" }).click()
  await expect(page.getByText("4 words · 21 characters")).toBeVisible()
  await page.keyboard.press("Escape")
  await lockPage(page)
  const unlock = page.getByRole("button", { name: "Unlock page" })
  await expect(unlock).toBeVisible()
  await expect(editor(page)).toHaveAttribute("contenteditable", "false")
  await expect(titleBox(page)).not.toBeEditable()

  await page.reload()
  await expect(editor(page)).toHaveAttribute("contenteditable", "false")
  await unlock.click()
  await expect(editor(page)).toHaveAttribute("contenteditable", "true")
  await titleBox(page).fill("Resep baru")
  await expectSaved(page)
})

test("kolom: buat, isi, atur lebar, dan bubar", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Banding", "Pembuka")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/2 columns")
  await choose(page, /^2 columns/)
  await page.keyboard.type("Kelebihan")
  const columns = editor(page).locator(".column")
  await expect(columns).toHaveCount(2)
  await expect(columns.first()).toContainText("Kelebihan")
  await columns.nth(1).locator(".bn-block-outer").first().click()
  await page.waitForTimeout(150)
  await page.keyboard.type("Kekurangan")
  await expect(columns.nth(1)).toContainText("Kekurangan")
  const [left, right] = await Promise.all(
    [0, 1].map((n) => columns.nth(n).boundingBox())
  )
  expect(left!.y).toBe(right!.y)
  expect(Math.abs(left!.width - right!.width)).toBeLessThan(2)

  // Blok bisa diseret masuk ke kolom, dan diurungkan.
  await blockWith(page, "Pembuka").hover()
  const from = (await page
    .getByRole("button", { name: "Open block menu" })
    .boundingBox())!
  const to = (await blockWith(page, "Kelebihan").boundingBox())!
  await page.mouse.move(from.x + 10, from.y + 10)
  await page.mouse.down()
  await page.mouse.move(to.x + 60, to.y + 5, { steps: 10 })
  await page.mouse.move(to.x + 40, to.y + to.height - 2, { steps: 5 })
  await page.waitForTimeout(150)
  await page.mouse.up()
  await expect(columns.first()).toHaveText(/Kelebihan\s*Pembuka/)
  await page.keyboard.press("Control+z")
  await expect(columns.first()).not.toContainText("Pembuka")

  const handle = columns.nth(1).getByRole("separator")
  await handle.hover()
  const grip = (await handle.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(grip.x + 120, grip.y + 5, { steps: 6 })
  await page.mouse.up()
  const width = async () => (await columns.first().boundingBox())!.width
  await expect.poll(width).toBeGreaterThan(left!.width + 80)
  await expectSaved(page)
  await page.reload()
  await expect(columns).toHaveCount(2)
  await expect.poll(width).toBeGreaterThan(left!.width + 80)

  // Di dalam kolom tidak ditawarkan kolom lagi.
  await blockWith(page, "Kekurangan").click()
  await page.waitForTimeout(150)
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/2 columns")
  await expect(page.getByRole("option", { name: /^2 columns/ })).toHaveCount(0)
  for (let i = 0; i < "/2 columns".length; i++) {
    await page.keyboard.press("Backspace")
  }

  // Kolom yang tinggal satu kembali menjadi tulisan biasa.
  await page.keyboard.press("Backspace")
  await blockMenu(page, "Kekurangan", "Delete")
  await expect(columns).toHaveCount(0)
  await expect(editor(page)).toContainText("Kelebihan")

  await blockMenu(page, "Kelebihan", "Turn into")
  await page.getByRole("menuitem", { name: "3 columns" }).click()
  await expect(columns).toHaveCount(3)
  await expect(columns.first()).toContainText("Kelebihan")
  await page.setViewportSize({ width: 390, height: 800 })
  const stacked = await Promise.all(
    [0, 1].map((n) => columns.nth(n).boundingBox())
  )
  expect(stacked[1]!.y).toBeGreaterThan(stacked[0]!.y)
})

test("tampilan halaman: lebar, huruf, dan kerangka di samping", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1700, height: 700 })
  await signIn(page)
  await createPage(page, "Panduan", "# Persiapan")
  for (const line of [...Array(25).fill("Langkah"), "## Penutup"]) {
    await page.keyboard.press("Enter")
    await page.keyboard.type(line)
  }
  const outline = page.getByRole("navigation", { name: "Page outline" })
  await expect(outline.getByRole("button")).toHaveText(["Persiapan", "Penutup"])
  await outline.getByRole("button", { name: "Persiapan" }).click()
  await expect(editor(page).locator("h1")).toBeInViewport()
  await outline.getByRole("button", { name: "Penutup" }).click()
  await expect(editor(page).locator("h2")).toBeInViewport()

  const article = page.getByRole("article")
  const narrow = (await article.boundingBox())!.width
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Display" }).click()
  await page.getByRole("menuitemradio", { name: "Full" }).click()
  await page.getByRole("menuitemradio", { name: "Serif" }).click()
  await page.getByRole("menuitemcheckbox", { name: "Small text" }).click()
  await page
    .getByRole("menuitemcheckbox", { name: "Outline on the side" })
    .click()
  await expect(outline).toHaveCount(0)
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")

  const check = async () => {
    await expect
      .poll(async () => (await article.boundingBox())!.width)
      .toBeGreaterThan(narrow + 200)
    await expect(editor(page)).toHaveCSS("font-family", /Georgia/)
    await expect(editor(page)).toHaveCSS("font-size", "14px")
    await expect(titleBox(page)).toHaveCSS("font-family", /Georgia/)
  }
  await check()
  await expectSaved(page)
  await page.reload()
  await check()
  await expect(outline).toHaveCount(0)
})
