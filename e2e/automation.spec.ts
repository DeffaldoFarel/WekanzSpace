import { expect, type Page } from "@playwright/test"
import {
  chooseAction,
  addColumn,
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  openPage,
  openRow,
  titleBox,
  signIn,
  test,
  openOption,
  openColumnMenu,
  pickOption,
  pickValues,
} from "./helpers"

const setStatus = async (page: Page, row: string, name: string) => {
  await cell(page, "Status", row).dblclick()
  await page.getByRole("option", { name, exact: true }).click()
}

test("tombol dan aturan mengisi kolom lainnya", async ({ page }) => {
  await signIn(page)
  const table = await createTable(page, "Tugas")
  await addColumn(page, "Date", "Selesai pada")
  await addColumn(page, "Number", "Kali")
  await addRow(page, "Cat")

  // Aturan: saat Status menjadi Selesai, isi tanggalnya.
  await openOption(page, "Automations")
  await expect(page.getByRole("dialog", { name: "Options" })).toHaveCount(0)
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Add automation" }).click()
  await pickOption(dialog.getByLabel("Columns", { exact: true }), "Status")
  const save = dialog.getByRole("button", { name: "Save" })
  await expect(save).toBeDisabled()
  await pickValues(dialog, "Done")
  await dialog.getByRole("button", { name: "Fill a column" }).click()
  await pickOption(dialog.getByLabel("Column to fill"), "Selesai pada")
  await save.click()
  const item = dialog.getByRole("listitem")
  await expect(item).toContainText("When Status is Done")
  await expect(item).toContainText("Fills in Selesai pada")

  // Bisa dibuka lagi, dan yang terbuang bisa dikembalikan.
  await item.getByRole("button", { name: "Edit" }).click()
  await expect(dialog.getByLabel("Column to fill")).toContainText(
    "Selesai pada"
  )
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await item.getByRole("button", { name: "Delete" }).click()
  await expect(item).toHaveCount(0)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(item).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)

  // Tombol: tandai selesai dan tambah hitungannya. Aturannya ikut berjalan.
  await page.getByRole("button", { name: "Add column" }).click()
  await page.getByRole("option", { name: "Button", exact: true }).click()
  await dialog.getByRole("button", { name: "Fill a column" }).click()
  const first = dialog.getByRole("group").first()
  await pickOption(first.getByLabel("Column to fill"), "Status")
  await pickOption(dialog.getByLabel("Value", { exact: true }), "Done")
  await dialog.getByRole("button", { name: "Fill a column" }).click()
  const second = dialog.getByRole("group", { name: "Kali value" })
  await pickOption(dialog.getByLabel("Column to fill").nth(1), "Kali")
  await pickOption(second.getByLabel("How to fill"), "add")
  await second.getByLabel("Value", { exact: true }).fill("1")
  await dialog.getByRole("button", { name: "Save" }).click()
  await page.getByLabel("Column name").fill("Beres")
  await page.keyboard.press("Enter")

  await page.getByRole("button", { name: "Beres, Cat" }).click()
  await expect(cell(page, "Status", "Cat")).toHaveText("Done")
  await expect(cell(page, "Selesai pada", "Cat")).not.toHaveText("")
  await page.getByRole("button", { name: "Beres, Cat" }).click()
  await expect(cell(page, "Kali", "Cat")).toHaveText("2")
  // Tiap tekanan diurungkan satu per satu, juga yang diisi aturannya.
  const updated = page
    .getByRole("listitem")
    .filter({ hasText: "“Cat” updated." })
  await expect(updated).toHaveCount(2)
  await updated.first().getByRole("button", { name: "Undo" }).click()
  await expect(cell(page, "Kali", "Cat")).toHaveText("1")
  await expect(cell(page, "Status", "Cat")).toHaveText("Done")
  await expect(updated).toHaveCount(1)
  await updated.getByRole("button", { name: "Undo" }).click()
  await expect(cell(page, "Kali", "Cat")).toHaveText("")
  await expect(cell(page, "Status", "Cat")).not.toHaveText("Done")
  await expect(cell(page, "Selesai pada", "Cat")).toHaveText("")
  await expect(updated).toHaveCount(0)
  for (const count of ["1", "2"]) {
    await page.getByRole("button", { name: "Beres, Cat" }).click()
    await expect(cell(page, "Kali", "Cat")).toHaveText(count)
  }
  await addRow(page, "Atap")
  await setStatus(page, "Atap", "In progress")
  await expect(cell(page, "Selesai pada", "Atap")).toHaveText("")
  await setStatus(page, "Atap", "Done")
  await expect(cell(page, "Selesai pada", "Atap")).not.toHaveText("")
  await expectSaved(page)

  // Tersimpan di server, dan tombolnya juga ada di halaman barisnya.
  await page.reload()
  await expect(cell(page, "Selesai pada", "Atap")).not.toHaveText("")
  await cell(page, "Name", "Cat").hover()
  await openRow(page, "Cat")
  await page.getByRole("button", { name: "Beres, Cat" }).click()
  await expect(cell(page, "Kali", "Cat")).toHaveText("3")
  await expectSaved(page)

  // Klik kanan mengatur tombolnya, tanpa menekannya.
  await page.goto(table)
  await page
    .getByRole("button", { name: "Beres, Cat" })
    .click({ button: "right" })
  await expect(dialog.getByLabel("Label")).toHaveValue("Beres")
  await dialog.getByLabel("Label").fill("Selesaikan")
  await dialog
    .getByRole("group", { name: "Kali value" })
    .getByLabel("Value", { exact: true })
    .fill("10")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(cell(page, "Kali", "Cat")).toHaveText("3")
  await page.getByRole("button", { name: "Selesaikan, Cat" }).click()
  await expect(cell(page, "Kali", "Cat")).toHaveText("13")
  await expectSaved(page)

  // Menghapus kolomnya ikut merapikan aturannya.
  const menu = page.getByRole("button", { name: "Options", exact: true })
  const automations = page.getByRole("button", { name: "Automations" })
  await menu.click()
  await expect(automations).toHaveText("Automations…1")
  await page.keyboard.press("Escape")
  await page
    .getByRole("button", { name: "Selesai pada column" })
    .click({ button: "right" })
  await page.getByRole("button", { name: "Delete column" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete column" })
    .click()
  await menu.click()
  await expect(automations).toHaveText("Automations…")
})

test("baris berulang muncul sendiri keesokan harinya", async ({ page }) => {
  await signIn(page)
  const table = await createTable(page, "Rutin")
  await addColumn(page, "Date", "Tenggat")
  await expectSaved(page)
  await page.getByRole("button", { name: "Row templates" }).click()
  await page.getByRole("button", { name: "New template" }).click()
  // Halaman tabelnya juga punya judul, yang masih ada sebelum berpindah.
  await expect(page).not.toHaveURL(table)
  await expect(titleBox(page)).toHaveValue("")
  await titleBox(page).fill("Siram tanaman")
  await setStatus(page, "Siram tanaman", "In progress")
  await editor(page).click()
  await page.keyboard.type("Jangan lupa kaktusnya.")
  await expectSaved(page)

  await page.goto(table)
  await page.getByRole("button", { name: "Row templates" }).click()
  await page
    .getByRole("button", { name: "Repeat template Siram tanaman" })
    .click()
  const dialog = page.getByRole("dialog")
  await pickOption(dialog.getByLabel("Repeats"), "Daily")
  await pickOption(dialog.getByLabel("Put the date in"), "Tenggat")
  await expect(dialog.getByText("Next: today")).toBeVisible()
  await dialog.getByRole("button", { name: "Save" }).click()

  // Yang pertama langsung muncul, sekali saja.
  const rows = page.getByRole("link", { name: "Open Siram tanaman" })
  await expect(rows).toHaveCount(1)
  await expect(page.getByText("Repeating rows added")).toBeVisible()
  await expect(cell(page, "Status", "Siram tanaman")).toHaveText("In progress")
  await expect(cell(page, "Tenggat", "Siram tanaman")).not.toHaveText("")
  await expectSaved(page)
  await page.reload()
  await expect(rows).toHaveCount(1)

  // Dua tab yang dibuka besok tidak membuatnya dua kali.
  const tomorrow = Date.now() + 24 * 3600 * 1000
  const other = await page.context().newPage()
  await other.clock.setFixedTime(tomorrow)
  await page.clock.setFixedTime(tomorrow)
  await Promise.all([page.goto(table), other.goto(table)])
  await expect(rows).toHaveCount(2)
  await expectSaved(page)
  await expectSaved(other)
  await other.close()
  await page.reload()
  await expect(rows).toHaveCount(2)
  await rows.first().focus()
  await rows.first().press("Enter")
  await expect(editor(page)).toContainText("kaktusnya")
})

test("baris berulang diatur dari Options", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-26T10:00"))
  await signIn(page)
  await createTable(page, "Pengingat")
  await expectSaved(page)
  await page.getByRole("button", { name: "Options", exact: true }).click()
  await page.getByRole("button", { name: /^Repeating rows/ }).click()
  const dialog = page.getByRole("dialog")
  const list = dialog.getByRole("list", { name: "Repeating rows" })
  const add = dialog.getByRole("button", { name: "Add repeating row" })
  const save = dialog.getByRole("button", { name: "Save" })

  // Templatenya dibuat sekalian.
  await add.click()
  await expect(save).toBeDisabled()
  await dialog.getByLabel("Name of the row").fill("Pajak motor")
  await pickOption(dialog.getByLabel("Repeats"), "Yearly")
  await dialog.getByLabel("Starting").fill("2027-01-05")
  await expect(dialog.getByText("Next: Jan 5, 2027")).toBeVisible()
  await save.click()
  await expect(list).toContainText("Yearly on Jan 5")

  await add.click()
  await dialog.getByLabel("Name of the row").fill("Servis motor")
  await pickOption(dialog.getByLabel("Repeats"), "Monthly")
  await dialog.getByLabel("Every how many months").fill("3")
  await expect(dialog.getByText("Next: today")).toBeVisible()
  await save.click()
  const service = list.getByRole("listitem").filter({ hasText: "Servis" })
  await expect(service).toContainText("Every 3 months on day 26")
  // Yang jatuh hari ini langsung dibuat, lalu menunggu tiga bulan.
  await expect(service).toContainText("Next: Mar 26, 2027")

  // Berhenti tidak membuang templatenya, dan bisa diurungkan.
  await dialog
    .getByRole("button", { name: "Stop repeating Pajak motor" })
    .click()
  await expect(list.getByRole("listitem")).toHaveCount(1)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(list.getByRole("listitem")).toHaveCount(2)
  await dialog
    .getByRole("button", { name: "Edit schedule of Pajak motor" })
    .click()
  await expect(dialog.getByLabel("Starting")).toHaveValue("2027-01-05")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await page.keyboard.press("Escape")

  await expect(cell(page, "Date", "Servis motor")).toHaveText("Dec 26, 2026")
  await expect(
    page.getByRole("link", { name: "Open Pajak motor" })
  ).toHaveCount(0)
  await expectSaved(page)
  await page.clock.setFixedTime(new Date("2027-01-06T10:00"))
  await page.reload()
  await expect(cell(page, "Date", "Pajak motor")).toHaveText("Jan 5, 2027")
  await expect(
    page.getByRole("link", { name: "Open Servis motor" })
  ).toHaveCount(1)
})

test("pengingat muncul di sidebar sampai selesai", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Tagihan")
  await addColumn(page, "Date", "Tenggat")
  await addRow(page, "Listrik")
  await addRow(page, "Air")
  const day = (offset: number) => {
    const date = new Date(Date.now() + offset * 24 * 3600 * 1000)
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-")
  }
  const setDate = async (row: string, value: string) => {
    await cell(page, "Tenggat", row).dblclick()
    await page.locator("input[type=date]").first().fill(value)
    await page.keyboard.press("Enter")
    await expect(page.locator("input[type=date]")).toHaveCount(0)
  }
  await setDate("Listrik", day(-1))
  await setDate("Air", day(1))

  await openColumnMenu(page, "Tenggat", "Edit column")
  await pickOption(page.getByLabel("Remind"), "On the day")
  await pickOption(page.getByLabel("Except when"), "Status: Done")
  const bell = page.getByRole("button", { name: /^Reminders/ })
  await expect(bell).toHaveText("Reminders1")
  await pickOption(page.getByLabel("Remind"), "1 day before")
  await expect(bell).toHaveText("Reminders2")
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Remind")).toHaveCount(0)
  await bell.click()
  const links = (group: string) =>
    page.getByRole("region", { name: group }).getByRole("link")
  await expect(links("Overdue")).toHaveText([/^Listrik/])
  await expect(links("Upcoming")).toHaveText([/^Air/])
  await expect(links("Today")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(links("Overdue")).toHaveCount(0)

  // Yang selesai tidak lagi diingatkan; yang sudah dilihat juga tidak.
  await setStatus(page, "Listrik", "Done")
  await expect(bell).toHaveText("Reminders1")
  await expectSaved(page)
  await page.reload()
  await bell.click()
  await page.getByRole("button", { name: "Stop reminding about Air" }).click()
  await expect(page.getByText("No reminders right now")).toBeVisible()
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await page.reload()
  await expect(cell(page, "Status", "Air")).toBeVisible()
  await expect(bell).toHaveText("Reminders")

  // Mengganti tanggalnya mengingatkan lagi, dan daftarnya membuka barisnya.
  await setDate("Air", day(0))
  await expect(bell).toHaveText("Reminders1")
  await bell.click()
  await page.getByRole("link", { name: /Air/ }).last().click()
  await expect(titleBox(page)).toHaveValue("Air")
})

test("tombol di halaman membuat catatan dan baris", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Ide")
  const home = await createPage(page, "Beranda")
  const insert = async () => {
    await editor(page).locator("p").last().click()
    await page.keyboard.type("/button")
    await page.getByRole("option", { name: /^Button/ }).click()
    await expect(page.getByLabel("Button label")).toBeFocused()
  }
  await insert()
  await page.getByLabel("Button label").fill("Catatan hari ini")
  await pickOption(
    page.getByRole("combobox", { name: "Template" }),
    "Daily journal"
  )
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expectSaved(page)
  await page.reload()

  const button = page.getByRole("button", {
    name: "Catatan hari ini",
    exact: true,
  })
  // Pengaturannya dibuka dengan klik kanan, tanpa ikon di sebelahnya.
  await expect(page.getByRole("button", { name: /^Edit button/ })).toHaveCount(
    0
  )
  await button.click({ button: "right" })
  await expect(page).toHaveURL(home)
  await expect(page.getByLabel("Button label")).toBeFocused()
  await expect(page.getByLabel("Button label")).toHaveValue("Catatan hari ini")
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Button label")).toHaveCount(0)

  await button.click()
  await expect(page).not.toHaveURL(home)
  const note = page.url()
  await expect(titleBox(page)).toHaveValue(
    new RegExp(String(new Date().getFullYear()))
  )
  // Menekannya lagi di hari yang sama membuka halaman yang sama.
  await page.goto(home)
  await button.click()
  await expect(page).toHaveURL(note)

  await page.goto(home)
  await insert()
  // Yang ditutup sebelum diatur masih bisa diatur dengan menekannya.
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Button label")).toHaveCount(0)
  await page.getByRole("button", { name: "New button" }).click()
  await page.getByLabel("Button label").fill("Ide baru")
  await chooseAction(page.getByLabel("When pressed"), "Add a row to a table")
  await pickOption(page.getByRole("combobox", { name: "Table" }), "Ide")
  await page.getByRole("checkbox", { name: "Open the new row" }).check()
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expectSaved(page)
  await page.getByRole("button", { name: "Ide baru", exact: true }).click()
  await expect(page).not.toHaveURL(home)
  await expect(cell(page, "Status", "Untitled")).toBeVisible()
  await openPage(page, "Ide")
  await expect(page.getByText("1 row")).toBeVisible()
})
