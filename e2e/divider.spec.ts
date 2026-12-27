import { expect, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  createPage,
  editor,
  expectSaved,
  lockPage,
  makeKey,
  openPage,
  register,
  signIn,
  test,
  titleBox,
} from "./helpers"

test.afterEach(closeAgents)

const dividers = (page: Page) =>
  editor(page).locator('[data-content-type="divider"]')
const lines = (page: Page) =>
  dividers(page).evaluateAll((all) =>
    all.map((e) => e.getAttribute("data-line") ?? "thin")
  )
const styles = (page: Page) =>
  page.getByRole("group", { name: "Divider style" })

test("jenis garis dipilih dari menu /, dari garisnya, dan dari gagangnya", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Garis")
  await titleBox(page).press("Enter")

  // Jenis lainnya hanya muncul bila dicari.
  await page.keyboard.type("/")
  await expect(page.getByRole("option", { name: /^Divider/ })).toBeVisible()
  await expect(page.getByRole("option", { name: "Wavy divider" })).toHaveCount(
    0
  )
  await page.keyboard.type("divider")
  await expect(page.getByRole("option", { name: /divider/i })).toHaveCount(6)
  await page.getByRole("option", { name: "Wavy divider" }).click()
  await expect.poll(() => lines(page)).toEqual(["wavy"])
  await page.keyboard.type("Tulisan")

  // Mengklik garisnya membuka pilihannya, dan tulisannya tidak bergeser.
  const text = editor(page).getByText("Tulisan")
  const before = await text.boundingBox()
  await dividers(page).click()
  for (const [name, line] of [
    ["Thick", "thick"],
    ["Dashed", "dashed"],
    ["Dotted", "dotted"],
    ["Three dots", "dots"],
    ["Thin", "thin"],
    ["Thick", "thick"],
  ]) {
    const choice = styles(page).getByRole("button", { name })
    await choice.click()
    await expect.poll(() => lines(page)).toEqual([line])
    await expect(choice).toHaveAttribute("aria-pressed", "true")
    expect(await text.boundingBox()).toEqual(before)
  }
  await page.keyboard.press("Escape")
  await expect(styles(page)).toHaveCount(0)

  // Dari menu gagangnya.
  await dividers(page).hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: "Divider style" }).click()
  await page.getByRole("menuitem", { name: "Dotted" }).click()
  await expect.poll(() => lines(page)).toEqual(["dotted"])
  await expectSaved(page)
  await page.reload()
  await expect.poll(() => lines(page)).toEqual(["dotted"])

  // Garis yang dipilih tetap bisa dihapus dengan papan ketik.
  await dividers(page).click()
  await expect(styles(page)).toBeVisible()
  await page.keyboard.press("Backspace")
  await expect(dividers(page)).toHaveCount(0)
  await expect(styles(page)).toHaveCount(0)
  await page.keyboard.press("Control+z")
  await expect.poll(() => lines(page)).toEqual(["dotted"])
  await text.click()
  await expect(styles(page)).toHaveCount(0)
  await expectSaved(page)

  await lockPage(page)
  await expect(page.getByRole("button", { name: "Unlock page" })).toBeVisible()
  await dividers(page).click()
  await expect(styles(page)).toHaveCount(0)
})

test("agen menulis dan membaca jenis garis", async ({ page }) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  const kinds = ["thin", "thick", "dashed", "dotted", "wavy", "dots"]
  const markdown = kinds
    .map((kind) => (kind === "thin" ? "---" : `--- {style="${kind}"}`))
    .join("\n")
  await ask("create_page", { title: "Garis", markdown })
  expect(await ask("read_page", { page: "Garis" })).toContain(markdown)
  await page.reload()
  await openPage(page, "Garis")
  await expect.poll(() => lines(page)).toEqual(kinds)
  expect(
    await refused("create_page", {
      title: "Salah",
      markdown: '--- {style="double"}',
    })
  ).toContain("Use thin, thick, dashed, dotted, wavy, dots")
})
