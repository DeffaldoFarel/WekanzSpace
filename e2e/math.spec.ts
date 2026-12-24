import { expect, type Page } from "@playwright/test"
import {
  createPage,
  editor,
  expectSaved,
  signIn,
  test,
  titleBox,
} from "./helpers"

const slash = async (page: Page, query: string, name: RegExp) => {
  await page.keyboard.type(`/${query}`)
  await page.getByRole("option", { name }).first().click()
}
const blocks = (page: Page, type: string) =>
  editor(page).locator(`[data-content-type="${type}"]`)
const inline = (page: Page) =>
  editor(page).locator('[data-inline-content-type="math"]')
const diagram = (page: Page) =>
  editor(page).getByRole("img", { name: "Mermaid diagram" })

async function writingPage(page: Page, title: string) {
  await signIn(page)
  await createPage(page, title)
  await titleBox(page).press("Enter")
}

test("rumus: blok, di tengah kalimat, dan harga tetap tulisan biasa", async ({
  page,
}) => {
  await writingPage(page, "Rumus")
  await page.keyboard.type("Luas $$\\pi r^2$$ dan harga $5 atau $10 saja")
  await expect(inline(page).locator(".katex")).toHaveCount(1)
  await expect(editor(page)).toContainText("dan harga $5 atau $10 saja")

  await page.keyboard.press("Enter")
  await slash(page, "inline equation", /^Inline equation/)
  await page.keyboard.type("a^2+b^2")
  await expect(inline(page).locator(".katex")).toHaveCount(2)

  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await slash(page, "block equation", /^Block equation/)
  await page.keyboard.type("\\frac{1}{2}")
  const block = blocks(page, "mathBlock")
  await expect(block.locator(".katex .mfrac")).toBeVisible()
  await page.keyboard.press("Escape")
  await expectSaved(page)

  await page.reload()
  await expect(block.locator(".katex .mfrac")).toBeVisible()
  await expect(inline(page).locator(".katex")).toHaveCount(2)
})

test("diagram Mermaid: dibuat, diubah, salah tulis, dan bertahan", async ({
  page,
}) => {
  await writingPage(page, "Alur")
  await slash(page, "mermaid", /^Mermaid diagram/)
  await expect(diagram(page).locator("svg")).toContainText("Start")

  await diagram(page).click()
  await page.keyboard.press("Control+A")
  await page.keyboard.type("sequenceDiagram\nAna->>Budi: Halo")
  await expect(diagram(page).locator("svg")).toContainText("Halo")

  // Tulisan yang belum benar tidak menghilangkan gambar terakhirnya.
  await page.keyboard.type("\nAna->>")
  await expect(blocks(page, "diagram")).toContainText(/error|expect/i)
  await expect(diagram(page).locator("svg")).toContainText("Halo")
  await page.keyboard.type("Budi: Lagi")
  await expect(diagram(page).locator("svg")).toContainText("Lagi")
  await page.keyboard.press("Escape")
  await expectSaved(page)

  await page.reload()
  await expect(diagram(page).locator("svg")).toContainText("Lagi")
})

test("rumus dan diagram diekspor ke Markdown", async ({ page }) => {
  await writingPage(page, "Ekspor rumus")
  await page.keyboard.type("Energi $$E_k=\\frac{1}{2}mv^2$$ saja")
  await page.keyboard.press("Enter")
  await slash(page, "block equation", /^Block equation/)
  await page.keyboard.type("a_1 * b_1")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Control+End")
  await expectSaved(page)
  await editor(page).locator(".bn-block-outer").last().click()
  await page.keyboard.press("Control+End")
  await slash(page, "mermaid", /^Mermaid diagram/)
  await expect(diagram(page).locator("svg")).toBeVisible()
  await expectSaved(page)

  const waiting = page.waitForEvent("download")
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Export" }).click()
  const stream = await (await waiting).createReadStream()
  const parts: Buffer[] = []
  for await (const part of stream) parts.push(part as Buffer)
  const markdown = Buffer.concat(parts).toString("utf8")
  expect(markdown).toContain("Energi $E_k=\\frac{1}{2}mv^2$ saja")
  expect(markdown).toContain("$$\na_1 * b_1\n$$")
  expect(markdown).toContain("```mermaid\ngraph TD\n")
})
