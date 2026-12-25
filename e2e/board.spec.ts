import { expect, type Page } from "@playwright/test"
import {
  addRow,
  addView,
  cell,
  createTable,
  drag,
  expectSaved,
  panel,
  saveStatus,
  titleBox,
  signIn,
  test,
} from "./helpers"

const group = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })
const cards = (page: Page, name: string) =>
  group(page, name).locator("li a > span:first-child")
const card = (page: Page, name: string) =>
  page.locator("li").getByRole("link", { name })

async function addCard(page: Page, to: string, ...names: string[]) {
  await page.getByRole("button", { name: `Add card to ${to}` }).click()
  for (const name of names) {
    await page.getByLabel(`Add card to ${to}`).fill(name)
    await page.keyboard.press("Enter")
    await expect(cards(page, to).last()).toHaveText(name)
  }
  await page.keyboard.press("Escape")
}

test("kartu dipindah antar kelompok dan diurutkan, lalu tampil di tabel", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Papan")
  await addRow(page, "Lama")
  await addView(page, "Board")
  await expect(cards(page, "No Status")).toHaveText(["Lama"])
  await addCard(page, "Not started", "Satu", "Dua", "Tiga")

  // Ke kelompok kosong, ke tengah kelompok lain, lalu di dalam kelompok.
  await drag(page, card(page, "Dua"), group(page, "Done"), 0.9)
  await expect(cards(page, "Done")).toHaveText(["Dua"])
  await drag(page, card(page, "Lama"), card(page, "Tiga"), 0.2)
  await expect(cards(page, "Not started")).toHaveText(["Satu", "Lama", "Tiga"])
  await drag(page, card(page, "Tiga"), card(page, "Satu"), 0.2)
  await expect(cards(page, "Not started")).toHaveText(["Tiga", "Satu", "Lama"])
  await drag(page, card(page, "Tiga"), card(page, "Lama"), 0.8)
  await expect(cards(page, "Not started")).toHaveText(["Satu", "Lama", "Tiga"])
  // Menjatuhkan di tempat semula tidak membuka halaman atau mengubah apa pun.
  await drag(page, card(page, "Lama"), card(page, "Lama"), 0.6)
  await expect(cards(page, "Not started")).toHaveText(["Satu", "Lama", "Tiga"])
  await expect(titleBox(page)).toHaveValue("Papan")

  await expectSaved(page)
  await page.reload()
  await expect(cards(page, "Not started")).toHaveText(["Satu", "Lama", "Tiga"])
  await expect(cards(page, "Done")).toHaveText(["Dua"])
  await expect(cards(page, "No Status")).toHaveCount(0)

  await page.getByRole("button", { name: "Table", exact: true }).click()
  await expect(cell(page, "Status", "Lama")).toHaveText("Not started")
  await expect(cell(page, "Status", "Dua")).toHaveText("Done")
})

test("menu kartu, kelompok baru, dan membuka kartu", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Menu")
  await addView(page, "Board")
  await addCard(page, "Not started", "Tugas")
  await page.getByRole("button", { name: "Add group" }).click()
  await page.getByLabel("Add group").fill("Ditunda")
  await page.keyboard.press("Enter")
  await expect(group(page, "Ditunda")).toBeVisible()

  await card(page, "Tugas").hover()
  await page.getByRole("button", { name: "Tugas menu" }).click()
  await page.getByRole("menuitem", { name: "Ditunda" }).click()
  await expect(cards(page, "Ditunda")).toHaveText(["Tugas"])

  await card(page, "Tugas").click()
  await expect(titleBox(panel(page))).toHaveValue("Tugas")
  await expect(cell(panel(page), "Status", "Tugas")).toHaveText("Ditunda")
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  await expect(cards(page, "Ditunda")).toHaveText(["Tugas"])

  await card(page, "Tugas").hover()
  await page.getByRole("button", { name: "Tugas menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await expect(cards(page, "Ditunda")).toHaveCount(0)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(cards(page, "Ditunda")).toHaveText(["Tugas"])
})

test("tampilan bisa diatur, dan kolom kelompok dibuat bila belum ada", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Atur")
  await page
    .getByRole("button", { name: "Status column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Delete column" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete column" })
    .click()
  await addView(page, "Board")
  await expect(group(page, "In progress")).toBeVisible()

  await page.getByRole("button", { name: "Board", exact: true }).click()
  await page.getByLabel("View name").fill("Alur kerja")
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await page.reload()
  await page.getByRole("button", { name: "Alur kerja" }).click()
  await page.getByRole("button", { name: "Delete view" }).click()
  await expect(page.getByRole("button", { name: "Name column" })).toBeVisible()
  await page.getByRole("button", { name: "Table", exact: true }).click()
  await expect(page.getByRole("button", { name: "Delete view" })).toBeDisabled()
})

test("pemindahan kartu tersimpan setelah koneksi pulih", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Putus")
  await addView(page, "Board")
  await addCard(page, "Not started", "Kartu")
  await expectSaved(page)
  await page.route("**/api/p/**", (route) => route.abort())
  await drag(page, card(page, "Kartu"), group(page, "Done"), 0.9)
  await expect(cards(page, "Done")).toHaveText(["Kartu"])
  await expect(saveStatus(page)).toContainText("Not saved")
  await page.unroute("**/api/p/**")
  await expectSaved(page)
  await page.reload()
  await expect(cards(page, "Done")).toHaveText(["Kartu"])
})
