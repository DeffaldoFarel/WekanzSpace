import { expect, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  addRow,
  cell,
  drag,
  expectSaved,
  makeKey,
  openColumnMenu,
  openPage,
  register,
  test,
} from "./helpers"

test.afterEach(closeAgents)

const headers = (page: Page) =>
  page.locator("thead button[aria-label$=' column']:not([aria-label^='Add'])")

test("kolom nama bisa digeser, dan kolom lain di kirinya", async ({ page }) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  await ask("create_table", {
    title: "Tugas",
    columns: [
      { name: "Selesai", type: "checkbox" },
      { name: "Biaya", type: "number" },
      { name: "Jenis", type: "select", options: ["Rumah", "Kantor"] },
    ],
  })
  await ask("add_rows", {
    table: "Tugas",
    rows: [
      { Name: "Cat dinding", Biaya: 20, Jenis: "Rumah" },
      { Name: "Laporan", Biaya: 5, Jenis: "Kantor" },
    ],
  })
  await ask("set_view", {
    table: "Tugas",
    view: "Table",
    sub_items: "auto",
  })
  await page.reload()
  await openPage(page, "Tugas")
  await expect(headers(page)).toHaveText(["Name", "Selesai", "Biaya", "Jenis"])

  await openColumnMenu(page, "Name", "Move right")
  await expect(headers(page)).toHaveText(["Selesai", "Name", "Biaya", "Jenis"])
  await openColumnMenu(page, "Biaya", "Move left")
  await expect(headers(page)).toHaveText(["Selesai", "Biaya", "Name", "Jenis"])
  await expectSaved(page)
  await page.reload()
  await expect(headers(page)).toHaveText(["Selesai", "Biaya", "Name", "Jenis"])

  // Pegangan barisnya tetap di tepi kiri tabel, dan barisnya bisa dipindah.
  const rows = page.locator("tbody tr[data-row]")
  await rows.last().hover()
  const grip = page.getByRole("button", { name: "Move Laporan" })
  const edge = (await cell(page, "Selesai", "Laporan").boundingBox())!.x
  expect((await grip.boundingBox())!.x).toBeLessThan(edge)
  await drag(page, grip, rows.first(), 0.1)
  await expect(rows.first()).toContainText("Laporan")

  // Baris dan sub-item baru tetap langsung menunggu namanya.
  await addRow(page, "Belanja")
  await cell(page, "Name", "Belanja").hover()
  await page.getByRole("button", { name: "Add sub-item to Belanja" }).click()
  await expect(page.locator('input[aria-label^="Name, "]')).toBeFocused()
  await page.keyboard.type("Beras")
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("button", { name: "Sub-items of Belanja" })
  ).toHaveAttribute("aria-expanded", "true")

  // Judul kelompok mulai dari kiri dan tidak terpotong kolom yang sempit.
  await openColumnMenu(page, "Jenis", "Group by this column")
  const group = page.getByRole("button", { name: "Rumah, 1 row" })
  const box = (await group.boundingBox())!
  expect(Math.abs(box.x - edge)).toBeLessThan(12)
  expect(box.width).toBeGreaterThan(300)
  // Hitungan di kirinya tetap punya tempat.
  await openColumnMenu(page, "Biaya", "Calculate")
  await page.getByRole("button", { name: "Sum", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Biaya in Rumah: Sum 20")).toBeVisible()
  expect(
    await group
      .getByText("Rumah")
      .evaluate((tag) => tag.scrollWidth <= tag.clientWidth)
  ).toBe(true)

  // Dibekukan bersama kolom di kirinya.
  await openColumnMenu(page, "Biaya", "Freeze up to here")
  await expect(
    page.locator("tr[data-row] td.sticky[data-column]").first()
  ).toBeVisible()
  await expect(
    cell(page, "Name", "Laporan").locator("xpath=ancestor::td")
  ).not.toHaveClass(/sticky/)
  await page.mouse.move(700, 600)
  // Agen menaruh kolom paling kiri dengan cara yang sama.
  await ask("update_table", {
    table: "Tugas",
    change: [{ column: "Name", after: "" }],
  })
  await expect(headers(page)).toHaveText(["Name", "Selesai", "Biaya", "Jenis"])
})
