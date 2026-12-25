import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createTable,
  expectSaved,
  fill,
  insertTable,
  createPage,
  signIn,
  test,
} from "./helpers"

const rowNames = (page: Page) =>
  page.locator("tbody td[data-name] button[aria-label^='Name,']")
const picked = (page: Page) => page.locator("td[data-picked]")

/** Tempel seperti salinan dari Excel. */
const paste = (page: Page, text: string) =>
  page.evaluate((text) => {
    const data = new DataTransfer()
    data.setData("text/plain", text)
    data.setData("text/html", "<table></table>")
    document.body.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      })
    )
  }, text)

async function dragOver(
  page: Page,
  from: ReturnType<typeof cell>,
  to: ReturnType<typeof cell>
) {
  const start = (await from.boundingBox())!
  const end = (await to.boundingBox())!
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, {
    steps: 6,
  })
  await page.mouse.up()
}

async function shop(page: Page) {
  await signIn(page)
  await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
}

test("tempelan dari Excel mengisi sel, membuat baris dan pilihan", async ({
  page,
}) => {
  await shop(page)
  await addRow(page, "Beras")
  await cell(page, "Name", "Beras").focus()
  await paste(
    page,
    "Beras\tDone\t2026-12-24\t15,000\r\nGula\tLater\t12/25/2026\tmahal\r\nTeh\t\t\t7\r\n"
  )
  await expect(rowNames(page)).toHaveText(["Beras", "Gula", "Teh"])
  await expect(cell(page, "Status", "Beras")).toHaveText("Done")
  await expect(cell(page, "Status", "Gula")).toHaveText("Later")
  await expect(cell(page, "Date", "Gula")).toHaveText("Dec 25, 2026")
  await expect(cell(page, "Harga", "Beras")).toHaveText("15,000")
  await expect(cell(page, "Harga", "Gula")).toHaveText("")
  await expect(
    page.getByText("1 cell didn’t fit the column type.")
  ).toBeVisible()

  await page.getByRole("button", { name: "Undo" }).click()
  await expect(rowNames(page)).toHaveText(["Beras"])
  await expect(cell(page, "Status", "Beras")).toHaveText("")
  await expect(cell(page, "Harga", "Beras")).toHaveText("")

  // Sel yang sedang diketik juga menerima tempelan tabel.
  await cell(page, "Harga", "Beras").dblclick()
  await paste(page, "1\n2")
  await expect(cell(page, "Harga", "Beras")).toHaveText("1")
  await expect(cell(page, "Harga", "Untitled")).toHaveText("2")

  // Dari tombol "New row", semuanya menjadi baris baru.
  await page.getByRole("button", { name: "New row" }).focus()
  await paste(page, "Kopi\nSusu")
  await expect(rowNames(page)).toHaveText(["Beras", "", "Kopi", "Susu"])
  await expectSaved(page)
  await page.reload()
  await expect(rowNames(page)).toHaveText(["Beras", "", "Kopi", "Susu"])
})

test("blok sel dipilih, disalin, dikosongkan, dan diurungkan", async ({
  page,
}) => {
  await shop(page)
  for (const [name, price] of [
    ["Beras", "10"],
    ["Gula", "20"],
    ["Teh", "30"],
  ]) {
    await addRow(page, name)
    await fill(page, "Harga", name, price)
  }
  await dragOver(page, cell(page, "Name", "Beras"), cell(page, "Date", "Gula"))
  await expect(picked(page)).toHaveCount(6)
  // Melepas mouse tidak membuka selnya.
  await expect(cell(page, "Name", "Beras")).toBeFocused()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(picked(page)).toHaveCount(0)

  // Shift+panah, lalu salin dan tempel dengan papan ketik.
  await cell(page, "Harga", "Beras").focus()
  await page.keyboard.press("Shift+ArrowDown")
  await expect(picked(page)).toHaveCount(2)
  await page.keyboard.press("Control+c")
  await page.keyboard.press("ArrowDown")
  await expect(cell(page, "Harga", "Gula")).toBeFocused()
  await expect(picked(page)).toHaveCount(0)
  await page.keyboard.press("Control+v")
  await expect(cell(page, "Harga", "Gula")).toHaveText("10")
  await expect(cell(page, "Harga", "Teh")).toHaveText("20")

  await page.keyboard.press("Control+z")
  await expect(cell(page, "Harga", "Gula")).toHaveText("20")
  await expect(cell(page, "Harga", "Teh")).toHaveText("30")

  // Shift+klik memperluas blok, Delete mengosongkannya.
  await cell(page, "Harga", "Beras").focus()
  await cell(page, "Harga", "Teh").click({ modifiers: ["Shift"] })
  await expect(picked(page)).toHaveCount(3)
  await page.keyboard.press("Delete")
  await expect(page.getByText("Cleared 3 cells.")).toBeVisible()
  await expect(cell(page, "Harga", "Gula")).toHaveText("")
  // Notifikasi sebelumnya bisa masih terlihat.
  await page
    .getByRole("listitem")
    .filter({ hasText: "Cleared 3 cells." })
    .getByRole("button", { name: "Undo" })
    .click()
  await expect(cell(page, "Harga", "Gula")).toHaveText("20")

  // Mengetik langsung mengganti isinya.
  await cell(page, "Harga", "Gula").focus()
  await page.keyboard.type("75")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Harga", "Gula")).toHaveText("75")
  await expectSaved(page)
})

test("pegangan sel melanjutkan deret dan mengulang isi", async ({ page }) => {
  await shop(page)
  for (const name of ["A", "B", "C", "D"]) await addRow(page, name)
  await fill(page, "Harga", "A", "5")
  await fill(page, "Harga", "B", "10")
  await dragOver(page, cell(page, "Harga", "A"), cell(page, "Harga", "B"))
  const handle = page.locator("[data-fill]")
  await dragOver(page, handle, cell(page, "Harga", "D"))
  await expect(cell(page, "Harga", "C")).toHaveText("15")
  await expect(cell(page, "Harga", "D")).toHaveText("20")
  await expect(picked(page)).toHaveCount(4)

  await cell(page, "Status", "A").dblclick()
  await page.getByRole("option", { name: "Done" }).click()
  await expect(cell(page, "Status", "A")).toBeFocused()
  await page.keyboard.press("Shift+ArrowDown")
  await page.keyboard.press("Shift+ArrowDown")
  await page.keyboard.press("Control+d")
  await expect(cell(page, "Status", "C")).toHaveText("Done")
  await expect(cell(page, "Status", "D")).toHaveText("")
  await expectSaved(page)
})

test("salin dan kosongkan di tabel dalam tulisan tidak mengubah halamannya", async ({
  page,
}) => {
  await signIn(page)
  const url = await createPage(page, "Catatan", "Kalimat pertama")
  await insertTable(page, "Stok")
  await addRow(page, "Beras")
  await page.goto(url)
  const block = page.getByRole("region", { name: "Table Stok" })
  await cell(block, "Name", "Beras").focus()
  await page.keyboard.press("Shift+ArrowRight")
  await page.keyboard.press("Control+c")
  await page.keyboard.press("Control+x")
  await expect(cell(block, "Name", "Untitled")).toBeVisible()
  await cell(block, "Name", "Untitled").focus()
  await page.keyboard.press("Control+v")
  await expect(cell(block, "Name", "Beras")).toBeVisible()
  await expect(block).toHaveCount(1)
  await expect(page.getByText("Kalimat pertama")).toHaveCount(1)
  await expectSaved(page)
})

test("klik memilih sel, klik dua kali baru mengubahnya", async ({ page }) => {
  await shop(page)
  await addRow(page, "Beras")
  const typing = page.locator("tbody input[type=text]")
  const name = cell(page, "Name", "Beras")
  const price = cell(page, "Harga", "Beras")

  // Klik pertama hanya memilih; klik berikutnya membuka, kursornya di akhir.
  await price.click()
  await expect(price).toBeFocused()
  await expect(typing).toHaveCount(0)
  await name.click()
  await expect(name).toBeFocused()
  await expect(typing).toHaveCount(0)
  await page.waitForTimeout(600)
  await name.click()
  await expect(typing).toBeFocused()
  await page.keyboard.type(" merah")
  await page.keyboard.press("Enter")
  await expect(rowNames(page)).toHaveText(["Beras merah"])

  // Mengetik di sel yang dipilih mengganti isinya.
  await cell(page, "Harga", "Beras merah").click()
  await page.keyboard.type("15")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Harga", "Beras merah")).toHaveText("15")

  // Pilihan juga; klik dua kali di sel yang sudah dipilih tidak menutupnya.
  const status = cell(page, "Status", "Beras merah")
  const options = page.getByPlaceholder("Search or create an option…")
  await status.click()
  await expect(options).toHaveCount(0)
  await page.waitForTimeout(600)
  await status.dblclick()
  await expect(options).toBeVisible()
  await page.getByRole("option", { name: "Done" }).click()
  await expect(status).toHaveText("Done")
})
