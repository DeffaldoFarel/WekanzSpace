import { expect, test, type Page } from "@playwright/test"
import {
  addRow,
  addView,
  cell,
  createTable,
  drag,
  expectSaved,
  fill,
  panel,
  register,
  titleBox,
} from "./helpers"

// Seluruh bulan dan daftar tanpa tanggal muat di layar, jadi bisa ditarik.
test.use({ viewport: { width: 1280, height: 1200 } })

const now = new Date()
const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
const long = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "long",
  timeZone: "UTC",
})
const day = (page: Page, date: string) =>
  page.getByRole("region", {
    name: long.format(new Date(`${date}T00:00:00Z`)),
    exact: true,
  })
const undated = (page: Page) =>
  page.getByRole("region", { name: "Tanpa Tanggal" })

test("baris dijadwalkan, digeser, dan dilepas tanggalnya", async ({ page }) => {
  await register(page)
  await createTable(page, "Jadwal")
  await addRow(page, "Rapat")
  await fill(page, "Tanggal", "Rapat", `${month}-10`)
  await addRow(page, "Ide")
  await addView(page, "Kalender")
  await expect(day(page, `${month}-10`).getByRole("link")).toHaveText(["Rapat"])
  await expect(undated(page).getByRole("link")).toHaveText(["Ide"])

  await drag(
    page,
    undated(page).getByRole("link", { name: "Ide" }),
    day(page, `${month}-17`)
  )
  await expect(day(page, `${month}-17`).getByRole("link")).toHaveText(["Ide"])
  await drag(
    page,
    page.getByRole("link", { name: "Rapat" }),
    day(page, `${month}-18`)
  )
  await expect(day(page, `${month}-18`).getByRole("link")).toHaveText(["Rapat"])
  await drag(page, page.getByRole("link", { name: "Ide" }), undated(page))
  await expect(undated(page).getByRole("link")).toHaveText(["Ide"])

  await expectSaved(page)
  await page.reload()
  await expect(day(page, `${month}-18`).getByRole("link")).toHaveText(["Rapat"])
  await expect(undated(page).getByRole("link")).toHaveText(["Ide"])
  await page.getByRole("button", { name: "Tabel", exact: true }).click()
  await expect(cell(page, "Tanggal", "Rapat")).toHaveText(/^18 /)
  await expect(cell(page, "Tanggal", "Ide")).toHaveText("")
})

test("menambah di kalender, hari yang penuh, dan pindah bulan", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Acara")
  await addView(page, "Kalender")
  const target = day(page, `${month}-15`)
  await target.hover()
  await target.getByRole("button", { name: "Tambah baris pada" }).click()
  for (const name of ["Satu", "Dua", "Tiga", "Empat", "Lima"]) {
    await target.getByLabel("Tambah baris pada").fill(name)
    await page.keyboard.press("Enter")
    await expect(target.getByLabel("Tambah baris pada")).toHaveValue("")
  }
  await page.keyboard.press("Escape")
  await expect(target.getByRole("link")).toHaveCount(4)
  await target.getByRole("button", { name: "1 lagi" }).click()
  await expect(target.getByRole("link")).toHaveText([
    "Satu",
    "Dua",
    "Tiga",
    "Empat",
    "Lima",
  ])
  await expect(page.locator('[aria-current="date"]')).toHaveCount(1)

  // Bulan yang dibuka tetap sama setelah melihat isi baris.
  const heading = page.getByRole("heading", { level: 2 }).first()
  await page.getByRole("button", { name: "Bulan berikutnya" }).click()
  const next = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 12))
  const nextDay = next.toISOString().slice(0, 10)
  await day(page, nextDay).hover()
  await day(page, nextDay).getByRole("button").click()
  await day(page, nextDay).getByRole("textbox").fill("Nanti")
  await page.keyboard.press("Enter")
  const title = (await heading.textContent())!
  await day(page, nextDay).getByRole("link", { name: "Nanti" }).click()
  await expect(titleBox(panel(page))).toHaveValue("Nanti")
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  await expect(heading).toHaveText(title)
  await page.getByRole("button", { name: "Hari ini" }).click()
  await expect(target.getByRole("link").first()).toHaveText("Satu")

  // "Baru" di kalender memakai tanggal hari ini dan langsung dibuka.
  await page.getByRole("button", { name: "Baru", exact: true }).click()
  await expect(titleBox(panel(page))).toHaveValue("")
  await expect(cell(page, "Tanggal", "Tanpa judul")).not.toHaveText("")
})

test("rentang tampil di setiap harinya dan digeser utuh", async ({ page }) => {
  await register(page)
  await createTable(page, "Cuti")
  await addRow(page, "Liburan")
  await cell(page, "Tanggal", "Liburan").click()
  await page.getByLabel("Tanggal, Liburan", { exact: true }).fill(`${month}-10`)
  await page.getByRole("checkbox", { name: "Sampai tanggal" }).click()
  await page.getByLabel("Tanggal selesai").fill(`${month}-12`)
  await page.getByRole("checkbox", { name: "Dengan jam" }).click()
  await page.getByRole("button", { name: "Simpan" }).click()
  await addView(page, "Kalender")
  const on = (date: string) => day(page, `${month}-${date}`).getByRole("link")
  await expect(on("10")).toHaveText(["09.00Liburan"])
  await expect(on("12")).toHaveText(["Liburan"])
  await expect(on("13")).toHaveCount(0)

  // Dipegang di hari kedua, jadi awalnya ikut bergeser sejauh yang sama.
  await drag(page, on("11"), day(page, `${month}-18`))
  await expect(on("10")).toHaveCount(0)
  await expect(on("17")).toHaveText(["09.00Liburan"])
  await expect(on("19")).toHaveText(["Liburan"])
  await expectSaved(page)
  await page.reload()
  await expect(on("19")).toHaveText(["Liburan"])
  await drag(page, on("19"), undated(page))
  await expect(undated(page).getByRole("link")).toHaveText(["Liburan"])
})
