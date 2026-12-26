import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createTable,
  expectSaved,
  fill,
  openOption,
  panel,
  signIn,
  test,
  pickOption,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")
const item = (page: Page, name: string) =>
  page.getByRole("menuitem", { name: new RegExp(`^${name}`) })

test("klik kanan di sel: sisipkan, salin, kosongkan, dan saring", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Text", "Toko")
  for (const [name, shop] of [
    ["Beras", "Pasar"],
    ["Gula", "Warung"],
    ["Teh", "Pasar"],
  ]) {
    await addRow(page, name)
    await fill(page, "Toko", name, shop)
  }
  const menu = async (column: string, row: string, name: string) => {
    await expect(page.getByRole("menu")).toHaveCount(0)
    await cell(page, column, row).click({ button: "right" })
    await item(page, name).click()
  }

  // Baris barunya tepat di sebelahnya, dan namanya langsung diketik.
  await menu("Name", "Gula", "Insert above")
  await page.keyboard.type("Garam")
  await page.keyboard.press("Enter")
  await expect(rowNames(page)).toHaveText(["Beras", "Garam", "Gula", "Teh"])
  await menu("Toko", "Gula", "Insert below")
  await page.keyboard.type("Kopi")
  await page.keyboard.press("Enter")
  const order = ["Beras", "Garam", "Gula", "Kopi", "Teh"]
  await expect(rowNames(page)).toHaveText(order)

  await menu("Toko", "Gula", "Copy cell")
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("Warung")
  await menu("Toko", "Gula", "Clear cell")
  await expect(cell(page, "Toko", "Gula")).toHaveText("")
  // Sel yang sudah kosong tidak punya isi untuk dihapus.
  await cell(page, "Toko", "Gula").click({ button: "right" })
  await expect(item(page, "Copy cell")).toBeVisible()
  await expect(item(page, "Clear cell")).toHaveCount(0)
  await page.keyboard.press("Escape")

  // Di dalam blok pilihan, menunya berlaku untuk seluruh bloknya.
  await cell(page, "Toko", "Beras").click()
  await page.keyboard.press("Shift+ArrowDown")
  await page.keyboard.press("Shift+ArrowDown")
  await cell(page, "Toko", "Garam").click({ button: "right" })
  await expect(item(page, "Copy 3 cells")).toBeVisible()
  await expect(item(page, "Filter by this value")).toHaveCount(0)
  await page.keyboard.press("Escape")

  await menu("Toko", "Teh", "Filter by this value")
  await expect(rowNames(page)).toHaveText(["Beras", "Teh"])
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Beras", "Teh"])
  await page.getByRole("button", { name: /^Filter/ }).click()
  await page.getByRole("button", { name: "Remove Toko filter" }).click()
  await page.keyboard.press("Escape")
  await expect(rowNames(page)).toHaveText(order)

  // Tabel yang diurutkan menentukan sendiri letak barisnya.
  await page
    .getByRole("button", { name: "Name column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Sort ascending" }).click()
  await cell(page, "Name", "Teh").click({ button: "right" })
  await expect(item(page, "Duplicate")).toBeVisible()
  await expect(item(page, "Insert above")).toHaveCount(0)
  await page.keyboard.press("Escape")

  // Menu yang sama ada di tampilan lain.
  await addView(page, "Board")
  await page.getByRole("link", { name: /^Teh/ }).click({ button: "right" })
  await item(page, "In progress").click()
  await expect(
    page.getByRole("region", { name: "In progress" }).getByRole("link")
  ).toHaveText([/^Teh/])
  await addView(page, "Gallery")
  await page.getByRole("link", { name: /^Teh/ }).click({ button: "right" })
  await item(page, "Open in side peek").click()
  await expect(panel(page)).toBeVisible()
})

test("menu baris ikut kelompoknya, dan tertutup di tabel yang dikunci", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Tugas")
  await addRow(page, "Satu")
  await cell(page, "Status", "Satu").dblclick()
  await page.getByRole("option", { name: "Done" }).click()
  await openOption(page, "Group and sub-items")
  await pickOption(page.getByRole("combobox", { name: "Group by" }), "Status")
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Move Satu" }).click()
  await item(page, "Insert below").click()
  await page.keyboard.type("Dua")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Status", "Dua")).toHaveText("Done")

  await openOption(page, "Lock table")
  await page.getByRole("button", { name: /^Everything/ }).click()
  await page.keyboard.press("Escape")
  // Selnya ditandai mati, jadi Playwright tidak mau menunggunya.
  await cell(page, "Name", "Satu").click({ button: "right", force: true })
  await expect(page.getByRole("menu")).toHaveCount(0)
})

test("menu tab: salin, pindah, ganti wujud, dan hapus tampilan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Tugas")
  await addRow(page, "Satu")
  await addView(page, "List")
  const views = page.getByRole("group", { name: "Views" })
  const tabs = views.getByRole("button", { name: /^(?!Add view)/ })
  const tab = (name: string) => views.getByRole("button", { name, exact: true })
  const choose = (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  await expect(tabs).toHaveText(["Table", "List"])

  // Klik kanan di tab mana pun langsung membuka menunya.
  await tab("Table").click({ button: "right" })
  await choose("Duplicate view")
  await expect(tabs).toHaveText(["Table", "Table (copy)", "List"])
  await expect(tab("Table (copy)")).toHaveAttribute("aria-current", "true")
  await tab("Table (copy)").click()
  await choose("Move right")
  await expect(tabs).toHaveText(["Table", "List", "Table (copy)"])

  await tab("Table (copy)").click()
  await page.getByRole("button", { name: /^View type/ }).click()
  await choose("Gallery")
  await page.keyboard.press("Escape")
  await expect(
    page.getByRole("button", { name: "Actions for Satu" })
  ).toHaveCount(1)

  // Yang dihapus kembali ke tempatnya semula.
  await tab("Table").click({ button: "right" })
  await choose("Delete view")
  await expect(tabs).toHaveText(["List", "Table (copy)"])
  await choose("Undo")
  await expect(tabs).toHaveText(["Table", "List", "Table (copy)"])
  await expectSaved(page)
  await page.reload()
  await expect(tabs).toHaveText(["Table", "List", "Table (copy)"])
})

test("tab tampilan digeser dengan ditarik", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Tugas")
  for (const type of ["List", "Gallery"] as const) await addView(page, type)
  const views = page.getByRole("group", { name: "Views" })
  const tabs = views.getByRole("button", { name: /^(?!Add view)/ })
  const tab = (name: string) => views.getByRole("button", { name, exact: true })
  const line = page.locator("[data-drop-line]")
  const pull = async (name: string, over: string, ratio: number) => {
    const from = (await tab(name).boundingBox())!
    const to = (await tab(over).boundingBox())!
    await page.mouse.move(from.x + 15, from.y + 14)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width * ratio, to.y + 14, { steps: 8 })
  }
  await expect(tabs).toHaveText(["Table", "List", "Gallery"])

  // Tab yang sedang dibuka, tanpa membuka pengaturannya.
  await pull("Gallery", "Table", 0.2)
  await expect(line).toBeVisible()
  await page.mouse.up()
  await expect(tabs).toHaveText(["Gallery", "Table", "List"])
  await expect(page.getByLabel("View name")).toHaveCount(0)

  // Tab lain dipindah tanpa ikut dibuka.
  await pull("Table", "List", 0.8)
  await page.mouse.up()
  await expect(tabs).toHaveText(["Gallery", "List", "Table"])
  await expect(tab("Gallery")).toHaveAttribute("aria-current", "true")

  // Menyorot nama di pengaturannya tidak ikut menarik tabnya.
  // Klik tepat setelah melepas tarikan memang diabaikan.
  await page.waitForTimeout(200)
  await tab("Gallery").click()
  const box = (await page.getByLabel("View name").boundingBox())!
  await page.mouse.move(box.x + 10, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + 150, box.y + 10, { steps: 5 })
  await expect(line).toHaveCount(0)
  await page.mouse.up()
  await page.keyboard.press("Escape")

  await expectSaved(page)
  await page.reload()
  await expect(tabs).toHaveText(["Gallery", "List", "Table"])
})

test("menu tambah kolom: berkelompok dan bisa dicari", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  const search = page.getByRole("combobox", { name: "Search column types" })
  const types = page.getByRole("option")
  const heading = (name: string) =>
    page.getByRole("group", { name, exact: true })

  await page.getByRole("button", { name: "Add column" }).click()
  await expect(heading("Basic")).toBeVisible()
  await expect(heading("Numbers").getByRole("option")).not.toHaveCount(0)

  // Kotak carinya langsung siap diketik, dan mengenal sebutan lain.
  await expect(search).toBeFocused()
  await page.keyboard.type("tags")
  await expect(types).toHaveCount(1)
  await search.fill("tidak ada")
  await expect(page.getByText("No matching column types.")).toBeVisible()
  await search.fill("curr")
  await expect(types).toHaveText([/^Currency/])
  await page.keyboard.press("Enter")

  // Menu kolom barunya terbuka, siap diberi nama.
  await expect(search).toHaveCount(0)
  const name = page.getByLabel("Column name")
  await expect(name).toBeFocused()
  await page.keyboard.type("Harga")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: "Harga column" })).toBeVisible()

  // Ditutup tanpa memilih: tidak ada kolom baru.
  const headers = page.locator("thead th")
  const count = await headers.count()
  await page.getByRole("button", { name: "Add column" }).click()
  await page.keyboard.press("Escape")
  await expect(search).toHaveCount(0)
  await expect(headers).toHaveCount(count)
})

test("dialog tombol dan rumus bertanya sebelum membuang perubahan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Gudang")
  await addColumn(page, "Number", "Jumlah barang yang masih tersisa")
  await addRow(page, "Kopi")
  const add = async (type: string) => {
    await page.getByRole("button", { name: "Add column" }).click()
    await page.getByRole("option", { name: type, exact: true }).click()
  }
  const dialogs = page.getByRole("dialog")
  const ask = page.getByRole("alertdialog")

  // Belum ada yang diubah: langsung tertutup.
  await add("Button")
  await expect(dialogs).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(dialogs).toHaveCount(0)

  await add("Button")
  await page.getByRole("button", { name: "Fill a column" }).click()
  await page.getByRole("button", { name: /^Appearance/ }).click()
  await pickOption(page.getByLabel(/^Color/), "Green")
  // Bagian yang ditutup meringkas isinya.
  await page.getByRole("button", { name: /^Appearance/ }).click()
  await expect(
    page.getByRole("button", { name: "Appearance Green" })
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(ask).toContainText("Discard your changes?")
  await ask.getByRole("button", { name: "Keep editing" }).click()
  await expect(ask).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Appearance Green" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Close" }).click()
  await ask.getByRole("button", { name: "Discard" }).click()
  await expect(dialogs).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Button column" })).toHaveCount(
    0
  )

  await add("Formula")
  await page.getByRole("button", { name: "Tips" }).click()
  await expect(page.getByText("Decimals use a dot.")).toBeVisible()
  // Kursornya tetap di rumus.
  await expect(page.getByRole("textbox", { name: "Formula" })).toBeFocused()
  await page.keyboard.type("1 + 2")
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(dialogs).toHaveCount(0)
})

test("panel baris: petunjuk kolom kosong dan pindah ke baris sebelahnya", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Text", "Toko")
  await addColumn(page, "Checkbox", "Lunas")
  for (const name of ["Beras", "Gula", "Teh"]) await addRow(page, name)
  await fill(page, "Toko", "Beras", "Pasar")
  const opened = panel(page)
  const title = opened.getByRole("textbox", { name: "Page title" })
  const step = (name: string) => opened.getByRole("button", { name })
  const open = async (row: string) => {
    await cell(page, "Name", row).click({ button: "right" })
    await item(page, "Open in side peek").click()
    await expect(title).toHaveValue(row)
  }

  await open("Beras")
  // Status dan tanggal kosong; toko terisi, dan kotak centang tidak pernah kosong.
  await expect(opened.getByText("Empty", { exact: true })).toHaveCount(2)
  await opened.getByLabel(/^Toko, Beras/).click()
  await page.keyboard.press("Control+A")
  await page.keyboard.press("Delete")
  await expect(opened.getByText("Empty", { exact: true })).toHaveCount(2)
  await page.keyboard.press("Enter")
  await expect(opened.getByText("Empty", { exact: true })).toHaveCount(3)

  await expect(step("Previous row")).toBeDisabled()
  await step("Next row").click()
  await expect(title).toHaveValue("Gula")
  await step("Next row").click()
  await expect(title).toHaveValue("Teh")
  await expect(step("Next row")).toBeDisabled()
  await step("Previous row").click()
  await expect(title).toHaveValue("Gula")
  // Kembali menutup panelnya, bukan mengulang baris satu per satu.
  await page.goBack()
  await expect(opened).toHaveCount(0)

  // Ikut urutan tampilannya.
  await page
    .getByRole("button", { name: "Name column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Sort descending" }).click()
  await page.keyboard.press("Escape")
  await expect(rowNames(page)).toHaveText(["Teh", "Gula", "Beras"])
  await open("Gula")
  await step("Next row").click()
  await expect(title).toHaveValue("Beras")
})
