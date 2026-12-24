import { expect, type Page } from "@playwright/test"
import {
  createPage,
  editor,
  expectSaved,
  signIn,
  test,
  titleBox,
} from "./helpers"

async function formPage(page: Page) {
  await signIn(page)
  await createPage(page, "Pendaftaran")
  await titleBox(page).press("Enter")
  await page.keyboard.type("/form")
  await page
    .getByRole("option", { name: /^Form view/ })
    .first()
    .click()
  await page.getByLabel("Table name").fill("Peserta")
  const form = editor(page).getByRole("form")
  await expect(form).toBeVisible()
  return form
}

test("formulir: atur pertanyaan, isi, lalu barisnya ada di tabel", async ({
  page,
}) => {
  const form = await formPage(page)
  await page.getByRole("button", { name: "Form questions" }).click()
  await page.getByLabel("Form description").fill("Isi sebelum Jumat.")
  await page.getByRole("checkbox", { name: "Require Name" }).click()
  await page.getByRole("checkbox", { name: "Require Status" }).click()
  await page.getByRole("checkbox", { name: "Show Date" }).click()
  await page.keyboard.press("Escape")
  await expect(form).toContainText("Isi sebelum Jumat.")
  await expect(form).not.toContainText("Date")

  // Yang wajib diperiksa saat dikirim, dan tidak ada baris yang dibuat.
  await form.getByRole("button", { name: "Submit" }).click()
  await expect(form.getByText("This question is required.")).toHaveCount(2)
  await expect(form.getByLabel("Name")).toBeFocused()

  await form.getByLabel("Name").fill("Rani")
  await form.getByRole("button", { name: /^Status, new response/ }).click()
  await page.getByRole("option", { name: "In progress" }).click()
  await expect(form.getByText("This question is required.")).toHaveCount(0)
  await form.getByRole("button", { name: "Submit" }).click()
  await expect(page.getByText("Your response was added")).toBeVisible()

  await page.getByRole("button", { name: "Submit another" }).click()
  await expect(form.getByLabel("Name")).toHaveValue("")
  await form.getByLabel("Name").fill("Dodi")
  await form.getByRole("button", { name: /^Status, new response/ }).click()
  await page.getByRole("option", { name: "Done" }).click()
  await form.getByLabel("Name").press("Enter")
  await expect(page.getByText("Your response was added")).toBeVisible()

  await editor(page)
    .getByRole("group", { name: "Views" })
    .getByRole("button", { name: "Table", exact: true })
    .click()
  await expect(
    page.getByRole("button", { name: "Status, Rani: In progress" })
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Status, Dodi: Done" })
  ).toBeVisible()
  await expectSaved(page)

  // Tampilan terakhir diingat, dan pengaturan formulirnya tersimpan.
  await page.reload()
  await editor(page)
    .getByRole("group", { name: "Views" })
    .getByRole("button", { name: "Form", exact: true })
    .click()
  await expect(form).toContainText("Isi sebelum Jumat.")
  await expect(form).not.toContainText("Date")
})

test("formulir menolak angka yang salah tanpa membuang isian lain", async ({
  page,
}) => {
  const form = await formPage(page)
  await editor(page)
    .getByRole("group", { name: "Views" })
    .getByRole("button", { name: "Table", exact: true })
    .click()
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("menuitem", { name: "Number" }).click()
  await page.keyboard.press("Escape")
  await editor(page)
    .getByRole("group", { name: "Views" })
    .getByRole("button", { name: "Form", exact: true })
    .click()

  await form.getByLabel("Name").fill("Sari")
  await form.getByLabel("Number").fill("dua belas")
  await form.getByRole("button", { name: "Submit" }).click()
  await expect(form.getByText("Enter a number.")).toBeVisible()
  await expect(form.getByLabel("Name")).toHaveValue("Sari")
  await form.getByLabel("Number").fill("12")
  await form.getByRole("button", { name: "Submit" }).click()
  await page.getByRole("button", { name: "Open row" }).click()
  const row = page.getByRole("complementary", { name: "Opened row" })
  await expect(titleBox(row)).toHaveValue("Sari")
  await expect(
    row.getByRole("button", { name: /^Number, Sari: 12/ })
  ).toBeVisible()
})
