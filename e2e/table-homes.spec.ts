import { expect, type Page } from "@playwright/test"
import {
  addRow,
  cell,
  createPage,
  editor,
  expectPage,
  expectSaved,
  nameTable,
  openPage,
  sidebar,
  signIn,
  test,
  titleBox,
} from "./helpers"

const link = (page: Page, name: string) =>
  sidebar(page).getByRole("link", { name, exact: true })
const table = (page: Page) =>
  editor(page).first().getByRole("region", { name: "Table Tugas" })
const synced = (page: Page) =>
  page.getByRole("region", { name: "Synced block" })
const trashedToast = (page: Page) => page.getByText("“Tugas” moved to Trash.")

async function slash(page: Page, query: string, option: RegExp) {
  await page.keyboard.type(`/${query}`)
  await page.getByRole("option", { name: option }).first().click()
}

/** Halaman "Rumah" dengan tabel "Tugas" di dalamnya. */
async function pageWithTable(page: Page) {
  await createPage(page, "Rumah")
  await titleBox(page).press("Enter")
  await slash(page, "table view", /^Table view/)
  await nameTable(page, "Tugas")
  await addRow(page, "Satu")
  await expectSaved(page)
  await expectPage(page, "Tugas", true)
}

async function blockMenu(page: Page, item: string) {
  await table(page).getByLabel("Table name").hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: item, exact: true }).click()
}

/** Dua kali: yang pertama hanya memilih isi bloknya. */
async function selectAll(page: Page) {
  await titleBox(page).press("Enter")
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("ControlOrMeta+a")
}

test("tabel yang dihapus dari halaman masuk Sampah, dan bisa kembali", async ({
  page,
}) => {
  await signIn(page)
  await pageWithTable(page)

  await blockMenu(page, "Delete")
  await expect(table(page)).toHaveCount(0)
  await expect(trashedToast(page)).toBeVisible()
  await expectPage(page, "Tugas", false)

  // Dari pemberitahuannya.
  await page.getByRole("button", { name: "Undo", exact: true }).click()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expectPage(page, "Tugas", true)
  await expectSaved(page)

  // Dengan Ctrl+Z.
  await blockMenu(page, "Delete")
  await expectPage(page, "Tugas", false)
  await editor(page).locator(".bn-block-outer").last().click()
  await page.keyboard.press("ControlOrMeta+z")
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expectPage(page, "Tugas", true)
  await expectSaved(page)

  // Setelah menulis lagi, tabelnya kembali tanpa membuang tulisan itu.
  await blockMenu(page, "Delete")
  await expect(trashedToast(page).last()).toBeVisible()
  await editor(page).locator(".bn-block-outer").last().click()
  await page.keyboard.type("Tulisan baru")
  await page.getByRole("button", { name: "Undo", exact: true }).last().click()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expectPage(page, "Tugas", true)
  await expect(editor(page)).toContainText("Tulisan baru")

  await expectSaved(page)
  await blockMenu(page, "Delete")
  await expectPage(page, "Tugas", false)
  await expectSaved(page)
  await page.getByRole("link", { name: "Trash" }).click()
  await expect(page.getByRole("link", { name: /^Tugas Deleted/ })).toBeVisible()
})

test("tabel bisa disembunyikan dari halamannya tanpa masuk Sampah", async ({
  page,
}) => {
  await signIn(page)
  await pageWithTable(page)
  const hidden = page.getByRole("region", { name: "Hidden tables" })
  const toggle = hidden.getByRole("button", { name: "Hidden tables" })
  const show = hidden.getByRole("button", { name: "Show Tugas here" })

  await blockMenu(page, "Hide from page")
  await expect(table(page)).toHaveCount(0)
  await expect(page.getByText("“Tugas” is hidden.")).toBeVisible()
  await page.getByRole("button", { name: "Undo", exact: true }).click()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expectSaved(page)
  await expect(hidden).toHaveCount(0)

  await blockMenu(page, "Hide from page")
  await toggle.click()
  await expect(hidden.getByRole("link")).toHaveText(["Tugas"])
  await expect(trashedToast(page)).toHaveCount(0)
  await expectSaved(page)
  await page.reload()
  await toggle.click()
  await show.click()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expect(hidden).toHaveCount(0)
  await expectSaved(page)

  // Bisa disembunyikan lagi, dan yang terlanjur dihapus bisa disimpan.
  await blockMenu(page, "Hide from page")
  await show.click()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await blockMenu(page, "Delete")
  await expectPage(page, "Tugas", false)
  await page.getByRole("button", { name: "Keep table" }).click()
  await expectPage(page, "Tugas", true)
  await expect(table(page)).toHaveCount(0)
  await expect(toggle).toBeVisible()
})

test("tabel yang dipotong lalu ditempel pindah ke halaman barunya", async ({
  page,
}) => {
  await signIn(page)
  await pageWithTable(page)
  await selectAll(page)
  await page.keyboard.press("ControlOrMeta+x")
  await expectPage(page, "Tugas", false)

  await createPage(page, "Tujuan")
  await titleBox(page).press("Enter")
  await page.keyboard.press("ControlOrMeta+v")
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expectPage(page, "Tugas", true)
  await table(page).getByRole("link", { name: "Open as full page" }).click()
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Tujuan" })
  ).toBeVisible()
})

test("tabel yang masih tampil di halaman lain tidak dibuang", async ({
  page,
}) => {
  await signIn(page)
  await pageWithTable(page)
  await createPage(page, "Lain")
  const linkTable = async () => {
    await slash(page, "linked view", /^Linked view/)
    await page.keyboard.type("Tugas")
    await page.getByRole("option", { name: "Tugas", exact: true }).click()
    await expect(cell(page, "Name", "Satu")).toBeVisible()
    await expectSaved(page)
  }
  await titleBox(page).press("Enter")
  await linkTable()

  // Yang dihapus hanya tampilannya, jadi tidak perlu disembunyikan.
  await table(page).getByLabel("Table name").hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await expect(
    page.getByRole("menuitem", { name: "Delete", exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole("menuitem", { name: "Hide from page" })
  ).toHaveCount(0)
  await page.keyboard.press("Escape")
  await blockMenu(page, "Delete")
  await expect(table(page)).toHaveCount(0)
  await expectSaved(page)
  await page.waitForTimeout(1500)
  await expectPage(page, "Tugas", true)
  await expect(trashedToast(page)).toHaveCount(0)
  await editor(page).locator(".bn-block-outer").last().click()
  await linkTable()

  // Yang dihapus rumahnya: tabelnya pindah ke halaman yang menampilkannya.
  await link(page, "Rumah").click()
  await expect(titleBox(page)).toHaveValue("Rumah")
  await blockMenu(page, "Delete")
  await expect(
    page.getByText("“Tugas” moved to “Lain”, which still shows it.")
  ).toBeVisible()
  await openPage(page, "Tugas")
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Lain" })
  ).toBeVisible()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
})

test("tabel di synced block ikut terbuang hanya bila synced block-nya hilang", async ({
  page,
}) => {
  await signIn(page)
  await pageWithTable(page)
  await table(page).getByLabel("Table name").hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: "Turn into" }).hover()
  await page.getByRole("menuitem", { name: "Synced block" }).click()
  await expect(synced(page)).toBeVisible()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expectSaved(page)
  await page.waitForTimeout(1500)
  await expectPage(page, "Tugas", true)

  await synced(page)
    .getByRole("button", { name: "Synced", exact: true })
    .hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(synced(page)).toHaveCount(0)
  await expectPage(page, "Tugas", false)
  await page.getByRole("button", { name: "Undo", exact: true }).click()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expectPage(page, "Tugas", true)
})

test("memulihkan versi lama halaman ikut mengembalikan tabelnya", async ({
  page,
}) => {
  await signIn(page)
  await pageWithTable(page)
  await editor(page).locator(".bn-block-outer").last().click()
  // Editor memasang kursornya sesaat setelah diklik.
  await page.waitForTimeout(150)
  await page.keyboard.type(
    "Catatan yang cukup panjang supaya versinya tercatat"
  )
  await expectSaved(page)

  const recorded = page.waitForResponse(
    (r) =>
      r.url().includes("/page_versions/") &&
      r.request().method() === "POST" &&
      r.ok()
  )
  await selectAll(page)
  await page.keyboard.press("Backspace")
  await recorded
  await expectPage(page, "Tugas", false)
  await expectSaved(page)

  await page.getByRole("button", { name: "Page history" }).click()
  await page.getByRole("button", { name: "Restore this version" }).click()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  await expectPage(page, "Tugas", true)
})

test("mencari pemakai sebuah halaman tidak mengunduh isi halamannya", async ({
  page,
}) => {
  await signIn(page)
  await pageWithTable(page)
  const found: { items: object[] }[] = []
  page.on("response", async (response) => {
    const url = new URL(response.url())
    if (!url.searchParams.get("filter")?.startsWith("content ~")) return
    found.push(await response.json())
  })
  await page.reload()
  await expect(cell(page, "Name", "Satu")).toBeVisible()
  // Tabel yang tampil di halamannya sendiri tidak perlu dicari di server.
  await page.waitForTimeout(2500)
  expect(found).toHaveLength(1)

  await page.getByRole("link", { name: "Open as full page" }).click()
  const uses = page.getByRole("region", { name: "Backlinks" })
  await expect(uses.getByRole("link", { name: "Rumah" })).toBeVisible()
  expect(found).toHaveLength(2)
  expect(found[1].items.map((item) => Object.keys(item))).toEqual([["id"]])
})
