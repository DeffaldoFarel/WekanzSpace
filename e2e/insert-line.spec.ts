import { expect, type Locator, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  editor,
  expectSaved,
  lockPage,
  makeKey,
  openPage,
  register,
  test,
} from "./helpers"

test.afterEach(closeAgents)

const line = (page: Page) =>
  page.getByRole("button", { name: "Add block here" })
const callout = (text: string) => `<callout icon="💡">\n${text}\n</callout>`

/** Arahkan kursor ke tepi blok ini, setelah halamannya berhenti bergulir. */
async function hoverEdge(
  page: Page,
  block: Locator,
  edge: "top" | "bottom" = "bottom"
) {
  await block.evaluate((e) => e.scrollIntoView({ block: "center" }))
  await page.waitForTimeout(150)
  const box = (await block.boundingBox())!
  const x = box.x + box.width / 2
  const y = edge === "top" ? box.y : box.y + box.height
  await page.mouse.move(x, box.y + box.height / 2)
  await page.mouse.move(x, y)
}
/** Menu "/" langsung terbuka; tanpa memilih, barisnya tinggal ditulisi. */
async function closeMenu(page: Page) {
  const item = page.getByRole("option", { name: "Heading 1" }).first()
  await expect(item).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(item).toHaveCount(0)
}
const outer = (page: Page, text: string) =>
  editor(page).locator(".bn-block-outer", { hasText: text }).last()

test("celah di antara blok bisa diklik untuk menambah blok", async ({
  page,
}) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  const made = await ask("create_table", {
    title: "Tagihan",
    columns: [{ name: "Biaya", type: "number" }],
  })
  const table = `<database table="${made.match(/\(([\w-]+)\)/)![1]}"/>`
  await ask("create_page", {
    title: "Celah",
    markdown: [
      table,
      table,
      callout("Satu"),
      "Paragraf a",
      "Paragraf b",
      "<columns>\n<column>",
      callout("Kiri atas"),
      callout("Kiri bawah"),
      "</column>\n<column>\nKanan\n</column>\n</columns>",
    ].join("\n"),
  })
  await page.reload()
  await openPage(page, "Celah")
  const tables = editor(page).locator('[data-content-type="database"]')
  await expect(tables).toHaveCount(2)
  await expect(tables.last().getByText("New row")).toBeVisible()

  // Di antara dua tabel, lewat menu yang langsung terbuka.
  await hoverEdge(page, tables.first())
  await line(page).click()
  await expect(line(page)).toHaveCount(0)
  await page.keyboard.type("Heading 2")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Di tengah")
  const order = () =>
    editor(page).evaluate((root) =>
      [...root.querySelectorAll("[data-content-type]")].map(
        (e) =>
          `${e.getAttribute("data-content-type")}${e.querySelector("table, [role=grid]") ? "" : `:${e.textContent}`}`
      )
    )
  await expect
    .poll(async () => (await order()).slice(0, 3).map((t) => t.split(":")[0]))
    .toEqual(["database", "heading", "database"])

  // Di atas tabel yang menjadi blok pertama halaman.
  await hoverEdge(page, tables.first(), "top")
  await line(page).click()
  await closeMenu(page)
  await page.keyboard.type("Paling atas")
  await expect
    .poll(async () => (await order())[0])
    .toBe("paragraph:Paling atas")

  // Di dalam kolom.
  await hoverEdge(page, outer(page, "Kiri atas"))
  await line(page).click()
  await closeMenu(page)
  await page.keyboard.type("Sela")
  await expect(editor(page).locator(".column").first()).toHaveText(
    /Kiri atas.*Sela.*Kiri bawah/s
  )

  // Di antara dua tulisan cukup Enter, jadi garisnya tidak mengganggu.
  await hoverEdge(page, outer(page, "Paragraf a"))
  await page.waitForTimeout(150)
  await expect(line(page)).toHaveCount(0)
  await expectSaved(page)

  await lockPage(page)
  await hoverEdge(page, tables.first())
  await page.waitForTimeout(150)
  await expect(line(page)).toHaveCount(0)
})

test("menu gagang menambah blok di atasnya", async ({ page }) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  await ask("create_page", { title: "Gagang", markdown: "Satu\nDua" })
  await page.reload()
  await openPage(page, "Gagang")
  await editor(page).getByText("Dua").hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: "Add block above" }).click()
  await closeMenu(page)
  await page.keyboard.type("Sela")
  const paragraphs = editor(page).locator('[data-content-type="paragraph"]')
  await expect(paragraphs).toHaveText(["Satu", "Sela", "Dua"])
})
