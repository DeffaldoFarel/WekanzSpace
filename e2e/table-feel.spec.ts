import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  enlargeRow,
  expectSaved,
  fill,
  nameTable,
  panel,
  sidebar,
  titleBox,
  signIn,
  test,
  openOption,
  trashRow,
  columnMenuItem,
  openColumnMenu,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")
const headers = (page: Page) =>
  page.locator(
    "thead button[aria-label$=' column']:not([aria-label='Add column'])"
  )
const columnMenu = async (page: Page, column: string, item: string) => {
  // Menu sebelumnya masih ada sebentar selama menutup.
  await expect(page.getByLabel("Column name")).toHaveCount(0)
  await page
    .getByRole("button", { name: `${column} column` })
    .click({ button: "right" })
  await page.getByRole("button", { name: item, exact: true }).click()
}

test("tabel langsung jadi di halaman, dan namanya diketik di judulnya", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Rumah")
  await titleBox(page).press("Enter")
  await page.keyboard.type("/table")
  await expect(page.getByRole("option").first()).toContainText("Table view")
  await page.keyboard.press("Enter")
  await nameTable(page, "Belanja")
  const block = page.getByRole("region", { name: "Table Belanja" })
  // Tabelnya dibuka dari halamannya, bukan dari sidebar.
  await expect(sidebar(page).getByRole("link")).toHaveText(["Rumah"])

  // Satu tampilan: tanpa tab, dan toolbarnya baru terlihat saat disorot.
  await expect(block.getByRole("group", { name: "Display" })).toHaveCount(0)
  await addRow(page, "Beras")
  await expect(rowNames(page)).toHaveText(["Beras"])
  const options = block.getByRole("button", { name: "Options" })
  const opacity = () =>
    options.evaluate((el) => getComputedStyle(el.parentElement!).opacity)
  await titleBox(page).click()
  await titleBox(page).hover()
  await expect.poll(opacity).toBe("0")
  await cell(page, "Name", "Beras").hover()
  await expect.poll(opacity).toBe("1")

  await block.getByLabel("Table name").fill("Belanja bulanan")
  await expect(sidebar(page).getByRole("link")).toHaveText(["Rumah"])
  await block.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "Board" }).click()
  await expect(block.getByRole("group", { name: "Views" })).toBeVisible()
  await expectSaved(page)
  await page.reload()
  await expect(block.getByLabel("Table name")).toHaveValue("Belanja bulanan")
  await expect(block.getByRole("button", { name: "Board" })).toBeVisible()
})

test("baris dibuka di panel samping, lalu diperbesar", async ({ page }) => {
  await signIn(page)
  const table = await createTable(page, "Buku")
  await addRow(page, "Satu")
  await addRow(page, "Dua")
  // Panelnya melayang: tabel di bawahnya tidak menyempit.
  const wide = () => titleBox(page).first().boundingBox()
  const before = await wide()
  await cell(page, "Name", "Satu").hover()
  await page.getByRole("link", { name: "Open Satu" }).click()
  await expect(titleBox(panel(page))).toHaveValue("Satu")
  expect(await wide()).toEqual(before)
  const side = (await panel(page).boundingBox())!
  expect(before!.x + before!.width).toBeGreaterThan(side.x)
  await expect(rowNames(page)).toHaveText(["Satu", "Dua"])

  // Isi panel dan tabelnya selalu sama.
  await titleBox(panel(page)).fill("Satu lagi")
  await expect(rowNames(page)).toHaveText(["Satu lagi", "Dua"])
  await cell(panel(page), "Status", "Satu lagi").click()
  await page.getByRole("option", { name: "Done" }).click()
  await expect(
    page.getByRole("table").getByLabel("Status, Satu lagi: Done")
  ).toBeVisible()
  await fill(page, "Name", "Satu lagi", "Kesatu")
  await expect(titleBox(panel(page))).toHaveValue("Kesatu")

  // Menulis di dalamnya; Escape di menu "/" tidak menutup panelnya.
  await editor(panel(page)).click()
  await page.waitForTimeout(150)
  await page.keyboard.type("Isi buku /")
  await expect(page.getByRole("option").first()).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press("Backspace")

  // Baris lain menggantikannya, dan muat ulang mempertahankannya.
  await page.getByRole("link", { name: "Open Dua" }).click()
  await expect(titleBox(panel(page))).toHaveValue("Dua")
  await page.reload()
  await expect(titleBox(panel(page))).toHaveValue("Dua")
  await cell(page, "Name", "Dua").focus()
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)
  await expect(page).toHaveURL(table)

  await page.getByRole("link", { name: "Open Kesatu" }).click()
  await enlargeRow(page)
  await expect(titleBox(page)).toHaveValue("Kesatu")
  await expect(editor(page)).toContainText("Isi buku")
})

test("di layar sempit baris dibuka sebagai halaman", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Buku")
  await addRow(page, "Satu")
  await page.getByRole("button", { name: "Collapse sidebar" }).click()
  await page.setViewportSize({ width: 390, height: 800 })
  await page.getByRole("link", { name: "Open Satu" }).click()
  await expect(titleBox(page)).toHaveValue("Satu")
  await expect(panel(page)).toHaveCount(0)
})

test("papan ketik: panah berpindah sel, Enter membukanya", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  await addColumn(page, "Checkbox", "Lunas")
  await addRow(page, "Beras")
  await addRow(page, "Gula")

  // Setelah mengetik, selnya tetap terpilih.
  await expect(cell(page, "Name", "Gula")).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(cell(page, "Name", "Beras")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(cell(page, "Status", "Beras")).toBeFocused()
  await page.keyboard.press("Enter")
  // Panah di dalam menunya memilih pilihan, bukan berpindah sel.
  await expect(
    page.getByPlaceholder("Search or create an option…")
  ).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Status", "Beras")).toHaveText("In progress")
  await expect(cell(page, "Status", "Beras")).toBeFocused()

  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await page.keyboard.type("15000")
  await page.keyboard.press("Tab")
  await expect(cell(page, "Harga", "Beras")).toHaveText("15,000")
  await expect(cell(page, "Lunas", "Beras")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(cell(page, "Lunas", "Beras")).toBeChecked()
  await page.keyboard.press("End")
  await expect(cell(page, "Lunas", "Beras")).toBeFocused()

  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  await expect(page.getByRole("button", { name: "New row" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page.locator('input[aria-label="Name, Untitled"]')).toBeFocused()
  await page.keyboard.type("Teh")
  await page.keyboard.press("Enter")
  await expect(rowNames(page)).toHaveText(["Beras", "Gula", "Teh"])
})

test("banyak baris: ubah dan hapus sekaligus, lalu urungkan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Tugas")
  await addColumn(page, "Multi-select", "Label")
  for (const name of ["Satu", "Dua", "Tiga"]) await addRow(page, name)
  await cell(page, "Label", "Satu").dblclick()
  await page.getByPlaceholder("Search or create an option…").fill("penting")
  await page.getByRole("option", { name: "Create “penting”" }).click()
  await page.keyboard.press("Escape")

  const bar = page.getByRole("toolbar", { name: "Selected rows" })
  await page.getByRole("checkbox", { name: "Select Satu" }).click()
  await page.getByRole("checkbox", { name: "Select Dua" }).click()
  await expect(bar).toContainText("2 selected")
  await bar.getByRole("button", { name: "Edit" }).click()
  await cell(page, "Status", "2 rows").click()
  await page.getByRole("option", { name: "Done" }).click()
  await expect(cell(page, "Status", "Satu")).toHaveText("Done")
  await expect(cell(page, "Status", "Dua")).toHaveText("Done")
  await expect(cell(page, "Status", "Tiga")).toHaveText("")

  // Pilihan ganda ditambahkan; yang sudah ada di tiap baris tidak hilang.
  // Kotak pencarian sebelumnya masih ada sebentar selama menutup.
  await expect(page.getByRole("option")).toHaveCount(0)
  await cell(page, "Label", "2 rows").click()
  await page.getByPlaceholder("Search or create an option…").fill("rumah")
  await page.getByRole("option", { name: "Create “rumah”" }).click()
  await expect(cell(page, "Label", "Satu")).toHaveText("pentingrumah")
  await expect(cell(page, "Label", "Dua")).toHaveText("rumah")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(cell(page, "Label", "Satu")).toHaveText("penting")
  await expect(cell(page, "Label", "Dua")).toHaveText("")

  await bar.getByRole("button", { name: "Delete" }).click()
  await expect(rowNames(page)).toHaveText(["Tiga"])
  await expect(bar).toHaveCount(0)
  await expect(page.getByText("2 rows moved to Trash.")).toBeVisible()
  await page
    .getByRole("listitem")
    .filter({ hasText: "to Trash" })
    .getByRole("button", { name: "Undo" })
    .click()
  await expect(rowNames(page)).toHaveText(["Satu", "Dua", "Tiga"])

  await page.getByRole("checkbox", { name: "Select all rows" }).click()
  await expect(bar).toContainText("3 selected")
  await page.keyboard.press("Escape")
  await expect(bar).toHaveCount(0)
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Status", "Dua")).toHaveText("Done")
})

test("menu kolom: sisipkan, duplikat, sembunyikan, dan bekukan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  await cell(page, "Status", "Beras").dblclick()
  await page.getByRole("option", { name: "Done" }).click()

  // Kolom baru langsung menunggu namanya.
  const insert = async (item: string, name: string) => {
    await columnMenu(page, "Status", item)
    await expect(page.getByLabel("Column name")).toHaveCount(1)
    await expect(page.getByLabel("Column name")).toHaveValue("Text")
    await expect(page.getByLabel("Column name")).toBeFocused()
    await page.keyboard.type(name)
    await page.keyboard.press("Enter")
  }
  await insert("Insert left", "Toko")
  await insert("Insert right", "Notes")
  await expect(headers(page)).toHaveText([
    "Name",
    "Toko",
    "Status",
    "Notes",
    "Date",
  ])

  await columnMenu(page, "Status", "Duplicate")
  await expect(cell(page, "Status \\(copy\\)", "Beras")).toHaveText("Done")
  await cell(page, "Status", "Beras").dblclick()
  await page.getByRole("option", { name: "Not started" }).click()
  await expect(cell(page, "Status \\(copy\\)", "Beras")).toHaveText("Done")

  await columnMenu(page, "Notes", "Hide")
  await columnMenu(page, "Date", "Hide")
  const shown = ["Name", "Toko", "Status", "Status (copy)"]
  await expect(headers(page)).toHaveText(shown)
  await expectSaved(page)
  await page.reload()
  await expect(headers(page)).toHaveText(shown)
  // Halaman barisnya melipat kolom yang sama.
  await page.getByRole("link", { name: "Open Beras" }).click()
  const details = panel(page).getByRole("group", { name: "Columns" })
  await expect(details.getByText("Toko")).toBeVisible()
  await expect(details.getByText("Date")).toHaveCount(0)
  await details.getByRole("button", { name: "Show 2 hidden columns" }).click()
  await expect(details.getByText("Date")).toBeVisible()
  await page.keyboard.press("Escape")
  await page.reload()
  await openOption(page, "Columns 2 hidden")
  await page.getByRole("checkbox", { name: "Date" }).click()
  await page.keyboard.press("Escape")
  await expect(headers(page)).toHaveText([...shown, "Date"])

  // Kolom beku diam saat tabelnya digulir ke samping.
  await page.setViewportSize({ width: 800, height: 700 })
  await page.getByRole("button", { name: "Collapse sidebar" }).click()
  // Ukur sesudah animasi tutupnya selesai.
  await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0)
  await columnMenu(page, "Name", "Freeze up to here")
  const left = async (column: string) =>
    (await cell(page, column, "Beras").boundingBox())!.x
  const before = { name: await left("Name"), shop: await left("Toko") }
  const scroll = () =>
    page
      .getByRole("table")
      .evaluate((table) => table.parentElement!.scrollTo(150, 0))
  await scroll()
  await expect.poll(() => left("Toko")).toBe(before.shop - 150)
  expect(await left("Name")).toBe(before.name)
  await columnMenu(page, "Name", "Unfreeze")
  await scroll()
  await expect.poll(() => left("Name")).toBeLessThan(before.name)
})

test("baris baru langsung bisa diketik walau servernya lambat", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Lambat")
  await page.route("**/collections/pages/records*", async (route) => {
    if (route.request().method() === "POST") await page.waitForTimeout(1500)
    await route.fallback()
  })
  const add = (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  for (const name of ["New row", "New"]) {
    await add(name)
    await page.keyboard.type(`Lewat ${name}`)
    await page.keyboard.press("Enter")
  }
  await expect(rowNames(page)).toHaveText(["Lewat New row", "Lewat New"])

  // Menu sel yang sedang menutup tidak merebut fokusnya.
  await cell(page, "Status", "Lewat New").dblclick()
  await expect(page.getByRole("combobox")).toBeFocused()
  await add("New row")
  await page.waitForTimeout(300)
  await page.keyboard.type("Setelah menu")
  await page.keyboard.press("Enter")

  // Yang belum sampai ke server pun bisa dibuka dan dihapus.
  await add("New row")
  await page.keyboard.type("Salah")
  await page.keyboard.press("Enter")
  await cell(page, "Name", "Salah").hover()
  await trashRow(page, "Salah")
  await add("New row")
  await page.keyboard.type("Dibuka")
  await page.keyboard.press("Enter")
  await cell(page, "Name", "Dibuka").hover()
  await page.getByRole("link", { name: "Open Dibuka" }).click()
  await editor(panel(page)).click()
  await page.keyboard.type("Isi barisnya")
  await expectSaved(page)

  await page.reload()
  await expect(rowNames(page)).toHaveText([
    "Lewat New row",
    "Lewat New",
    "Setelah menu",
    "Dibuka",
  ])
  await expect(panel(page)).toContainText("Isi barisnya")
})

test("baris baru saat koneksi terputus tersimpan setelah tersambung lagi", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Luring")
  await expectSaved(page)
  let online = false
  await page.route("**/collections/**", (route) =>
    online || route.request().method() === "GET"
      ? route.fallback()
      : route.abort()
  )
  await page.getByRole("button", { name: "New row" }).click()
  await page.keyboard.type("Ditulis luring")
  await page.keyboard.press("Enter")
  await expect(rowNames(page)).toHaveText(["Ditulis luring"])
  await page.waitForTimeout(1000)
  online = true
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Ditulis luring"])
})

test("menu kolom: menyaring, mengurutkan, mengelompokkan, dan menghitung", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  await addRow(page, "Beras")
  await addRow(page, "Gula")
  await fill(page, "Harga", "Beras", "20")
  await fill(page, "Harga", "Gula", "5")

  // Klik kanan membuka menu yang sama.
  await page
    .getByRole("button", { name: "Harga column" })
    .click({ button: "right" })
  await columnMenuItem(page, "Sort ascending").click()
  await expect(rowNames(page)).toHaveText(["Gula", "Beras"])
  // Yang sedang berlaku bercentang, dan memilihnya lagi melepasnya.
  await page
    .getByRole("button", { name: "Harga column" })
    .click({ button: "right" })
  await expect(columnMenuItem(page, "Sort ascending")).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await columnMenuItem(page, "Sort ascending").click()
  await expect(rowNames(page)).toHaveText(["Beras", "Gula"])

  await openColumnMenu(page, "Harga", "Calculate")
  await page.getByRole("button", { name: "Sum", exact: true }).click()
  await expect(
    page.getByRole("button", { name: "Harga calculation" })
  ).toHaveText("Sum25")

  // Syarat untuk kolomnya langsung tersedia, dan menunya bisa dikembalikan.
  await openColumnMenu(page, "Harga", "Filter")
  const filter = page.getByRole("group", { name: "Harga filter" })
  await filter.getByLabel("Value", { exact: true }).fill("5")
  await expect(rowNames(page)).toHaveText(["Gula"])
  await page.getByRole("button", { name: "Back to column menu" }).click()
  await expect(columnMenuItem(page, "Filter")).toHaveText("Filter1")
  await columnMenuItem(page, "Filter").click()
  await expect(filter).toHaveCount(1)
  await page.getByRole("button", { name: "Remove Harga filter" }).click()
  await page.keyboard.press("Escape")

  await openColumnMenu(page, "Status", "Group by this column")
  await expect(page.getByRole("button", { name: /^No Status/ })).toBeVisible()
  await expectSaved(page)
})

test("klik judul memilih kolomnya, klik kanan membuka menunya", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Belanja")
  const head = (name: string) =>
    page.getByRole("button", { name: `${name} column` })
  const menu = page.getByLabel("Column name")
  const picked = page.locator("td[data-picked]")

  // Belum ada yang bisa dipilih, jadi menunya langsung terbuka.
  await head("Status").click()
  await expect(menu).toBeVisible()
  await page.keyboard.press("Escape")

  await addColumn(page, "Text", "Toko")
  for (const name of ["Beras", "Gula", "Teh"]) await addRow(page, name)
  await fill(page, "Toko", "Beras", "Pasar")
  await fill(page, "Toko", "Teh", "Warung")

  await head("Toko").click()
  await expect(picked).toHaveCount(3)
  await expect(menu).toHaveCount(0)
  await page.keyboard.press("Delete")
  await expect(cell(page, "Toko", "Beras")).toHaveText("")
  await expect(cell(page, "Toko", "Teh")).toHaveText("")
  await page.keyboard.press("Control+z")
  await expect(cell(page, "Toko", "Teh")).toHaveText("Warung")

  // Shift+klik memperluasnya, dan klik biasa mulai dari awal.
  await head("Name").click()
  await head("Status").click({ modifiers: ["Shift"] })
  await expect(picked).toHaveCount(6)
  await head("Toko").click()
  await expect(picked).toHaveCount(3)

  await head("Toko").click({ button: "right" })
  await expect(menu).toHaveValue("Toko")
  await page.keyboard.press("Escape")
  await expect(menu).toHaveCount(0)
  await head("Toko").hover()
  await page.getByRole("button", { name: "Open menu of Toko" }).click()
  await expect(menu).toHaveValue("Toko")
  await page.keyboard.press("Escape")
  await expect(menu).toHaveCount(0)
  await head("Toko").focus()
  await page.keyboard.press("Enter")
  await expect(menu).toHaveValue("Toko")
  await page.keyboard.press("Escape")

  await titleBox(page).click()
  await expect(picked).toHaveCount(0)
})
