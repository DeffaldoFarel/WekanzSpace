import { readFile } from "node:fs/promises"
import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createPage,
  editor,
  expectSaved,
  fill,
  insertTable,
  signIn,
  test,
  titleBox,
  pickOption,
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
  await pickOption(
    dialog(page).getByRole("combobox", { name: "Format" }),
    "Currency"
  )
  await pickOption(
    dialog(page).getByRole("combobox", { name: "Currency" }),
    /^USD/
  )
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
  // Klik kiri tidak membuka apa pun, dan sarannya menunggu diminta.
  await result(page).click()
  await page.waitForTimeout(300)
  await expect(dialog(page)).toHaveCount(0)
  await result(page).click({ button: "right" })
  const suggestions = dialog(page).getByRole("listbox")
  await expect(suggestions).toHaveCount(0)
  await dialog(page).getByRole("button", { name: "Browse" }).click()
  await expect(suggestions).toBeVisible()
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

  // Tetap bisa dibuka dengan papan ketik, lalu kembali menulis sesudahnya.
  await result(page).focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog(page)).toHaveCount(0)
  await expect(editor(page)).toBeFocused()
  await page.keyboard.type("x")
  await expect(editor(page).locator(".bn-inline-content").first()).toHaveText(
    new RegExp(`^Isi: ${words}x\\s+selesai$`)
  )
  await expectSaved(page)
})

test("rumus ditulis tanpa meninggalkan papan ketik", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Cepat", "Harga: ")
  await insert(page, "slider", "Slider control")
  await page.keyboard.type("Unit price")
  await page.keyboard.press("Escape")
  await page.getByRole("slider", { name: "Unit price" }).fill("7")
  await toEnd(page)
  await page.keyboard.type("total ===")

  const input = dialog(page).getByLabel("Formula", { exact: true })
  const status = dialog(page).getByRole("status")
  await expect(input).toBeFocused()
  await page.keyboard.type("rou")
  await expect(
    dialog(page).getByRole("option", { name: "round()", exact: true })
  ).toHaveAttribute("aria-selected", "true")
  await expect(dialog(page)).toContainText("= 3.14")
  await page.keyboard.press("Tab")
  await expect(input).toHaveValue("round()")
  await expect(dialog(page).locator("mark")).toHaveText("number")
  await page.keyboard.type("uni")
  await page.waitForTimeout(1000)
  await expect(input).toHaveAttribute("aria-invalid", "false")
  await page.keyboard.press("Enter")
  await expect(input).toHaveValue("round([Unit price])")
  await expect(status).toHaveText("Result: 7")
  // Selama belum selesai, hasil terakhirnya bertahan sebelum ada teguran.
  await page.keyboard.type(" / ")
  await expect(status).toHaveText("Result: 7")
  await expect(status).toHaveText(/./)
  await expect(input).toHaveAttribute("aria-invalid", "true")
  await page.keyboard.type("3, ")
  await expect(dialog(page).locator("mark")).toHaveText("decimals")
  await page.keyboard.type("1)")
  await expect(input).toHaveValue("round([Unit price] / 3, 1)")
  await expect(status).toHaveText("Result: 2.3")
  // Sisipan otomatis ikut Ctrl+Z.
  await page.keyboard.type(" + (")
  await expect(input).toHaveValue("round([Unit price] / 3, 1) + ()")
  await page.keyboard.press("Control+z")
  await expect(input).not.toHaveValue(/\(\)$/)
  await input.fill("round([Unit price] / 3, 1)")
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toHaveCount(0)
  await expect(result(page)).toHaveText("2.3")
  await page.keyboard.type("juta")
  const line = editor(page).locator(".bn-inline-content").first()
  await expect(line).toHaveText(/total 2\.3\s+juta$/)

  // Yang batal ditulis tidak meninggalkan apa pun.
  await page.keyboard.type(" ===")
  await expect(input).toBeFocused()
  await page.keyboard.type("rou")
  // Esc pertama hanya menutup sarannya.
  await page.keyboard.press("Escape")
  await expect(dialog(page).locator("[aria-selected=true]")).toHaveCount(0)
  await expect(input).toHaveValue("rou")
  await page.keyboard.press("Escape")
  await expect(dialog(page)).toHaveCount(0)
  await expect(result(page)).toHaveCount(1)
  await page.keyboard.type("lagi")
  await expect(line).toHaveText(/juta lagi$/)

  // Menekan di luar menyimpan yang benar, dan menahan yang belum.
  await result(page).click({ button: "right" })
  await input.fill("[Unit price] * ")
  await page.getByRole("textbox", { name: "Page title" }).click()
  await expect(dialog(page)).toBeVisible()
  await expect(input).toHaveAttribute("aria-invalid", "true")
  await input.fill("Orders.Total")
  await input.fill("[Unit price] * 3")
  await page.getByRole("textbox", { name: "Page title" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(result(page)).toHaveText("21")
  await expectSaved(page)
})

test("semua jenis kontrol terbaca oleh rumus", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Kontrol", "Isian ")
  await insert(page, "checkbox", "Checkbox control")
  await page.keyboard.press("Escape")
  await toEnd(page)
  await insert(page, "dropdown", "Select control")
  await page.getByLabel("Option 1", { exact: true }).fill("Small")
  await page.getByLabel("Option 1", { exact: true }).press("Enter")
  await expect(page.getByLabel("Option 2", { exact: true })).toBeFocused()
  await page.keyboard.type("Large")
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
  await pickOption(page.getByRole("combobox", { name: "Select" }), "Large")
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

test("kontrol menyaring tabel di halamannya", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Tagihan bulan ini", "Saring ")
  const report = page.url()
  await insertTable(page, "Tagihan")
  await addColumn(page, "Number", "Jumlah")
  await addColumn(page, "Select", "Kategori")
  for (const [name, amount, status] of [
    ["Listrik", "40", "Lunas"],
    ["Sewa", "100", "Belum"],
    ["Air", "10", "Belum"],
  ]) {
    await addRow(page, name)
    await fill(page, "Jumlah", name, amount)
    await cell(page, "Kategori", name).click()
    await page.keyboard.press("Enter")
    const option = page.getByPlaceholder("Search or create an option…")
    await option.fill(status)
    await option.press("Enter")
    await page.keyboard.press("Escape")
    await expect(option).toHaveCount(0)
    await expect(cell(page, "Kategori", name)).toContainText(status)
  }
  await expectSaved(page)

  await page.goto(report)
  const rows = page.locator("[data-cell][aria-label^='Name, ']")
  await expect(rows).toHaveCount(3)
  const start = async () => {
    await editor(page)
      .getByText("Saring")
      .click({ position: { x: 4, y: 10 } })
    await page.waitForTimeout(150)
    await page.keyboard.press("End")
  }

  // Pilihannya langsung mengikuti kolom yang disaring.
  await start()
  await insert(page, "dropdown", "Select control")
  await page.keyboard.type("Kategori")
  await page.getByRole("button", { name: "Filter a table" }).click()
  const column = page.getByLabel("Filtered column")
  await pickOption(column, "Kategori")
  await expect(column).toHaveText("Tagihan · Kategori")
  await expect(page.getByLabel("Options from")).toHaveText("Tagihan · Kategori")
  await expect(page.getByRole("group", { name: "Table filter 1" })).toHaveText(
    /is.*\[Kategori\]/
  )
  await page.keyboard.press("Escape")
  await expect(column).toHaveCount(0)
  await expect(rows).toHaveCount(3)
  await pickOption(
    page.getByRole("combobox", { name: "Kategori", exact: true }),
    "Belum"
  )
  await expect(rows).toHaveCount(2)
  await expect(
    page.getByText("2 of 3 rows, filtered by Kategori")
  ).toBeVisible()

  // Dua kontrol berlaku bersama; klik kanan membuka pengaturannya.
  await start()
  await insert(page, "slider", "Slider control")
  await page.keyboard.type("Minimal")
  await page.getByRole("button", { name: "Filter a table" }).click()
  await expect(page.getByLabel("Comparison")).toHaveText("≥")
  await page.keyboard.press("Escape")
  const slider = page.getByRole("slider", { name: "Minimal" })
  await slider.fill("50")
  await expect(rows).toHaveCount(1)
  await expect(cell(page, "Name", "Sewa")).toBeVisible()
  await slider.click({ button: "right" })
  await expect(page.getByLabel("Comparison")).toHaveText("≥")
  // Namanya tidak langsung terpilih, jadi ketikan tidak menggantinya.
  await page.keyboard.type("x")
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Minimal")
  await page.getByRole("checkbox", { name: "Show name" }).click()
  const reset = page.getByRole("button", { name: "Reset to starting value" })
  await expect(reset).toBeEnabled()
  await page
    .getByRole("button", { name: "Starting value", exact: true })
    .click()
  await page.getByRole("button", { name: "Starting value formula" }).click()
  await page
    .getByRole("dialog", { name: /^Formula for/ })
    .getByLabel("Formula", { exact: true })
    .fill("min([Tagihan.Jumlah]) - 5")
  await page.getByRole("button", { name: "Save formula" }).click()
  await reset.click()
  await expect(slider).toHaveValue("5")
  await expect(rows).toHaveCount(2)

  // Ganti jenis membuang yang tidak cocok lagi, dan bisa diurungkan.
  await pickOption(page.getByLabel("Type", { exact: true }), "Date")
  await expect(slider).toHaveCount(0)
  await expect(page.getByLabel("Filtered column")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await page
    .getByRole("listitem")
    .filter({
      hasText: "This removed the starting value formula and 1 table filter.",
    })
    .getByRole("button", { name: "Undo" })
    .click()
  await expect(slider).toHaveValue("5")
  await expect(rows).toHaveCount(2)

  // Baris baru mengikuti kontrolnya, dan tabelnya sendiri tidak berubah.
  await page.getByRole("button", { name: "New row" }).click()
  await page.keyboard.type("Internet")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Kategori", "Internet")).toContainText("Belum")
  await expectSaved(page)
  await page.reload()
  await expect(slider).toHaveValue("5")
  await expect(rows).toHaveCount(2)
  await page.getByRole("link", { name: "Open as full page" }).click()
  await expect(rows).toHaveCount(4)
})

test("jenis kontrol lainnya diisi dan dibaca rumus", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Isian", "Isian ")
  await insertTable(page, "Orang")
  await addRow(page, "Ani")
  await addRow(page, "Budi")
  await page.goBack()
  await expect(titleBox(page)).toHaveValue("Isian")
  const add = async (query: string, option: string) => {
    await editor(page)
      .getByText("Isian")
      .click({ position: { x: 4, y: 10 } })
    await page.waitForTimeout(150)
    await page.keyboard.press("End")
    await insert(page, query, option)
  }
  await add("multi", "Multiple select control")
  await page.getByLabel("Option 1", { exact: true }).fill("A")
  await page.getByLabel("Option 1", { exact: true }).press("Enter")
  await page.keyboard.type("B")
  await page.keyboard.press("Escape")
  await add("relation", "Relation control")
  await pickOption(page.getByLabel("Table", { exact: true }), "Orang")
  await page.keyboard.press("Escape")
  for (const [query, option] of [
    ["toggle", "Toggle control"],
    ["scale", "Scale control"],
    ["progress", "Progress control"],
    ["time", "Time control"],
    ["date range", "Date range control"],
  ]) {
    await add(query, option)
    await page.keyboard.press("Escape")
  }
  await add("formula", "Formula")
  await writeFormula(
    page,
    'join([Multiple select], "+") + " " + join([Relation], "+") + " " + if([Toggle], "on", "off") + " " + [Scale] + " " + [Progress] + " " + [Time]'
  )
  await saveFormula(page)

  await page.getByRole("button", { name: "Multiple select: none" }).click()
  await page.getByRole("option", { name: "A", exact: true }).click()
  await page.getByRole("option", { name: "B", exact: true }).click()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Relation: none" }).click()
  await page.getByRole("option", { name: "Budi", exact: true }).click()
  await page.keyboard.press("Escape")
  await page.getByRole("switch", { name: "Toggle" }).click()
  await page.getByRole("button", { name: "Rate 4" }).click()
  await page.getByRole("slider", { name: "Progress" }).fill("30")
  await page.getByLabel("Time", { exact: true }).fill("14:30")
  await expect(result(page)).toHaveText("A+B Budi on 4 30 14:30")
  const range = page.getByRole("combobox", { name: "Date range" })
  await pickOption(range, "Last 7 days")
  await expectSaved(page)
  await page.reload()
  await expect(range).toHaveText("Last 7 days")
  await expect(result(page)).toHaveText("A+B Budi on 4 30 14:30")
  await pickOption(range, "Fixed dates")
  await expect(
    page.getByRole("button", { name: /^Date range dates: / })
  ).toBeVisible()
})
