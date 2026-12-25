import { expect, type Page } from "@playwright/test"
import {
  createPage,
  editor,
  expectSaved,
  nameTable,
  signIn,
  test,
  titleBox,
} from "./helpers"

const tab = (page: Page, name: string) =>
  editor(page).getByRole("tab", { name, exact: true })
const panels = (page: Page) => editor(page).locator(".tab-panel")
const shown = (page: Page) => editor(page).locator(".tab-panel:visible")

async function slash(page: Page, query: string, name: RegExp) {
  await page.keyboard.type(`/${query}`)
  await page.getByRole("option", { name }).first().click()
}

async function tabbedPage(page: Page, title: string) {
  await signIn(page)
  const url = await createPage(page, title)
  await titleBox(page).press("Enter")
  await slash(page, "tabs", /^Tabs/)
  await expect(tab(page, "Tab 1")).toHaveAttribute("aria-selected", "true")
  return url
}

test("tab: tulis, pindah, ganti nama, urutkan, hapus, dan bertahan", async ({
  page,
}) => {
  await tabbedPage(page, "Bertab")
  await page.keyboard.type("Isi pertama")
  await expect(shown(page)).toHaveText("Isi pertama")

  // Kursor ikut pindah ke tab yang dibuka.
  await tab(page, "Tab 2").click()
  await page.keyboard.type("Isi kedua")
  await expect(shown(page)).toHaveText("Isi kedua")
  await expect(panels(page).first()).toBeHidden()

  await tab(page, "Tab 2").click()
  await page.getByLabel("Tab name").fill("Rencana")
  await page.getByLabel("Tab name").press("Enter")
  await expect(tab(page, "Rencana")).toBeVisible()

  await editor(page).getByRole("button", { name: "Add tab" }).click()
  await page.keyboard.type("Isi ketiga")
  await expect(shown(page)).toHaveText("Isi ketiga")
  await expect(editor(page).getByRole("tab")).toHaveText([
    "Tab 1",
    "Rencana",
    "Tab 3",
  ])

  await tab(page, "Tab 3").click()
  await page.getByRole("button", { name: "Move left" }).click()
  await expect(editor(page).getByRole("tab")).toHaveText([
    "Tab 1",
    "Tab 3",
    "Rencana",
  ])
  await expect(shown(page)).toHaveText("Isi ketiga")

  await tab(page, "Tab 3").click()
  await page.getByRole("button", { name: "Delete tab" }).click()
  await expect(editor(page).getByRole("tab")).toHaveText(["Tab 1", "Rencana"])
  await expect(shown(page)).toHaveText("Isi kedua")

  // Panah di deretnya berpindah tab.
  await tab(page, "Rencana").focus()
  await page.keyboard.press("ArrowLeft")
  await expect(shown(page)).toHaveText("Isi pertama")
  await expectSaved(page)

  await page.reload()
  await expect(shown(page)).toHaveText("Isi pertama")
  await tab(page, "Rencana").click()
  await expect(shown(page)).toHaveText("Isi kedua")
})

test("tab yang dikosongkan tetap ada, dan tab tidak ditawarkan di dalam tab", async ({
  page,
}) => {
  await tabbedPage(page, "Kosong")
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Backspace")
  await expect(panels(page)).toHaveCount(2)
  await shown(page).click()
  await page.keyboard.type("/tabs")
  await expect(page.getByRole("option", { name: /^Tabs/ })).toHaveCount(0)
  await page.keyboard.press("Escape")

  // Menyisipkan blok di bawahnya tidak berpindah tab.
  const { x, y, height } = (await editor(page).boundingBox())!
  await page.mouse.click(x + 300, y + height + 100)
  await slash(page, "divider", /^Divider/)
  await expect(editor(page).locator("hr")).toBeVisible()
  await expect(tab(page, "Tab 1")).toHaveAttribute("aria-selected", "true")
})

test("tautan ke blok membuka tabnya, dan ekspor memuat semua tab", async ({
  page,
}) => {
  const url = await tabbedPage(page, "Tautan tab")
  await page.keyboard.type("Terlihat")
  await tab(page, "Tab 2").click()
  await page.keyboard.type("## Tersembunyi")
  await expectSaved(page)
  const id = await shown(page)
    .locator(".bn-block-outer")
    .first()
    .getAttribute("data-id")

  await page.goto(`${url}#${id}`)
  await expect(shown(page)).toHaveText("Tersembunyi")

  const waiting = page.waitForEvent("download")
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Export" }).click()
  const parts: Buffer[] = []
  for await (const part of await (await waiting).createReadStream()) {
    parts.push(part as Buffer)
  }
  expect(Buffer.concat(parts).toString("utf8")).toBe(
    "# Tautan tab\n\n### Tab 1\n\nTerlihat\n\n### Tab 2\n\n## Tersembunyi\n"
  )
})

test("klik di tabel dan celahnya tidak membuka tab lain", async ({ page }) => {
  await tabbedPage(page, "Bertabel")
  await slash(page, "table", /^Table/)
  await nameTable(page, "Tugas")
  const block = shown(page).locator(".database-block")
  await expect(block).toContainText("0 rows")
  // Tab pertama hanya berisi tabel, jadi tulisan terdekat ada di tab kedua.
  await tab(page, "Tab 2").click()
  await shown(page).locator("p").click()
  await page.keyboard.type("Isi kedua")
  await expect(shown(page)).toHaveText("Isi kedua")
  await tab(page, "Tab 1").click()
  await expect(block).toBeVisible()

  const box = (await block.boundingBox())!
  const panel = (await shown(page).boundingBox())!
  const bar = (await editor(page).locator(".tab-bar").boundingBox())!
  const middle = panel.x + panel.width / 2
  for (const [x, y] of [
    // Tulisan jumlah barisnya, celah di atas tabel, dan sisa deret tab.
    [box.x + 20, box.y + box.height - 12],
    [middle, panel.y + 3],
    [bar.x + bar.width - 20, bar.y + 12],
    [panel.x - 8, panel.y + 40],
  ]) {
    await page.mouse.click(x, y)
    // Tab mengikuti kursor sesaat setelah kliknya.
    await page.waitForTimeout(150)
    await expect(tab(page, "Tab 1")).toHaveAttribute("aria-selected", "true")
  }
  // Ketikan setelahnya tidak masuk ke tab yang tersembunyi.
  await page.keyboard.type("xyz")
  await tab(page, "Tab 2").click()
  await expect(shown(page)).toHaveText("Isi kedua")
})
