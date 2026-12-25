import { expect, type Locator, type Page } from "@playwright/test"
import {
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
  await step.getByLabel(/^(Table|Which rows)/).selectOption({ label: name })
}

/** Syarat "kolom adalah nilai" di sebuah langkah. */
async function where(step: Locator, column: string, value: string) {
  await step.getByRole("button", { name: "Add filter" }).click()
  await step
    .getByLabel("Columns", { exact: true })
    .selectOption({ label: column })
  const filter = step.getByRole("group", { name: `${column} filter` })
  await filter
    .getByLabel("Condition", { exact: true })
    .selectOption({ label: column === "Name" ? "is" : "=" })
  await filter.getByLabel("Value", { exact: true }).fill(value)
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
  const type = async (text: string, option: RegExp) => {
    await page.waitForTimeout(150)
    await page.keyboard.type(text)
    await page.getByRole("option", { name: option }).first().click()
  }
  await editor(page).locator("p").last().click()
  await type("/slider", /^Slider control/)
  await page.keyboard.type("Jumlah")
  await page.keyboard.press("Escape")
  const slider = page.getByRole("slider", { name: "Jumlah" })
  await slider.fill("3")
  await page.keyboard.press("Tab")
  await editor(page).locator(".bn-block-outer").last().click()
  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await type("/button", /^Button/)

  await page.getByLabel("Button label").fill("Jual")
  const first = action(page, 1)
  await first.getByLabel("When pressed").selectOption("change")
  await chooseTable(first, "Barang")
  await where(first, "Name", "Kopi")
  await first.getByRole("button", { name: "Fill a column" }).click()
  await first.getByLabel("Column to fill").selectOption({ label: "Stok" })
  await formula(
    page,
    first.getByRole("button", { name: "Use a formula" }),
    "[Stok] - [Button page.Jumlah]",
    "For “Kopi”: 7"
  )
  const more = page.getByRole("button", { name: "Add another action" })
  await more.click()
  const second = action(page, 2)
  await second.getByLabel("Then").selectOption("copy")
  await formula(
    page,
    second.getByRole("button", { name: "Use a formula" }),
    '"Sisa " + sum([Barang.Stok])',
    "Result: Sisa 17"
  )
  await more.click()
  const third = action(page, 3)
  await third.getByLabel("Then").selectOption("control")
  await third.getByLabel(/^Control/).selectOption({ label: "Jumlah" })
  await third.getByLabel("Value", { exact: true }).fill("0")

  // Tulisan dan matinya mengikuti kontrolnya.
  await page.getByRole("button", { name: "More options" }).click()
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

  await page.getByRole("button", { name: "Jual 3", exact: true }).click()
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
  const addButton = async (
    name: string,
    kind: string,
    setUp: (step: Locator) => Promise<void>
  ) => {
    await page.getByRole("button", { name: "Add column" }).click()
    await page.getByRole("menuitem", { name: "Button", exact: true }).click()
    const step = action(page, 1)
    await step.getByLabel("When pressed").selectOption(kind)
    await setUp(step)
    await save(page)
    await page.getByLabel("Column name").fill(name)
    await page.keyboard.press("Enter")
  }
  await addButton("Buang", "delete", async (step) => {
    await chooseTable(step, "Rows in Stok (this table)")
    await expect(step).toContainText("Every row in the table goes to Trash")
    await where(step, "Sisa", "0")
    await page.getByRole("button", { name: "More options" }).click()
    await page
      .getByRole("checkbox", { name: "Ask for confirmation first" })
      .check()
    await page.getByLabel("Question").fill("Buang yang habis?")
    await page.getByLabel(/^Color/).selectOption("red")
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
  await addButton("Isi", "change", async (step) => {
    await chooseTable(step, "Stok (this table)")
    await where(step, "Name", "Susu")
    await step.getByRole("button", { name: "Fill a column" }).click()
    await step.getByLabel("Column to fill").selectOption({ label: "Sisa" })
    await step.getByLabel("How to fill").selectOption("add")
    await step.getByRole("spinbutton", { name: "Value" }).fill("4")
    await step
      .getByRole("checkbox", { name: "If no row matches, add one" })
      .check()
  })
  await addButton("Lihat", "show", async (step) => {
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

  await page.getByRole("button", { name: "Lihat, Kopi" }).click()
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
