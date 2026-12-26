import { expect } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  cell,
  expectSaved,
  makeKey,
  openColumnMenu,
  openPage,
  panel,
  register,
  test,
} from "./helpers"

test.afterEach(closeAgents)

test("kotak centang mati selama rumusnya benar", async ({ page }) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  await ask("create_table", {
    title: "Tagihan",
    columns: [
      { name: "Biaya", type: "number" },
      { name: "Lunas", type: "checkbox" },
    ],
  })
  await ask("add_rows", {
    table: "Tagihan",
    rows: [
      { Name: "Air", Biaya: 50 },
      { Name: "Listrik" },
      { Name: "Internet", Biaya: 70 },
    ],
  })
  await page.reload()
  await openPage(page, "Tagihan")
  const box = (row: string) => cell(page, "Lunas", row)

  // Diatur dari menu kolomnya.
  await openColumnMenu(page, "Lunas", "Edit column")
  await page.getByRole("button", { name: "Disable if" }).click()
  await page.getByRole("textbox", { name: "Formula" }).fill("empty([Biaya])")
  await page.getByRole("button", { name: "Save formula" }).click()
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
  await expect(box("Listrik")).toBeDisabled()
  await expect(box("Air")).toBeEnabled()
  await box("Air").click()
  await expect(box("Air")).toBeChecked()
  await box("Listrik").click({ force: true })
  await expect(box("Listrik")).not.toBeChecked()
  // Papan ketik juga tidak mengubahnya, tetapi tetap bisa melewatinya.
  await box("Listrik").press("Enter")
  await box("Listrik").press("Space")
  await expect(box("Listrik")).not.toBeChecked()
  await box("Listrik").press("ArrowDown")
  await expect(box("Internet")).toBeFocused()

  // Mengubah banyak baris melewati yang mati.
  await page.getByLabel("Select all rows").click()
  const bar = page.getByRole("toolbar", { name: "Selected rows" })
  await bar.getByRole("button", { name: "Edit" }).click()
  await page.getByLabel("Lunas, 3 rows").click()
  await expect(page.getByText("It’s disabled in 1 row.")).toBeVisible()
  await expect(box("Internet")).toBeChecked()
  await expect(box("Listrik")).not.toBeChecked()
  await page.keyboard.press("Escape")
  await bar.getByRole("button", { name: "Clear selection" }).click()

  // Di halaman barisnya sama.
  await cell(page, "Name", "Listrik").hover()
  await page.getByRole("link", { name: "Open Listrik" }).click()
  await expect(
    panel(page).getByRole("checkbox", { name: "Lunas, Listrik" })
  ).toBeDisabled()
  await expectSaved(page)
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)

  // Agen juga tidak bisa, dan bisa mengatur syaratnya; boleh membaca
  // kotaknya sendiri, misalnya supaya centangnya tidak bisa dicabut.
  expect(await ask("read_table", { table: "Tagihan" })).toContain(
    "off when empty([Biaya])"
  )
  expect(
    await refused("update_rows", {
      table: "Tagihan",
      rows: [{ row: "Listrik", values: { Lunas: true } }],
    })
  ).toContain("[Lunas] is disabled for “Listrik”")
  await ask("update_table", {
    table: "Tagihan",
    change: [{ column: "Lunas", look: { disable_if: "[Lunas]" } }],
  })
  await expect(box("Air")).toBeDisabled()
  await expect(box("Listrik")).toBeEnabled()
  // Mengosongkan sel, seperti menempel dan mengisi, melewati yang mati.
  await box("Air").press("Delete")
  await expect(page.getByText("1 cell is disabled.")).toBeVisible()
  await expect(box("Air")).toBeChecked()
  await box("Listrik").click()
  await expect(box("Listrik")).toBeDisabled()
  await expect(box("Listrik")).toBeChecked()
  expect(
    await refused("update_table", {
      table: "Tagihan",
      change: [{ column: "Lunas", look: { color: "red" } }],
    })
  ).toContain("only takes “disable_if”")
  await ask("update_table", {
    table: "Tagihan",
    change: [{ column: "Lunas", look: { disable_if: null } }],
  })
  await expect(box("Air")).toBeEnabled()
})
