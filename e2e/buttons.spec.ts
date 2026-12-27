import { expect, type Locator, type Page } from "@playwright/test"
import {
  chooseAction,
  addRow,
  addColumn,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  fill,
  insertTable,
  panel,
  signIn,
  test,
  pickOption,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator('[aria-label^="Name, "]:not(input)')
const action = (page: Page, n: number) =>
  page.getByRole("region", { name: `Action ${n}` })
const toast = (page: Page, text: string) =>
  page.getByRole("listitem").filter({ hasText: text }).first()
const save = (page: Page) =>
  page.getByRole("button", { name: "Save", exact: true }).click()

/** Tulis rumus di dialog yang dibuka tombol `trigger`, lalu simpan. */
async function formula(
  page: Page,
  trigger: Locator,
  text: string,
  status?: string
) {
  await trigger.click()
  const dialog = page.getByRole("dialog").filter({
    has: page.getByRole("button", { name: "Save formula" }),
  })
  await dialog.getByLabel("Formula", { exact: true }).fill(text)
  if (status) await expect(dialog.getByRole("status")).toHaveText(status)
  await dialog.getByRole("button", { name: "Save formula" }).click()
  await expect(dialog).toHaveCount(0)
}

async function chooseTable(step: Locator, name: string) {
  await pickOption(step.getByLabel(/^(Table|Which rows)/), name)
}

/** Syarat "kolom adalah nilai" di sebuah langkah. */
async function where(step: Locator, column: string, value: string) {
  await step.getByRole("button", { name: "Add filter" }).click()
  await pickOption(step.getByLabel("Columns", { exact: true }), column)
  const filter = step.getByRole("group", { name: `${column} filter` })
  await pickOption(
    filter.getByLabel("Condition", { exact: true }),
    column === "Name" ? "is" : "="
  )
  await filter.getByLabel("Value", { exact: true }).fill(value)
}

/** Tambah kolom tombol `name` di tabel yang terbuka. */
async function addButtonColumn(
  page: Page,
  name: string,
  kind: string,
  setUp: (step: Locator) => Promise<void>
) {
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("option", { name: "Button", exact: true }).click()
  const step = action(page, 1)
  await chooseAction(step.getByLabel("When pressed"), kind)
  await setUp(step)
  await save(page)
  await page.getByLabel("Column name").fill(name)
  await page.keyboard.press("Enter")
}

/** Ketik di editor, lalu pilih dari menu garis miring. */
async function slash(page: Page, text: string, option: RegExp) {
  await page.waitForTimeout(150)
  await page.keyboard.type(text)
  await page.getByRole("option", { name: option }).first().click()
}

test("tombol di halaman mengubah tabel dan mengisi kontrol", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await signIn(page)
  await createPage(page, "Toko")
  const home = page.url()
  await insertTable(page, "Barang")
  const stock = page.url()
  await addColumn(page, "Number", "Stok")
  for (const [name, count] of [
    ["Kopi", "10"],
    ["Teh", "7"],
  ]) {
    await addRow(page, name)
    await fill(page, "Stok", name, count)
  }
  await expectSaved(page)
  await page.goto(home)
  await editor(page).locator("p").last().click()
  await slash(page, "/slider", /^Slider control/)
  await page.keyboard.type("Jumlah")
  await page.keyboard.press("Escape")
  const slider = page.getByRole("slider", { name: "Jumlah" })
  await slider.fill("3")
  await page.keyboard.press("Tab")
  await editor(page).locator(".bn-block-outer").last().click()
  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await slash(page, "/button", /^Button/)

  await page.getByLabel("Button label").fill("Jual")
  const first = action(page, 1)
  await chooseAction(first.getByLabel("When pressed"), "Change rows in a table")
  await chooseTable(first, "Barang")
  await where(first, "Name", "Kopi")
  await first.getByRole("button", { name: "Fill a column" }).click()
  await pickOption(first.getByLabel("Column to fill"), "Stok")
  await formula(
    page,
    first.getByRole("button", { name: "Use a formula" }),
    "[Stok] - [Button page.Jumlah]",
    "For “Kopi”: 7"
  )
  const more = page.getByRole("button", { name: "Add another action" })
  await more.click()
  const second = action(page, 2)
  await chooseAction(second.getByLabel("Then"), "Copy text")
  await formula(
    page,
    second.getByRole("button", { name: "Use a formula" }),
    '"Sisa " + sum([Barang.Stok])',
    "Result: Sisa 17"
  )
  await more.click()
  const third = action(page, 3)
  await chooseAction(third.getByLabel("Then"), "Set a control on this page")
  await pickOption(third.getByLabel(/^Control/), "Jumlah")
  await third.getByLabel("Value", { exact: true }).fill("0")

  // Tulisan dan matinya mengikuti kontrolnya.
  await page.getByRole("button", { name: /^Appearance/ }).click()
  await page.getByRole("button", { name: /^Advanced/ }).click()
  await formula(
    page,
    page.getByRole("button", { name: "Label formula" }),
    '"Jual " + [Jumlah]',
    "Result: Jual 3"
  )
  await formula(
    page,
    page.getByRole("button", { name: "Disable if" }),
    "[Jumlah] = 0",
    "Now: false"
  )
  await save(page)
  await expectSaved(page)
  await page.reload()

  // Tanpa warna pilihan, tampilannya seperti tombol utama aplikasi.
  const sell = page.getByRole("button", { name: "Jual 3", exact: true })
  await expect(sell).toHaveClass(/bg-primary/)
  await sell.click()
  const done = toast(page, "1 row changed in “Barang”. Copied to clipboard.")
  await expect(done).toBeVisible()
  await expect(slider).toHaveValue("0")
  await expect(
    page.getByRole("button", { name: "Jual 0", exact: true })
  ).toBeDisabled()
  // Langkah kedua sudah membaca hasil langkah pertama.
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Sisa 14"
  )
  await expectSaved(page)
  const other = await context.newPage()
  await other.goto(stock)
  await expect(cell(other, "Stok", "Kopi")).toHaveText("7")
  await expect(cell(other, "Stok", "Teh")).toHaveText("7")

  // Satu Undo mengembalikan tabel dan kontrolnya.
  await done.getByRole("button", { name: "Undo" }).click()
  await expect(slider).toHaveValue("3")
  await expect(
    page.getByRole("button", { name: "Jual 3", exact: true })
  ).toBeEnabled()
  await expectSaved(page)
  await other.reload()
  await expect(cell(other, "Stok", "Kopi")).toHaveText("10")

  // Tombol yang hanya mengisi kontrol juga bisa diurungkan.
  await page
    .getByRole("button", { name: "Jual 3", exact: true })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Remove action 1" }).click()
  await page.getByRole("button", { name: "Remove action 1" }).click()
  await save(page)
  await page.getByRole("button", { name: "Jual 3", exact: true }).click()
  await expect(slider).toHaveValue("0")
  await toast(page, "Controls updated.")
    .getByRole("button", { name: "Undo" })
    .click()
  await expect(slider).toHaveValue("3")
})

test("tombol memilih baris dengan syarat, bertanya, dan bisa mati", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Stok")
  await addColumn(page, "Number", "Sisa")
  for (const [name, count] of [
    ["Kopi", "5"],
    ["Teh", "0"],
    ["Gula", "0"],
  ]) {
    await addRow(page, name)
    await fill(page, "Sisa", name, count)
  }
  await addButtonColumn(page, "Buang", "Move rows to Trash", async (step) => {
    await chooseTable(step, "Rows in Stok (this table)")
    await expect(step).toContainText("Every row in the table goes to Trash")
    await where(step, "Sisa", "0")
    await page.getByRole("button", { name: /^Appearance/ }).click()
    await page.getByRole("button", { name: /^Messages/ }).click()
    await page.getByRole("button", { name: /^Advanced/ }).click()
    await page
      .getByRole("checkbox", { name: "Ask for confirmation first" })
      .check()
    await page.getByLabel("Question").fill("Buang yang habis?")
    await pickOption(page.getByLabel(/^Color/), "Red")
    await formula(
      page,
      page.getByRole("button", { name: "Label formula" }),
      '"Buang dari " + [Name]',
      "For “Kopi”: Buang dari Kopi"
    )
    await formula(
      page,
      page.getByRole("button", { name: "Disable if" }),
      "[Sisa] = 0",
      "Matches 2 of 3 rows."
    )
  })
  await addButtonColumn(page, "Isi", "Change rows in a table", async (step) => {
    await chooseTable(step, "Stok (this table)")
    await where(step, "Name", "Susu")
    await step.getByRole("button", { name: "Fill a column" }).click()
    await pickOption(step.getByLabel("Column to fill"), "Sisa")
    await pickOption(step.getByLabel("How to fill"), "add")
    await step.getByRole("spinbutton", { name: "Value" }).fill("4")
    await step
      .getByRole("checkbox", { name: "If no row matches, add one" })
      .check()
  })
  await addButtonColumn(page, "Lihat", "Open a row", async (step) => {
    await chooseTable(step, "Rows in Stok (this table)")
    await where(step, "Name", "Teh")
  })

  // Tulisannya dari rumus, dan yang memenuhi syaratnya mati.
  const remove = (row: string) =>
    page.getByRole("button", { name: `Buang dari ${row}, ${row}` })
  await expect(remove("Teh")).toBeDisabled()
  await remove("Kopi").click()
  const question = page.getByRole("alertdialog")
  await expect(question).toContainText("Buang yang habis?")
  await question.getByRole("button", { name: "Cancel" }).click()
  await expect(rowNames(page)).toHaveCount(3)

  // Tanpa warna pilihan, tampilannya seperti tombol utama aplikasi.
  const view = page.getByRole("button", { name: "Lihat, Kopi" })
  await expect(view).toHaveClass(/bg-primary/)
  await expect(remove("Kopi")).not.toHaveClass(/bg-primary/)
  await view.click()
  await expect(panel(page).getByLabel("Page title")).toHaveValue("Teh")
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)

  await remove("Kopi").click()
  await question.getByRole("button", { name: "Continue" }).click()
  const trashed = toast(page, "2 rows in “Stok” moved to Trash.")
  await expect(trashed).toBeVisible()
  await expect(rowNames(page)).toHaveText(["Kopi"])
  await trashed.getByRole("button", { name: "Undo" }).click()
  await expect(rowNames(page)).toHaveCount(3)

  // Yang pertama menambah baris, berikutnya mengubah baris yang sama.
  const add = page.getByRole("button", { name: "Isi, Kopi" })
  await add.click()
  await expect(toast(page, "Row added to “Stok”.")).toBeVisible()
  await expect(cell(page, "Sisa", "Susu")).toHaveText("4")
  await add.click()
  await expect(toast(page, "1 row changed in “Stok”.")).toBeVisible()
  await expect(cell(page, "Sisa", "Susu")).toHaveText("8")
  await expect(rowNames(page)).toHaveCount(4)
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Sisa", "Susu")).toHaveText("8")
  await expect(remove("Gula")).toBeDisabled()
})

test("tombol menekan tombol lain dan mengekspor baris", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Gudang")
  await addColumn(page, "Number", "Sisa")
  for (const [name, count] of [
    ["Kopi", "5"],
    ["Teh", "0"],
    ["Gula", "2"],
  ]) {
    await addRow(page, name)
    await fill(page, "Sisa", name, count)
  }
  await addButtonColumn(
    page,
    "Kurangi",
    "Fill columns in this row",
    async (step) => {
      await step.getByRole("button", { name: "Fill a column" }).click()
      await pickOption(step.getByLabel("Column to fill"), "Sisa")
      await pickOption(step.getByLabel("How to fill"), "add")
      await step.getByRole("spinbutton", { name: "Value" }).fill("-1")
      await page.getByRole("button", { name: /^Advanced/ }).click()
      await formula(
        page,
        page.getByRole("button", { name: "Disable if" }),
        "[Sisa] = 0",
        "Matches 1 of 3 rows."
      )
    }
  )
  await addButtonColumn(page, "Semua", "Press other buttons", async (step) => {
    await pickOption(
      step.getByLabel(/^Where the button is/),
      "Rows in Gudang (this table)"
    )
    await pickOption(step.getByLabel(/^Button to press/), "Kurangi")
  })
  await addButtonColumn(page, "Unduh", "Export rows to CSV", async (step) => {
    await where(step, "Sisa", "4")
  })

  // Daftar aksinya: sebutan lain ikut dicari, dan memilih aksi yang sama
  // tidak menghapus isiannya.
  await page
    .getByRole("button", { name: "Unduh, Kopi" })
    .click({ button: "right" })
  const kind = action(page, 1).getByLabel("When pressed")
  const options = page.getByRole("listbox").getByRole("option")
  const search = page.getByLabel("Search actions")
  await kind.click()
  await expect(options.filter({ hasText: "Create a page" })).toHaveCount(0)
  await expect(
    page.getByRole("group", { name: "Rows", exact: true }).getByRole("option")
  ).toHaveCount(7)
  await search.fill("hyperlink")
  await expect(options).toHaveText(["Open a link"])
  await search.fill("zzz")
  await expect(page.getByText("No matching actions.")).toBeVisible()
  await search.fill("download")
  await expect(options).toHaveText(["Export rows to CSV"])
  await page.keyboard.press("Enter")
  await expect(search).toHaveCount(0)
  await expect(
    action(page, 1).getByRole("group", { name: "Sisa filter" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Cancel" }).click()

  // Yang sedang mati dilewati, dan satu Undo mengembalikan semuanya.
  await page.getByRole("button", { name: "Semua, Teh" }).click()
  const pressed = toast(page, "“Kurangi” pressed in 2 rows of “Gudang”.")
  await expect(pressed).toContainText("1 skipped because it’s disabled there.")
  await expect(cell(page, "Sisa", "Kopi")).toHaveText("4")
  await expect(cell(page, "Sisa", "Teh")).toHaveText("0")
  await expect(cell(page, "Sisa", "Gula")).toHaveText("1")

  const downloading = page.waitForEvent("download")
  await page.getByRole("button", { name: "Unduh, Gula" }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe("Gudang.csv")
  const { readFile } = await import("node:fs/promises")
  expect(await readFile(await download.path(), "utf8")).toBe(
    "\ufeffName,Status,Date,Sisa\r\nKopi,,,4\r\n"
  )
  await expect(toast(page, "1 row exported to Gudang.csv.")).toBeVisible()

  await pressed.getByRole("button", { name: "Undo" }).click()
  await expect(cell(page, "Sisa", "Kopi")).toHaveText("5")
  await expect(cell(page, "Sisa", "Gula")).toHaveText("2")
  await expectSaved(page)
})

test("tombol halaman mengembalikan kontrol dan menyalin halaman", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Kasir")
  await editor(page).locator("p").last().click()
  await slash(page, "/slider", /^Slider control/)
  await page.keyboard.type("Jumlah")
  await page
    .getByRole("button", { name: "Starting value", exact: true })
    .click()
  await page.getByRole("slider", { name: "Starting value" }).fill("4")
  await page.keyboard.press("Escape")
  const slider = page.getByRole("slider", { name: "Jumlah" })
  await slider.fill("9")
  await page.keyboard.press("Tab")
  await editor(page).locator(".bn-block-outer").last().click()
  await page.keyboard.press("Control+End")
  // Tiap tombol diletakkan di bawah tulisannya sendiri.
  for (const label of ["Awal", "Tekan", "Salin"]) {
    await page.keyboard.press("Enter")
    await page.keyboard.type(`Baris ${label}`)
  }

  const addButton = async (
    label: string,
    kind: string,
    setUp?: (step: Locator) => Promise<unknown>
  ) => {
    await editor(page).getByText(`Baris ${label}`).click()
    await page.waitForTimeout(150)
    await page.keyboard.press("End")
    await page.keyboard.press("Enter")
    await slash(page, "/button", /^Button/)
    await page.getByLabel("Button label").fill(label)
    const step = action(page, 1)
    await chooseAction(step.getByLabel("When pressed"), kind)
    await setUp?.(step)
    await save(page)
  }
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const pushes = (name: string) => (step: Locator) =>
    pickOption(step.getByLabel(/^Button to press/), name)

  await addButton("Awal", "Reset controls on this page", async () => {
    await page.getByRole("button", { name: /^Appearance/ }).click()
    await page.getByRole("button", { name: /^Messages/ }).click()
    await pickOption(page.getByLabel(/^Size/), "Large")
    const message = page.getByRole("group", { name: "Message when it’s done" })
    await formula(
      page,
      message.getByRole("button", { name: "Use a formula" }),
      '"Kembali ke " + [Jumlah]',
      "Result: Kembali ke 9"
    )
  })
  await expect(button("Awal")).toHaveCSS("height", "44px")
  // Pesannya dihitung setelah langkahnya selesai.
  await button("Awal").click()
  await expect(slider).toHaveValue("4")
  const done = toast(page, "Kembali ke 4")
  await expect(done).toBeVisible()
  // Bila tidak ada yang dikerjakan, laporannya tetap yang biasa.
  await button("Awal").click()
  await expect(toast(page, "Nothing to reset.")).toBeVisible()
  await done.getByRole("button", { name: "Undo" }).click()
  await expect(slider).toHaveValue("9")

  // Menekan tombol lain di halaman yang sama.
  await addButton("Tekan", "Press other buttons", pushes("Awal"))
  await button("Tekan").click()
  await expect(slider).toHaveValue("4")
  await expect(toast(page, "Kembali ke 4")).toBeVisible()

  // Dua tombol yang saling menekan berhenti dengan penjelasan.
  await button("Awal").click({ button: "right" })
  await chooseAction(
    action(page, 1).getByLabel("When pressed"),
    "Press other buttons"
  )
  await pushes("Tekan")(action(page, 1))
  await save(page)
  await button("Tekan").click()
  await expect(toast(page, "“Tekan” ends up pressing itself.")).toBeVisible()

  await addButton("Salin", "Duplicate a page")
  await expectSaved(page)
  const home = page.url()
  await button("Salin").click()
  await expect(page.getByLabel("Page title").first()).toHaveValue(
    "Kasir (copy)"
  )
  expect(page.url()).not.toBe(home)
  await expect(slider).toHaveValue("4")
  // Tombol di salinannya menyalin halamannya sendiri.
  await button("Salin").click()
  await expect(page.getByLabel("Page title").first()).toHaveValue(
    "Kasir (copy) (copy)"
  )
})
