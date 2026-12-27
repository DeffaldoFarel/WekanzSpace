import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createTable,
  editor,
  expectSaved,
  fill,
  openRow,
  register,
  saveStatus,
  sidebar,
  titleBox,
  signIn,
  test,
  openOption,
  withoutLive,
  trashRow,
  pickOption,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")

test("mengisi semua jenis kolom dan bertahan setelah dimuat ulang", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  await addColumn(page, "Checkbox", "Lunas")
  await addColumn(page, "Text", "Notes")
  await addRow(page, "Kopi")

  await fill(page, "Harga", "Kopi", "1,234,500.5")
  await fill(page, "Date", "Kopi", "2026-12-24")
  await fill(page, "Notes", "Kopi", "arabika")
  await cell(page, "Lunas", "Kopi").click()
  await cell(page, "Status", "Kopi").dblclick()
  await page.getByPlaceholder("Search or create an option…").fill("Ditunda")
  await page.getByRole("option", { name: "Create “Ditunda”" }).click()

  await fill(page, "Harga", "Kopi", "bukan angka")
  await expect(page.getByText("“bukan angka” isn’t a number")).toBeVisible()

  const check = async () => {
    await expect(cell(page, "Harga", "Kopi")).toHaveText("1,234,500.5")
    await expect(cell(page, "Date", "Kopi")).toHaveText("Dec 24, 2026")
    await expect(cell(page, "Notes", "Kopi")).toHaveText("arabika")
    await expect(cell(page, "Status", "Kopi")).toHaveText("Ditunda")
    await expect(cell(page, "Lunas", "Kopi")).toBeChecked()
  }
  await check()
  await expectSaved(page)
  await page.reload()
  await check()
})

test("filter, urutan, dan baris baru yang mengikuti filter", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Tugas")
  await addColumn(page, "Number", "Bobot")
  for (const [name, weight] of [
    ["Satu", "10"],
    ["Dua", "9"],
    ["Tiga", ""],
  ]) {
    await addRow(page, name)
    if (weight) await fill(page, "Bobot", name, weight)
  }
  await cell(page, "Status", "Dua").dblclick()
  await page.getByRole("option", { name: "Done" }).click()

  await page
    .getByRole("button", { name: "Bobot column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Sort ascending" }).click()
  await expect(rowNames(page)).toHaveText(["Dua", "Satu", "Tiga"])

  await openOption(page, "Filter")
  await page.getByRole("button", { name: "Add filter" }).click()
  await pickOption(page.getByLabel("Columns", { exact: true }), "Status")
  await pickOption(page.getByLabel("Value"), "Done")
  await page.keyboard.press("Escape")
  await expect(rowNames(page)).toHaveText(["Dua"])
  await expect(page.getByText("1 of 3 rows")).toBeVisible()

  await addRow(page, "Empat")
  await expect(cell(page, "Status", "Empat")).toHaveText("Done")
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Dua", "Empat"])
})

test("baris dibuka sebagai halaman lengkap dan tidak memenuhi sidebar", async ({
  page,
}) => {
  await signIn(page)
  const table = await createTable(page, "Buku")
  await addRow(page, "Laskar Pelangi")
  await expect(sidebar(page).getByRole("link")).toHaveText(["Rumah"])

  await cell(page, "Name", "Laskar Pelangi").hover()
  await openRow(page, "Laskar Pelangi")
  await expect(titleBox(page)).toHaveValue("Laskar Pelangi")
  await cell(page, "Status", "Laskar Pelangi").dblclick()
  await page.getByRole("option", { name: "In progress" }).click()
  await editor(page).click()
  await page.keyboard.type("Ulasan tentang Belitung")
  await expect(saveStatus(page)).not.toHaveText("Saved")
  await expectSaved(page)

  await page.goto(table)
  await expect(cell(page, "Status", "Laskar Pelangi")).toHaveText("In progress")
  await page.keyboard.press("Control+k")
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("combobox").fill("belitung")
  await expect(dialog.getByRole("option")).toContainText("Laskar Pelangi")
})

test("dua tab mengubah sel berbeda di baris yang sama", async ({
  page,
  context,
}) => {
  await withoutLive(context)
  await signIn(page)
  const url = await createTable(page, "Bersama")
  await addColumn(page, "Text", "Satu")
  await addColumn(page, "Text", "Dua")
  await addRow(page, "Row")
  await fill(page, "Satu", "Row", "awal")
  await expectSaved(page)
  const other = await context.newPage()
  await other.goto(url)
  await expect(cell(other, "Satu", "Row")).toHaveText("awal")

  await fill(page, "Satu", "Row", "dari tab satu")
  await expectSaved(page)
  await fill(other, "Dua", "Row", "dari tab dua")
  await expectSaved(other)
  for (const tab of [page, other]) {
    await tab.reload()
    await expect(cell(tab, "Satu", "Row")).toHaveText("dari tab satu")
    await expect(cell(tab, "Dua", "Row")).toHaveText("dari tab dua")
  }
})

test("sel tersimpan setelah server kembali terhubung", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Putus")
  await addColumn(page, "Text", "Isi")
  await addRow(page, "Row")
  await expectSaved(page)
  await page.route("**/api/p/**", (route) => route.abort())
  await fill(page, "Isi", "Row", "di kereta")
  await expect(saveStatus(page)).toContainText("Not saved")
  await expect(cell(page, "Isi", "Row")).toHaveText("di kereta")
  await page.unroute("**/api/p/**")
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Isi", "Row")).toHaveText("di kereta")
})

test("mengatur kolom, membuang baris, dan menghapus tabel", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Atur")
  await addRow(page, "Pertama")
  const headers = page.locator(
    "thead button[aria-label$=' column']:not([aria-label='Add column'])"
  )
  await page
    .getByRole("button", { name: "Date column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Move left" }).click()
  await expect(headers).toHaveText(["Name", "Date", "Status"])

  // Judul kolom juga bisa ditarik, termasuk nama barisnya.
  const drag = async (column: string, to: string, part: number) => {
    const middle = async (name: string) =>
      (await page
        .getByRole("button", { name: `${name} column` })
        .boundingBox())!
    const from = await middle(column)
    const target = await middle(to)
    await page.mouse.move(from.x + from.width / 2, from.y + 10)
    await page.mouse.down()
    await page.mouse.move(target.x + target.width * part, target.y + 10, {
      steps: 8,
    })
  }
  await drag("Status", "Date", 0.2)
  await expect(page.locator("[data-drop-line]")).toBeVisible()
  await page.mouse.up()
  await expect(headers).toHaveText(["Name", "Status", "Date"])
  // Menarik tidak membuka menunya, dan Escape membatalkannya.
  await expect(page.getByLabel("Column name")).toHaveCount(0)
  await drag("Status", "Date", 0.8)
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await expect(headers).toHaveText(["Name", "Status", "Date"])
  await drag("Name", "Date", 0.8)
  await page.mouse.up()
  await expect(headers).toHaveText(["Status", "Date", "Name"])
  await drag("Name", "Status", 0.2)
  await page.mouse.up()
  await expect(headers).toHaveText(["Name", "Status", "Date"])
  await drag("Status", "Date", 0.8)
  await page.mouse.up()
  await expect(headers).toHaveText(["Name", "Date", "Status"])

  // Tiap tampilan punya urutannya sendiri; yang baru mulai dari yang pertama.
  await page.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "Table", exact: true }).click()
  await expect(headers).toHaveText(["Name", "Date", "Status"])
  await drag("Status", "Name", 0.8)
  await page.mouse.up()
  await expect(headers).toHaveText(["Name", "Status", "Date"])
  await expectSaved(page)
  await page.reload()
  await expect(headers).toHaveText(["Name", "Status", "Date"])
  await page.getByRole("button", { name: "Table", exact: true }).click()
  await expect(headers).toHaveText(["Name", "Date", "Status"])

  const handle = page.locator("th").nth(1).locator("div[aria-hidden]")
  const box = (await handle.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + 104, box.y + 10, { steps: 4 })
  await page.mouse.up()
  const width = () =>
    page
      .locator("th")
      .nth(1)
      .evaluate((el) => (el as HTMLElement).offsetWidth)
  await expect.poll(width).toBe(380)

  await page
    .getByRole("button", { name: "Status column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Delete column" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete column" })
    .click()
  await expect(headers).toHaveText(["Name", "Date"])

  await cell(page, "Name", "Pertama").hover()
  await trashRow(page, "Pertama")
  await expect(page.getByText("0 rows")).toBeVisible()
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: "Row moved to Trash" })
    .getByRole("button", { name: "Undo" })
    .click()
  await expect(rowNames(page)).toHaveText(["Pertama"])
  await expectSaved(page)
  await page.reload()
  await expect(headers).toHaveText(["Name", "Date"])
  await expect.poll(width).toBe(380)

  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await page.getByRole("link", { name: "Trash" }).click()
  await page.getByRole("button", { name: "Delete permanently" }).click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("1 sub-page")
  await dialog.getByRole("button", { name: "Delete permanently" }).click()
  await expect(page.getByText("Trash is empty.")).toBeVisible()
})

test("tabel tidak bisa dibaca atau diubah pengguna lain", async ({
  page,
  browser,
  request,
}) => {
  // Alamat dan token diambil dari permintaan yang memang dikirim aplikasi.
  const track = (target: Page) => {
    const seen = { api: "", headers: { Authorization: "" } }
    target.on("request", (sent) => {
      const match = sent.url().match(/^(.*\/)databases(\/|\?|$)/)
      const token = sent.headers().authorization
      if (match && token) {
        seen.api = match[1]
        seen.headers.Authorization = token
      }
    })
    return seen
  }
  const owner = track(page)
  await signIn(page)
  const id = (await createTable(page, "Rahasia")).split("/").pop()!
  await addColumn(page, "Text", "Isi")
  await addRow(page, "Row")
  const saved = page.waitForResponse(
    (r) => r.url().includes("page_properties") && r.request().method() !== "GET"
  )
  await fill(page, "Isi", "Row", "privat")
  const row = (await (await saved).json()).record.id as string
  await expectSaved(page)
  await page.getByRole("button", { name: "Page menu" }).click()
  const starred = page.waitForResponse(
    (r) => r.url().includes("/favorites/") && r.request().method() === "POST"
  )
  await page.getByRole("menuitem", { name: "Add to Favorites" }).click()
  expect((await starred).ok()).toBe(true)

  const guest = await (await browser.newContext()).newPage()
  const stranger = track(guest)
  await register(guest)
  await expect.poll(() => stranger.headers.Authorization).not.toBe("")
  const { api } = owner

  for (const [collection, record] of [
    ["databases", id],
    ["page_properties", row],
    ["favorites", id],
  ]) {
    const url = `${api}${collection}/records`
    // Pembanding: alamat yang sama memang berfungsi untuk pemiliknya.
    const own = await request.get(`${url}/${record}`, owner)
    expect(own.status()).toBe(200)
    for (const headers of [stranger.headers, {}]) {
      const read = await request.get(`${url}/${record}`, { headers })
      expect([401, 403, 404]).toContain(read.status())
      const list = await request.get(url, { headers })
      expect(await list.text()).not.toContain(record)
      const edit = await request.patch(`${url}/${record}`, {
        headers,
        data: { columns: [], properties: {} },
      })
      expect([401, 403, 404]).toContain(edit.status())
      const remove = await request.delete(`${url}/${record}`, { headers })
      expect([401, 403, 404]).toContain(remove.status())
    }
  }
  await page.reload()
  await expect(cell(page, "Isi", "Row")).toHaveText("privat")
})
