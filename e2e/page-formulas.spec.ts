import { readFile } from "node:fs/promises"
import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  createPage,
  editor,
  expectSaved,
  fill,
  insertTable,
  signIn,
  test,
} from "./helpers"

/** Sisipkan item menu "/" di baris yang sedang ditulis. */
async function insert(page: Page, query: string, option: string) {
  await page.keyboard.type(`/${query}`)
  await page.getByRole("option", { name: new RegExp(`^${option}`) }).click()
}
const dialog = (page: Page) => page.getByRole("dialog", { name: "Formula" })
async function writeFormula(page: Page, source: string) {
  await dialog(page).getByLabel("Formula", { exact: true }).fill(source)
}
const saveFormula = (page: Page) =>
  dialog(page).getByRole("button", { name: "Save" }).click()
const result = (page: Page) => editor(page).locator(".inline-formula")
const toEnd = async (page: Page) => {
  // Di tepi kanannya, supaya tidak mengenai kontrol di barisnya.
  const last = editor(page).locator(".bn-block-outer").last()
  const { width, height } = (await last.boundingBox())!
  await last.click({ position: { x: width - 4, y: height - 6 } })
  await page.waitForTimeout(150)
  await page.keyboard.press("Control+End")
}

test("kontrol di tulisan menggerakkan rumus", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Anggaran", "Orang: ")
  await insert(page, "slider", "Slider control")
  // Pengaturannya langsung terbuka dengan nama yang siap diganti.
  const name = page.getByRole("textbox", { name: "Name" })
  await expect(name).toBeFocused()
  await page.keyboard.type("Guests")
  await page.keyboard.press("Escape")
  const slider = page.getByRole("slider", { name: "Guests" })
  await slider.fill("4")
  await expect(slider).toHaveValue("4")

  await toEnd(page)
  await page.keyboard.type("biaya ")
  await insert(page, "formula", "Formula")
  await writeFormula(page, "[Guests] * 25")
  await expect(dialog(page).getByRole("status")).toHaveText("Result: 100")
  await dialog(page)
    .getByRole("combobox", { name: "Format" })
    .selectOption("Currency")
  await dialog(page)
    .getByRole("combobox", { name: "Currency" })
    .selectOption("USD")
  await saveFormula(page)
  await expect(result(page)).toHaveText("$100")

  // Penggesernya tetap dipegang selama hasilnya berubah.
  await slider.focus()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowRight")
  await expect(result(page)).toHaveText("$150")
  await expect(slider).toBeFocused()

  // Ganti nama tidak memutus rumusnya.
  await page.getByRole("button", { name: "Edit control Guests" }).click()
  await name.fill("People")
  await page.keyboard.press("Escape")
  await expect(result(page)).toHaveText("$150")
  await result(page).click()
  await expect(dialog(page).getByLabel("Formula", { exact: true })).toHaveValue(
    "[People] * 25"
  )
  await writeFormula(page, "[People] * ")
  await expect(
    dialog(page).getByRole("button", { name: "Save" })
  ).toBeDisabled()
  await page.keyboard.press("Escape")

  await expectSaved(page)
  await page.reload()
  await expect(result(page)).toHaveText("$150")
  await expect(page.getByRole("slider", { name: "People" })).toHaveValue("6")

  // Di file ekspor yang tertulis hasilnya, bukan rumusnya.
  await page.getByRole("button", { name: "Page menu" }).click()
  const download = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: /^Export/ }).click()
  const file = await readFile(await (await download).path(), "utf8")
  expect(file).toContain("People: 6")
  expect(file).toContain("biaya $150")

  // Halaman yang dikunci hanya bisa dibaca.
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: /^Lock/ }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("slider", { name: "People" })).toBeDisabled()
  await expect(result(page)).toHaveText("$150")
})

test("hasil yang panjang mengalir bersama kalimatnya", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Panjang", "Isi: ")
  await insert(page, "formula", "Formula")
  const words = Array.from({ length: 40 }, (_, i) => `kata${i}`).join(" ")
  await writeFormula(page, `"${words}"`)
  await saveFormula(page)
  await expect(result(page)).toHaveText(words)
  await toEnd(page)
  await page.keyboard.type(" selesai")

  // Mulai di baris "Isi:", dan tulisan sesudahnya di baris terakhirnya.
  const lines = await result(page).evaluate((element) => {
    const rects = [...element.getClientRects()]
    const walk = document.createTreeWalker(
      element.closest(".bn-inline-content")!,
      NodeFilter.SHOW_TEXT
    )
    const topOf = (word: string) => {
      walk.currentNode = walk.root
      while (walk.nextNode()) {
        const at = walk.currentNode.textContent!.indexOf(word)
        if (at < 0) continue
        const range = document.createRange()
        range.setStart(walk.currentNode, at)
        range.setEnd(walk.currentNode, at + word.length)
        return range.getBoundingClientRect().top
      }
      return NaN
    }
    return {
      count: rects.length,
      before: Math.abs(topOf("Isi:") - rects[0].top),
      after: Math.abs(topOf("selesai") - rects.at(-1)!.top),
    }
  })
  expect(lines.count).toBeGreaterThan(1)
  expect(lines.before).toBeLessThan(8)
  expect(lines.after).toBeLessThan(8)

  // Tetap bisa dibuka dengan papan ketik, dan fokusnya kembali.
  await result(page).focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog(page)).toHaveCount(0)
  await expect(result(page)).toBeFocused()
  await page.keyboard.type("x")
  await expect(editor(page).locator(".bn-inline-content").first()).toHaveText(
    `Isi: ${words} selesai`
  )
  await expectSaved(page)
})

test("semua jenis kontrol terbaca oleh rumus", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Kontrol", "Isian ")
  await insert(page, "checkbox", "Checkbox control")
  await page.keyboard.press("Escape")
  await toEnd(page)
  await insert(page, "dropdown", "Select control")
  await page.getByLabel("Options, one per line").fill("Small\nLarge")
  await page.keyboard.press("Escape")
  await toEnd(page)
  await insert(page, "text box", "Text control")
  await page.keyboard.press("Escape")
  await toEnd(page)
  await insert(page, "number", "Number control")
  await page.keyboard.press("Escape")

  await toEnd(page)
  await insert(page, "formula", "Formula")
  await writeFormula(
    page,
    'if([Checkbox], [Select] + " " + [Text], "off") + " " + [Number] * 2'
  )
  await saveFormula(page)
  await expect(result(page)).toHaveText("off")
  await page.getByRole("checkbox", { name: "Checkbox" }).click()
  await page
    .getByRole("combobox", { name: "Select" })
    .selectOption({ label: "Large" })
  // Ketikan cepat tidak kehilangan huruf, dan kursornya tetap di sana.
  await page.getByRole("textbox", { name: "Text" }).click()
  await page.keyboard.type("banana split")
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveValue(
    "banana split"
  )
  await page.getByRole("spinbutton", { name: "Number" }).fill("2.5")
  await expect(result(page)).toHaveText("Large banana split 5")

  // Salinan kontrol berdiri sendiri: yang asli tetap yang dibaca.
  await expect(page.getByRole("checkbox")).toHaveCount(1)
  await editor(page)
    .getByText("Isian")
    .click({ position: { x: 4, y: 10 } })
  await page.waitForTimeout(150)
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Control+c")
  await toEnd(page)
  await page.keyboard.press("Enter")
  await page.keyboard.press("Control+v")
  await expect(page.getByRole("checkbox")).toHaveCount(2)
  await page.getByRole("checkbox", { name: "Checkbox 2" }).click()
  await expect(result(page).first()).toHaveText("Large banana split 5")
  await page.getByRole("checkbox", { name: "Checkbox", exact: true }).click()
  await expect(result(page).first()).toHaveText("off 5")
  await expectSaved(page)
})

test("rumus di tulisan mengikuti isi tabel", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Laporan", "Total: ")
  const report = page.url()
  await insertTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  await addRow(page, "Beras")
  await fill(page, "Harga", "Beras", "60")
  await addRow(page, "Telur")
  await fill(page, "Harga", "Telur", "30")
  await expectSaved(page)

  await page.goto(report)
  await editor(page).getByText("Total:").click()
  await page.waitForTimeout(150)
  await page.keyboard.press("End")
  await insert(page, "formula", "Formula")
  await writeFormula(
    page,
    'sum([Belanja.Harga]) + " " + join(sort([Belanja.Name], 0 - [Belanja.Harga]))'
  )
  await expect(dialog(page).getByRole("status")).toHaveText(
    "Result: 90 Beras, Telur"
  )
  await saveFormula(page)
  await expect(result(page)).toHaveText("90 Beras, Telur")

  // Tabel di halaman yang sama diubah: hasilnya langsung ikut.
  await fill(page, "Harga", "Telur", "70")
  await expect(result(page)).toHaveText("130 Telur, Beras")
  await expectSaved(page)
})
