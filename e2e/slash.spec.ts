import { expect, type Page } from "@playwright/test"
import {
  createPage,
  editor,
  expectSaved,
  signIn,
  test,
  titleBox,
} from "./helpers"

const option = (page: Page, name: string | RegExp) =>
  page.getByRole("option", { name }).first()

async function slash(page: Page, query: string, name: string | RegExp) {
  await page.keyboard.type(`/${query}`)
  await option(page, name).click()
}

const blocks = (page: Page, type: string) =>
  editor(page).locator(`[data-content-type="${type}"]`)

/** Halaman baru dengan kursor di isinya. */
async function writingPage(page: Page, title: string) {
  await signIn(page)
  const url = await createPage(page, title)
  await titleBox(page).press("Enter")
  return url
}

test("menu / mengubah jenis, warna, menyalin, dan menghapus blok", async ({
  page,
}) => {
  await writingPage(page, "Aksi")
  await page.keyboard.type("Rencana ")

  await slash(page, "turn into heading 2", "Turn into Heading 2")
  await expect(blocks(page, "heading")).toHaveText("Rencana ")

  await slash(page, "red background", /^Red background/)
  await expect(
    editor(page).locator('[data-background-color="red"]').first()
  ).toContainText("Rencana")

  await slash(page, "duplicate", /^Duplicate/)
  await expect(blocks(page, "heading")).toHaveCount(2)

  await slash(page, "delete", /^Delete/)
  await expect(blocks(page, "heading")).toHaveCount(1)
  await expectSaved(page)
})

test("aksi blok di menu / hanya muncul bila barisnya berisi", async ({
  page,
}) => {
  await writingPage(page, "Baris kosong")
  const list = page.getByRole("option")
  const actions = list.filter({ hasText: /^(Duplicate|Move to|Delete)/ })

  await page.keyboard.type("/")
  await expect(option(page, /^Paragraph/)).toBeVisible()
  await expect(actions).toHaveCount(0)
  await page.keyboard.type("heading 2")
  await expect(list.filter({ hasText: "Heading 2" })).toHaveCount(2)
  await expect(list.filter({ hasText: "Turn into" })).toHaveCount(0)
  await page.keyboard.press("Escape")

  // Lewat tombol "+", yang membuka menunya tanpa menulis "/".
  await page.keyboard.press("Control+A")
  await page.keyboard.press("Backspace")
  await blocks(page, "paragraph").first().hover()
  await page.getByRole("button", { name: "Add block" }).click()
  await expect(option(page, /^Paragraph/)).toBeVisible()
  await expect(actions).toHaveCount(0)
  await page.keyboard.press("Escape")

  await page.keyboard.type("Isi /")
  await expect(actions).toHaveCount(3)
})

test("menu / memindahkan blok dan menautkan halaman", async ({ page }) => {
  await signIn(page)
  const target = await createPage(page, "Tujuan pindah")
  await createPage(page, "Asal pindah")
  await titleBox(page).press("Enter")

  await slash(page, "link to page", /^Link to page/)
  await page
    .getByRole("combobox", { name: "Search for a page to link" })
    .fill("Tujuan")
  await option(page, /Tujuan pindah/).click()
  await expect(
    editor(page).getByRole("link", { name: /Tujuan pindah/ })
  ).toBeVisible()
  // Dialognya sudah tertutup: tulisan berikutnya menyambung di belakang tautan.
  await expect(editor(page)).toBeFocused()
  await page.keyboard.type("dibaca")
  await expect(blocks(page, "paragraph").first()).toContainText(
    "Tujuan pindah dibaca"
  )

  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Catatan titipan ")
  await slash(page, "move", /^Move to/)
  await page
    .getByRole("combobox", { name: "Search for a destination page" })
    .fill("Tujuan")
  await option(page, /Tujuan pindah/).click()
  await expect(page.getByText("Moved to “Tujuan pindah”.")).toBeVisible()
  await expect(editor(page)).not.toContainText("Catatan titipan")
  await expectSaved(page)

  await page.goto(target)
  await expect(editor(page)).toContainText("Catatan titipan")
})

test("menu / menyisipkan template dan membuat halaman dari template", async ({
  page,
}) => {
  await writingPage(page, "Kosong")

  await slash(page, "meeting", /^Meeting notes/)
  await expect(editor(page)).toContainText("Attendees")
  await expect(editor(page)).toContainText("Action items")
  await expectSaved(page)

  await createPage(page, "Induk template")
  await titleBox(page).press("Enter")
  const parent = page.url()
  await slash(page, "new page from template", /^New page from template/)
  await page.getByRole("button", { name: /^Weekly plan/ }).click()
  await expect(titleBox(page)).toHaveValue(/^Week of /)

  await page.goto(parent)
  await expect(
    editor(page).getByRole("link", { name: /Week of / })
  ).toBeVisible()
})

test("blok kode bisa dipilih bahasanya dan diberi warna", async ({ page }) => {
  await writingPage(page, "Kode")
  await slash(page, "code", /^Code Block/)
  await page.keyboard.type("const total = 1")
  const block = blocks(page, "codeBlock")
  const colored = block.locator("pre code span[style]")
  await expect(colored).toHaveCount(0)

  await block.locator("select").selectOption("javascript")
  await expect(colored.filter({ hasText: "const" })).toBeVisible()
  await expectSaved(page)

  await page.reload()
  await expect(block.locator("select")).toHaveValue("javascript")
  await expect(colored.filter({ hasText: "const" })).toBeVisible()

  // Daftar bahasanya digambar browser, jadi harus terbaca di tema gelap juga.
  await page.emulateMedia({ colorScheme: "dark" })
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark")
  await expect(block.locator("option").first()).toHaveCSS(
    "color",
    "rgb(255, 255, 255)"
  )
})
