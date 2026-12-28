import { readFile } from "node:fs/promises"
import { expect, type Page } from "@playwright/test"
import { strToU8, zipSync } from "fflate"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  fill,
  openOption,
  paste,
  pickOption,
  signIn,
  test,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")

/** Tabel dengan nama dan harga di tiap barisnya. */
async function shop(
  page: Page,
  text = "Beras\t\t\t5\nGula\t\t\t7\nTeh\t\t\t9"
) {
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  await addRow(page, "x")
  await cell(page, "Name", "x").focus()
  await paste(page, text)
  await expect(page.getByText(/^Pasted \d+ cells\.$/)).toBeVisible()
  await expectSaved(page)
}

/** Pemberitahuan yang terbaru ada paling depan. */
const undoToast = (page: Page) =>
  page
    .locator("[data-sonner-toast][data-front=true]")
    .getByRole("button", { name: "Undo" })
    .click()

const downloaded = async (page: Page, act: () => Promise<void>) => {
  const [download] = await Promise.all([page.waitForEvent("download"), act()])
  return {
    name: download.suggestedFilename(),
    text: await readFile(await download.path(), "utf8"),
  }
}

test("teks beberapa baris di satu sel", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Catatan")
  await addColumn(page, "Text", "Isi")
  await addRow(page, "Satu")
  await cell(page, "Isi", "Satu").focus()
  await page.keyboard.type("atas")
  await page.keyboard.press("Shift+Enter")
  await page.keyboard.type("bawah")
  await page.keyboard.press("Enter")
  await expect(page.locator("textarea[aria-label='Isi, Satu']")).toHaveCount(0)
  await expectSaved(page)
  // Dibuka lagi, barisnya masih dua.
  await cell(page, "Isi", "Satu").dblclick()
  await expect(page.locator("textarea[aria-label='Isi, Satu']")).toHaveValue(
    "atas\nbawah"
  )
  await page.keyboard.press("Escape")
  // Salinan Excel yang selnya dua baris tidak digabung.
  await cell(page, "Isi", "Satu").focus()
  await paste(page, '"a\nb"\tx')
  await expect(page.getByText(/^Pasted/)).toBeVisible()
  await cell(page, "Isi", "Satu").dblclick()
  await expect(page.locator("textarea[aria-label='Isi, Satu']")).toHaveValue(
    "a\nb"
  )
})

test("ringkasan sel, isi ke kanan, dan lebar kolom otomatis", async ({
  page,
}) => {
  await shop(page)
  await addColumn(page, "Number", "Diskon")
  await cell(page, "Harga", "Beras").focus()
  await page.keyboard.press("Shift+ArrowDown")
  await page.keyboard.press("Shift+ArrowDown")
  const summary = page.getByRole("status", { name: "Selected cells" })
  await expect(summary).toContainText(/Sum\s*21/)
  await expect(summary).toContainText(/Average\s*7/)

  await page.keyboard.press("Shift+ArrowRight")
  await page.keyboard.press("Control+r")
  await expect(cell(page, "Diskon", "Teh")).toHaveText("9")
  await page.keyboard.press("Control+z")
  await expect(cell(page, "Diskon", "Teh")).toHaveText("")
  await page.keyboard.press("Escape")

  await fill(
    page,
    "Name",
    "Gula",
    "Gula pasir kemasan satu kilogram dari pasar"
  )
  const head = page.locator("th[data-column]").first()
  const before = (await head.boundingBox())!
  await page.mouse.dblclick(before.x + before.width - 1, before.y + 12)
  await expect
    .poll(async () => (await head.boundingBox())!.width)
    .toBeGreaterThan(before.width + 20)
  const name = cell(page, "Name", "Gula pasir kemasan satu kilogram dari pasar")
  const cut = await name.evaluate((el) =>
    [el, ...el.querySelectorAll("*")].some(
      (part) => part.scrollWidth > part.clientWidth + 1 && part.clientWidth > 0
    )
  )
  expect(cut).toBe(false)

  await cell(page, "Harga", "Teh").focus()
  await page.keyboard.press("Control+Enter")
  await expect(
    page.getByRole("complementary", { name: "Opened row" })
  ).toBeVisible()
})

test("keterangan kolom muncul saat judulnya disorot", async ({ page }) => {
  await shop(page)
  const head = page.getByRole("button", { name: "Harga column" })
  await head.click({ button: "right" })
  await page.getByLabel("Column description").fill("Isi tanpa PPN")
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await page.reload()
  await head.hover()
  await expect(
    page.locator("[data-slot=tooltip-content]").getByText("Isi tanpa PPN")
  ).toBeVisible()
  await addView(page, "List")
  await openOption(page, "View type")
  await page.getByRole("button", { name: "Form", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Harga")).toHaveAccessibleDescription(
    "Isi tanpa PPN"
  )
})

test("baris yang dicentang digandakan, disalin, dan diekspor", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await shop(page)
  const pick = async (name: string) => {
    await cell(page, "Name", name).hover()
    await page.getByRole("checkbox", { name: `Select ${name}` }).click()
  }
  await pick("Beras")
  await pick("Teh")
  const bar = page.getByRole("toolbar", { name: "Selected rows" })
  await bar.getByRole("button", { name: "Copy" }).click()
  await expect(page.getByText("2 rows copied.")).toBeVisible()
  // Papan klip Windows mengganti akhir barisnya.
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied.replaceAll("\r\n", "\n")).toBe("Beras\t\t\t5\nTeh\t\t\t9")
  const file = await downloaded(page, () =>
    bar.getByRole("button", { name: "Export" }).click()
  )
  expect(file.name).toBe("Belanja.csv")
  expect(file.text).toContain("Beras,,,5")
  expect(file.text).not.toContain("Gula")

  await bar.getByRole("button", { name: "Duplicate" }).click()
  await expect(page.getByText("2 rows duplicated.")).toBeVisible()
  await expect(rowNames(page)).toHaveCount(5)
  await expect(rowNames(page).nth(1)).toContainText("Beras")
  await undoToast(page)
  await expect(rowNames(page)).toHaveText(["Beras", "Gula", "Teh"])
})

test("tampilan yang disaring diekspor apa adanya", async ({ page }) => {
  await shop(page)
  await page.getByRole("button", { name: "Search this table" }).click()
  await page.keyboard.type("Gula")
  await expect(rowNames(page)).toHaveText(["Gula"])
  const file = await downloaded(page, () =>
    openOption(page, "Export view as CSV")
  )
  expect(file.text).toContain("Gula,,,7")
  expect(file.text).not.toContain("Beras")
})

test("cari dan ganti isi sel, lalu diurungkan", async ({ page }) => {
  await shop(page, "Toko A\t\t\t5\nToko B\t\t\t7\nPasar\t\t\t9")
  await openOption(page, "Find and replace")
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Find").fill("toko")
  await dialog.getByLabel("Replace with").fill("Kios")
  await expect(dialog.getByRole("status")).toHaveText("2 matches in 2 cells")
  await dialog.getByRole("button", { name: "Replace all" }).click()
  await expect(rowNames(page)).toHaveText(["Kios A", "Kios B", "Pasar"])
  // Selama masih menyimpan, dialognya yang menerima ketikan.
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press("Control+z")
  await expect(rowNames(page)).toHaveText(["Toko A", "Toko B", "Pasar"])
})

test("CSV ditambahkan ke tabel yang ada", async ({ page }) => {
  await shop(page)
  await openOption(page, "Import CSV or Excel")
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("File to import").setInputFiles({
    name: "stok.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Name;harga;Jenis;Kode\nKopi;1.500,5;Minum;1\nSusu;2.000;Minum;2\nRoti;3.000;Makan;3\nMie;4.000;Makan;4"
    ),
  })
  await expect(dialog.getByLabel("Import harga as")).toContainText("Harga")
  await expect(dialog.getByLabel("Import Jenis as")).toContainText("Select")
  await pickOption(dialog.getByLabel("Import Kode as"), "Don’t import")
  await dialog.getByRole("button", { name: "Import 4 rows" }).click()
  await expect(page.getByText("4 rows imported.")).toBeVisible()
  await expect(rowNames(page)).toHaveCount(7)
  await expect(cell(page, "Harga", "Kopi")).toHaveText("1,500.5")
  await expect(cell(page, "Jenis", "Roti")).toHaveText("Makan")
  await expect(page.getByRole("button", { name: "Kode column" })).toHaveCount(0)
  await undoToast(page)
  await expect(rowNames(page)).toHaveText(["Beras", "Gula", "Teh"])
  await expect(page.getByRole("button", { name: "Jenis column" })).toHaveCount(
    0
  )
})

/** Buku kerja Excel dengan dua lembar, tanggal, dan persen. */
function workbook() {
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
  const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  const sheet = (rows: string) =>
    strToU8(`<worksheet ${ns}><sheetData>${rows}</sheetData></worksheet>`)
  return Buffer.from(
    zipSync({
      "xl/workbook.xml": strToU8(
        `<workbook ${ns} xmlns:r="${rel}"><sheets><sheet name="Januari" sheetId="1" r:id="rId1"/><sheet name="Februari" sheetId="2" r:id="rId2"/></sheets></workbook>`
      ),
      "xl/_rels/workbook.xml.rels": strToU8(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>`
      ),
      "xl/sharedStrings.xml": strToU8(
        `<sst ${ns}><si><t>Barang</t></si><si><t>Tanggal beli</t></si><si><t>Potongan</t></si><si><r><t>Be</t></r><r><t>ras</t></r></si></sst>`
      ),
      "xl/styles.xml": strToU8(
        `<styleSheet ${ns}><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="9"/></cellXfs></styleSheet>`
      ),
      "xl/worksheets/sheet1.xml": sheet(
        `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" s="1"><v>46381</v></c><c r="C2" s="2"><v>0.1</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>Gula</t></is></c><c r="C3" s="2"><v>0.25</v></c></row>`
      ),
      "xl/worksheets/sheet2.xml": sheet(
        `<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Kopi</t></is></c></row>`
      ),
    })
  )
}

test("file Excel menjadi tabel baru di halaman", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Keuangan", "Pengantar")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/import")
  await page.getByRole("option", { name: /^Import CSV or Excel/ }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("File to import").setInputFiles({
    name: "Belanja 2026.xlsx",
    mimeType: "application/octet-stream",
    buffer: workbook(),
  })
  await expect(dialog.getByLabel("Table name")).toHaveValue("Belanja 2026")
  await pickOption(dialog.getByRole("combobox", { name: "Sheet" }), "Februari")
  await expect(
    dialog.getByRole("button", { name: "Import 1 row" })
  ).toBeVisible()
  await pickOption(dialog.getByRole("combobox", { name: "Sheet" }), "Januari")
  await dialog.getByRole("button", { name: "Import 2 rows" }).click()
  const table = editor(page).getByRole("region", {
    name: "Table Belanja 2026",
  })
  await expect(cell(table, "Tanggal beli", "Beras")).toHaveText("Dec 25, 2026")
  await expect(cell(table, "Potongan", "Gula")).toHaveText("25%")
  await expect(
    table.getByRole("button", { name: "Barang column" })
  ).toBeVisible()
  await expectSaved(page)
  await page.reload()
  await expect(cell(table, "Potongan", "Beras")).toHaveText("10%")
})

test("kelompok papan dilipat, disembunyikan, dan ditampilkan lagi", async ({
  page,
}) => {
  await shop(page, "Beras\tDone\t\t5\nGula\tDone\t\t7\nTeh\t\t\t9")
  await addView(page, "Board")
  const done = page.getByRole("region", { name: "Done", exact: true })
  await expect(done.getByRole("link", { name: /Beras/ })).toBeVisible()
  const menu = async (item: string) => {
    await done.hover()
    await done.getByRole("button", { name: "Group Done menu" }).click()
    await page.getByRole("menuitem", { name: item }).click()
  }
  await menu("Collapse")
  await expect(done.getByRole("link")).toHaveCount(0)
  await expectSaved(page)
  await page.reload()
  await done.getByRole("button", { name: "Expand group Done" }).click()
  await expect(done.getByRole("link", { name: /Gula/ })).toBeVisible()

  await menu("Hide group")
  await expect(done).toHaveCount(0)
  await page.keyboard.press("Control+z")
  await expect(done).toBeVisible()
  await menu("Hide group")
  await page.getByRole("button", { name: "Show group Done" }).click()
  await expect(done.getByRole("link", { name: /Beras/ })).toBeVisible()
  await expect(page.getByRole("region", { name: "Hidden groups" })).toHaveCount(
    0
  )
})
