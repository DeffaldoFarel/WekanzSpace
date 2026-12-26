import { expect, type Page } from "@playwright/test"
import {
  chooseAction,
  PNG,
  addColumn,
  addRow,
  addView,
  cell,
  createPage,
  createTable,
  drag,
  expectSaved,
  fill,
  insertTable,
  panel,
  signIn,
  test,
  openOption,
  trashRow,
  pickOption,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")
const indent = async (page: Page, row: string) =>
  (await cell(page, "Name", row).boundingBox())!.x

test("sub-baris: tambah, lipat, pindahkan, dan hitung", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Proyek")
  await addColumn(page, "Number", "Jam")
  for (const name of ["Rumah", "Kantor"]) await addRow(page, name)
  await openOption(page, "Group and sub-items")
  await pickOption(page.getByRole("combobox", { name: "Sub-items" }), "On")
  await expect(
    page.getByRole("combobox", { name: "Sub-items" })
  ).not.toHaveText("Off")
  await page.keyboard.press("Escape")
  // Kolom relasinya ada, tetapi tidak memenuhi tabel.
  await page.getByRole("button", { name: "Options", exact: true }).click()
  await expect(
    page.getByRole("button", { name: "Columns 2 hidden" })
  ).toBeVisible()
  await page.keyboard.press("Escape")

  const addPart = async (parent: string, name: string) => {
    await cell(page, "Name", parent).hover()
    await page
      .getByRole("button", { name: `Add sub-item to ${parent}` })
      .click()
    await expect(
      page.locator('input[aria-label="Name, Untitled"]')
    ).toBeFocused()
    await page.keyboard.type(name)
    await page.keyboard.press("Enter")
  }
  await addPart("Rumah", "Dapur")
  await addPart("Dapur", "Keran")
  await expect(rowNames(page)).toHaveText(["Rumah", "Dapur", "Keran", "Kantor"])
  const base = await indent(page, "Rumah")
  expect(await indent(page, "Dapur")).toBe(base + 20)
  expect(await indent(page, "Keran")).toBe(base + 40)

  const branch = page.getByRole("button", { name: "Sub-items of Rumah" })
  await branch.click()
  await expect(rowNames(page)).toHaveText(["Rumah", "Kantor"])
  // Bagian baru membuka induknya.
  await addPart("Rumah", "Kamar")
  await expect(rowNames(page)).toHaveText([
    "Rumah",
    "Dapur",
    "Keran",
    "Kamar",
    "Kantor",
  ])

  // Yang dicari tetap berada di bawah induknya, yang tampil redup.
  await page.getByRole("button", { name: "Search this table" }).click()
  await page.getByRole("textbox", { name: "Search this table" }).fill("Keran")
  await expect(rowNames(page)).toHaveText(["Rumah", "Dapur", "Keran"])
  await expect(page.locator("tr[data-context]")).toHaveCount(2)
  expect(await indent(page, "Keran")).toBe(base + 40)
  await page.getByRole("button", { name: "Clear search" }).click()

  // Dari menu baris: lipat dan buka semua, dan tambah sub-baris.
  const choose = async (name: string, item: string) => {
    await cell(page, "Name", name).click({ button: "right" })
    await page.getByRole("menuitem", { name: item }).click()
  }
  await choose("Rumah", "Collapse all sub-items")
  await expect(rowNames(page)).toHaveText(["Rumah", "Kantor"])
  await choose("Rumah", "Expand all sub-items")
  await expect(rowNames(page)).toHaveCount(5)
  await choose("Kantor", "Add sub-item")
  await expect(page.locator('input[aria-label="Name, Untitled"]')).toBeFocused()
  await page.keyboard.type("Meja")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Name", "Meja")).toBeVisible()
  expect(await indent(page, "Meja")).toBe(base + 20)
  await choose("Meja", "Move to Trash")
  await expect(rowNames(page)).toHaveCount(5)

  // Tombol yang menambah baris di tabel ini membuat sub-baris.
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("option", { name: "Button" }).click()
  const dialog = page.getByRole("dialog")
  await chooseAction(dialog.getByLabel("When pressed"), "Add a row to a table")
  await pickOption(dialog.getByLabel(/^Table/), "Proyek (this table)")
  await expect(dialog.getByLabel("Link the new row to this one")).toHaveText(
    "In “Sub-items”"
  )
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Discard" }).click()

  // Dijatuhkan di bawah induk lain, lalu dikeluarkan dengan papan ketik.
  const row = (name: string) =>
    page.locator("tr", { has: cell(page, "Name", name) })
  await cell(page, "Name", "Kantor").hover()
  await drag(
    page,
    page.getByRole("button", { name: "Move Kantor" }),
    row("Dapur"),
    0.1
  )
  await expect(rowNames(page)).toHaveText([
    "Rumah",
    "Kantor",
    "Dapur",
    "Keran",
    "Kamar",
  ])
  await expect.poll(() => indent(page, "Kantor")).toBe(base + 20)
  await page.getByRole("button", { name: "Move Kantor" }).focus()
  await page.keyboard.press("ArrowUp")
  await expect(rowNames(page).first()).toHaveText("Kantor")
  await expect.poll(() => indent(page, "Kantor")).toBe(base)
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText([
    "Kantor",
    "Rumah",
    "Dapur",
    "Keran",
    "Kamar",
  ])
})

test("kolom file: unggah, buka, hapus, dan ikut diduplikat", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Struk")
  await addColumn(page, "File", "Bukti")
  await addRow(page, "Beras")
  const proof = cell(page, "Bukti", "Beras")
  await proof.dblclick()
  const upload = page.locator('input[type="file"]')
  await upload.setInputFiles([
    { name: "foto.png", mimeType: "image/png", buffer: PNG },
    {
      name: "nota (1).txt",
      mimeType: "text/plain",
      buffer: Buffer.from("isi"),
    },
  ])
  const list = page.getByRole("list", { name: "Files" })
  await expect(list.getByRole("listitem")).toHaveCount(2)
  await expect(proof.locator("img")).toHaveCount(1)
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download nota (1).txt" }).click()
  expect((await download).suggestedFilename()).toBe("nota (1).txt")
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await page.reload()
  await expect(proof.locator("img")).toHaveCount(1)

  // Dijatuhkan langsung di selnya.
  await proof.evaluate((element) => {
    const data = new DataTransfer()
    data.items.add(new File(["x"], "lain.txt", { type: "text/plain" }))
    element.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: data,
        bubbles: true,
        cancelable: true,
      })
    )
  })
  await expect(proof).toHaveAccessibleName(
    "Bukti, Beras: foto.png, nota (1).txt, lain.txt"
  )

  await expectSaved(page)
})

test("tombol menambah, menduplikat, membuang baris, dan membuka tautan", async ({
  page,
  context,
}) => {
  await signIn(page)
  const home = await createPage(page, "Rumah")
  await insertTable(page, "Tugas")
  const tasks = page.url()
  await page.goto(home)
  await insertTable(page, "Proyek")
  await addColumn(page, "URL", "Situs")
  await addColumn(page, "File", "Bukti")
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("option", { name: "Relation" }).click()
  await pickOption(page.getByLabel("Relate to"), "Tugas")
  await page.getByRole("button", { name: "Create relation" }).click()
  await page.keyboard.press("Escape")
  await addRow(page, "Dapur")
  await fill(page, "Situs", "Dapur", "example.com/dapur")

  const addButton = async (name: string, setUp: () => Promise<void>) => {
    await page.getByRole("button", { name: "Add column" }).click()
    await page.getByRole("option", { name: "Button" }).click()
    await setUp()
    await page.getByRole("button", { name: "Save", exact: true }).click()
    await page.getByLabel("Column name").fill(name)
    await page.keyboard.press("Enter")
  }
  const action = page.getByLabel("When pressed")
  await addButton("Tambah", async () => {
    await chooseAction(action, "Add a row to a table")
    await pickOption(page.getByRole("dialog").getByLabel(/^Table/), "Tugas")
    await expect(
      page.getByLabel("Link the new row to this one")
    ).not.toHaveText("Don’t link")
    await page.getByRole("button", { name: "Fill a column" }).click()
  })
  await addButton("Salin", async () => {
    await chooseAction(action, "Duplicate rows")
  })
  await addButton("Buang", async () => {
    await chooseAction(action, "Move rows to Trash")
  })
  await addButton("Buka", async () => {
    await chooseAction(action, "Open a link")
    await pickOption(page.getByLabel(/^Link/), "From “Situs”")
  })

  // Langkah kedua gagal; isian langkah pertamanya masih bisa diurungkan.
  await addRow(page, "Kosong")
  await addButton("Tandai", async () => {
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("button", { name: "Fill a column" }).click()
    await pickOption(dialog.getByLabel("Column to fill"), "Status")
    await pickOption(dialog.getByLabel("Value", { exact: true }), "Done")
    await dialog.getByRole("button", { name: "Add another action" }).click()
    await chooseAction(dialog.getByLabel("Then"), "Open a link")
    await pickOption(dialog.getByLabel(/^Link/), "From “Situs”")
  })
  await cell(page, "Tandai", "Kosong").click()
  await expect(cell(page, "Status", "Kosong")).toHaveText("Done")
  await expect(page.getByText("There’s no link to open")).toBeVisible()
  await page
    .getByRole("listitem")
    .filter({ hasText: "“Kosong” updated." })
    .getByRole("button", { name: "Undo" })
    .click()
  await expect(cell(page, "Status", "Kosong")).not.toHaveText("Done")
  await cell(page, "Name", "Kosong").hover()
  await trashRow(page, "Kosong")
  await expect(rowNames(page)).toHaveText(["Dapur"])

  await cell(page, "Tambah", "Dapur").click()
  await expect(cell(page, "Tugas", "Dapur")).toHaveText("Untitled")
  await page
    .getByRole("listitem")
    .filter({ hasText: "Row added to “Tugas”." })
    .getByRole("button", { name: "Open" })
    .click()
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press("Escape")

  await context.route("**/example.com/**", (route) =>
    route.fulfill({ body: "ok" })
  )
  const popup = context.waitForEvent("page")
  await cell(page, "Buka", "Dapur").click()
  expect((await popup).url()).toBe("https://example.com/dapur")

  // Salinan barisnya punya filenya sendiri.
  await cell(page, "Bukti", "Dapur").dblclick()
  await page.locator('input[type="file"]').setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: PNG,
  })
  await expect(cell(page, "Bukti", "Dapur").locator("img")).toHaveCount(1)
  await page.keyboard.press("Escape")
  await cell(page, "Salin", "Dapur").click()
  await expect(rowNames(page)).toHaveText(["Dapur", "Dapur (copy)"])
  const source = (row: string) =>
    cell(page, "Bukti", row).locator("img").getAttribute("src")
  await expect(
    cell(page, "Bukti", "Dapur \\(copy\\)").locator("img")
  ).toHaveCount(1)
  expect(await source("Dapur \\(copy\\)")).not.toBe(await source("Dapur"))

  await cell(page, "Buang", "Dapur").click()
  await expect(rowNames(page)).toHaveText(["Dapur (copy)"])
  await page
    .getByRole("listitem")
    .filter({ hasText: "to Trash" })
    .getByRole("button", { name: "Undo" })
    // Yang terbaru paling depan.
    .first()
    .click()
  await expect(rowNames(page)).toHaveText(["Dapur", "Dapur (copy)"])

  // Di galeri, gambar di kolom filenya menjadi sampul kartu.
  await addView(page, "Gallery")
  await expect(page.locator("article li img")).toHaveCount(2)
  await expectSaved(page)
  await page.goto(tasks)
  await expect(rowNames(page)).toHaveCount(1)
  await expect(cell(page, "Status", "Untitled")).toHaveText("Done")
})
