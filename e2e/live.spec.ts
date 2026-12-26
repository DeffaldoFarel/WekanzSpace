import { expect } from "@playwright/test"
import {
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  fill,
  addColumn,
  openPage,
  sidebar,
  signIn,
  test,
  titleBox,
} from "./helpers"

// Dua tab dengan akun yang sama. Tab kedua tidak pernah dimuat ulang atau
// diklik, jadi yang tampil di sana datang lewat realtime.

test("tabel di tab lain ikut berubah tanpa dimuat ulang", async ({
  page,
  context,
}) => {
  await signIn(page)
  const url = await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  const other = await context.newPage()
  await other.goto(url)
  await expect(other.getByRole("button", { name: "New row" })).toBeVisible()

  await addRow(page, "Beras")
  await expect(cell(other, "Name", "Beras")).toBeVisible()
  await fill(page, "Harga", "Beras", "65000")
  await expect(cell(other, "Harga", "Beras")).toHaveText("65,000")
  await addColumn(page, "Text", "Toko")
  await expect(other.getByRole("button", { name: "Toko column" })).toBeVisible()

  // Keduanya mengubah baris yang sama: tidak ada yang hilang.
  await fill(other, "Toko", "Beras", "Pasar")
  await expect(cell(page, "Toko", "Beras")).toHaveText("Pasar")
  await fill(page, "Harga", "Beras", "70000")
  await expect(cell(other, "Harga", "Beras")).toHaveText("70,000")
  await expect(cell(other, "Toko", "Beras")).toHaveText("Pasar")
})

test("judul, isi, dan sampah halaman menyusul di tab lain", async ({
  page,
  context,
}) => {
  await signIn(page)
  const url = await createPage(page, "Rencana", "Baris pertama")
  const other = await context.newPage()
  await other.goto(url)
  await expect(editor(other)).toContainText("Baris pertama")

  await titleBox(page).fill("Rencana baru")
  await expect(titleBox(other)).toHaveValue("Rencana baru")
  await expect(sidebar(other)).toContainText("Rencana baru")
  await editor(page).click()
  await page.keyboard.press("Control+End")
  await page.keyboard.type(" ditambah")
  await expectSaved(page)
  await expect(editor(other)).toContainText("Baris pertama ditambah")

  // Bergantian menulis tidak dianggap bertabrakan.
  await editor(other).click()
  await other.keyboard.press("Control+End")
  await other.keyboard.type(" lagi")
  await expectSaved(other)
  await expect(editor(page)).toContainText("Baris pertama ditambah lagi")
  await expect(page.getByRole("alert")).toHaveCount(0)

  await createPage(page, "Sementara")
  await expect(sidebar(other)).toContainText("Sementara")
  await openPage(page, "Sementara")
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Add to Favorites" }).click()
  await expect(
    other.getByRole("navigation", { name: "Favorites" })
  ).toContainText("Sementara")
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await expect(sidebar(other)).not.toContainText("Sementara")
})

test("yang sedang dibaca tidak bergeser saat isinya diperbarui", async ({
  page,
  context,
}) => {
  await signIn(page)
  const url = await createPage(page, "Panjang")
  await editor(page).click()
  await page.keyboard.type(
    Array.from({ length: 50 }, (_, i) => `Paragraf ${i + 1}`).join("\n")
  )
  await expect(editor(page)).toContainText("Paragraf 50")
  await expectSaved(page)
  const other = await context.newPage()
  await other.goto(url)
  const read = editor(other).getByText("Paragraf 40", { exact: true })
  // Editor menggambar ulang paragrafnya sekali, sesaat setelah terpasang.
  await expect(() => read.scrollIntoViewIfNeeded({ timeout: 1000 })).toPass()
  const before = (await read.boundingBox())!.y

  await page.keyboard.press("Control+End")
  await page.keyboard.type(" selesai")
  await expect(editor(other)).toContainText("Paragraf 50 selesai")
  await other.waitForTimeout(300)
  expect(Math.abs((await read.boundingBox())!.y - before)).toBeLessThan(3)
})

test("kembali ke tab tidak memuat ulang data selama sambungannya menyala", async ({
  page,
  context,
}) => {
  await signIn(page)
  const url = await createTable(page, "Tenang")
  await addRow(page, "Satu")
  await expectSaved(page)
  const asked: string[] = []
  page.on("request", (request) => {
    const list = request.url().match(/collections\/(\w+)\/records\?/)?.[1]
    if (list && list !== "page_contents") asked.push(list)
  })
  const comeBack = async () => {
    asked.length = 0
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    )
    await page.waitForTimeout(400)
    return asked.length
  }
  // Yang dimuat sebelum sambungannya siap masih diperiksa sekali lagi.
  await page.waitForTimeout(3000)
  await comeBack()
  expect(await comeBack()).toBe(0)

  const other = await context.newPage()
  await other.goto(url)
  await addRow(other, "Dua")
  await expect(cell(page, "Name", "Dua")).toBeVisible()
  expect(await comeBack()).toBe(0)
})
