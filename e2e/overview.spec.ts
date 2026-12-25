import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  fill,
  nameTable,
  panel,
  sidebar,
  titleBox,
  signIn,
  test,
} from "./helpers"

const pad = (n: number) => String(n).padStart(2, "0")
const now = new Date()
/** Tanggal di bulan ini, supaya selalu terlihat di linimasa. */
const day = (date: number) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(date)}`

async function setDate(page: Page, row: string, value: string) {
  await cell(page, "Date", row).dblclick()
  await page.locator("input[type=date]").first().fill(value)
  await page.keyboard.press("Enter")
  await expect(page.locator("input[type=date]")).toHaveCount(0)
}
const setStatus = async (page: Page, row: string, name: string) => {
  await cell(page, "Status", row).dblclick()
  await page.getByRole("option", { name, exact: true }).click()
}

/** Tabel Belanja dengan status, tanggal, dan harga. */
async function shopping(page: Page) {
  await signIn(page)
  const url = await createTable(page, "Belanja")
  await addColumn(page, "Number", "Harga")
  for (const [name, price, status] of [
    ["Beras", "60", "Done"],
    ["Telur", "30", "Done"],
    ["Kopi", "10", "Not started"],
  ]) {
    await addRow(page, name)
    await fill(page, "Harga", name, price)
    await setStatus(page, name, status)
  }
  await setDate(page, "Beras", day(10))
  await setDate(page, "Telur", day(12))
  await expectSaved(page)
  return url
}

const configure = (page: Page) =>
  page.getByRole("button", { name: "Edit chart" })

test("linimasa: geser, panjangkan, dan pasang tanggal", async ({ page }) => {
  await shopping(page)
  await page.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "Timeline" }).click()
  await page.getByRole("button", { name: "Month", exact: true }).click()

  const bar = page.locator('[data-bar="Beras"]')
  await expect(bar).toBeVisible()
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const width = (await bar.boundingBox())!.width
  const dragBy = async (target: typeof bar, count: number) => {
    const box = (await target.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 10, y)
    await page.mouse.move(x + width * count, y, { steps: 5 })
    await page.mouse.up()
    // Klik tepat setelah menarik diabaikan, supaya barisnya tidak terbuka.
    await page.waitForTimeout(150)
  }
  await dragBy(bar.locator('[data-edge="end"]'), 3)
  await expect(bar.getByRole("link")).toHaveAccessibleName(
    /^Beras, [A-Z][a-z]{2} 10\D+13, \d{4}$/
  )
  await dragBy(bar, 2)
  await expect(bar.getByRole("link")).toHaveAccessibleName(
    /^Beras, [A-Z][a-z]{2} 12\D+15, /
  )
  await dragBy(bar.locator('[data-edge="start"]'), 9)
  await expect(bar.getByRole("link")).toHaveAccessibleName(
    /^Beras, [A-Z][a-z]{2} 15, /
  )

  // Baris tanpa tanggal dipasang dengan klik di harinya.
  const empty = page.getByRole("button", { name: "Set a date for Kopi" })
  const box = (await empty.boundingBox())!
  await empty.click({
    position: { x: (box.width / days) * 4.5, y: box.height / 2 },
  })
  await expect(
    page.locator('[data-bar="Kopi"]').getByRole("link")
  ).toHaveAccessibleName(/^Kopi, [A-Z][a-z]{2} 5, /)

  // Yang di luar layar bisa dituju, dan baris baru masuk ke linimasa.
  await page.getByRole("button", { name: "Next period" }).click()
  await page.getByRole("button", { name: "Show Telur on the timeline" }).click()
  await expect(page.locator('[data-bar="Telur"]')).toBeVisible()
  await page.getByRole("button", { name: "Add row to timeline" }).click()
  await page.keyboard.type("Gula")
  await page.keyboard.press("Enter")
  await expect(page.locator('[data-bar="Gula"]')).toBeVisible()
  await expectSaved(page)

  await page.reload()
  await expect(
    page.getByRole("button", { name: "Month", exact: true })
  ).toHaveAttribute("aria-pressed", "true")
  await expect(bar.getByRole("link")).toHaveAccessibleName(
    /^Beras, [A-Z][a-z]{2} 15, /
  )
  await bar.getByRole("link").click()
  await expect(titleBox(panel(page))).toHaveValue("Beras")
})

test("grafik mengikuti isi dan pengaturannya", async ({ page }) => {
  await shopping(page)
  await page.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "Chart" }).click()
  const chart = page.getByRole("region", { name: "Row count by Status" })
  await expect(chart.getByRole("listitem")).toHaveText([
    "Not started1",
    "Done2",
  ])

  await configure(page).click()
  await page.getByLabel("What to measure").selectOption({ label: "Harga" })
  const total = page.getByRole("region", { name: "Sum Harga by Status" })
  await expect(total.getByRole("listitem")).toHaveText([
    "Not started10",
    "Done90",
  ])
  await page.getByRole("button", { name: "Pie" }).click()
  await expect(total.getByRole("listitem")).toHaveText([
    "Not started1010%",
    "Done9090%",
  ])
  await page.getByRole("button", { name: "Line" }).click()
  await page.getByLabel("Group by").selectOption({ label: "Date" })
  await page.getByLabel("By", { exact: true }).selectOption({ label: "day" })
  await page.keyboard.press("Escape")
  await expect(page.getByText("1 row without Date.")).toBeVisible()

  // Dibaca lewat papan ketik, dan sebagai tabel.
  const plot = page.getByRole("img", { name: /^Sum Harga by day chart/ })
  await plot.focus()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  await expect(page.getByRole("status").filter({ hasText: "60" })).toBeVisible()
  await page.getByRole("button", { name: "Show the numbers" }).click()
  await expect(page.getByRole("row")).toHaveCount(3)

  // Filter tampilan ikut berlaku.
  await configure(page).click()
  await page.getByRole("button", { name: "Number", exact: true }).click()
  await page.getByLabel("Calculation").selectOption({ label: "Average" })
  await page.keyboard.press("Escape")
  const average = page.getByRole("region", { name: "Average Harga" })
  await expect(average).toContainText(/33\.33(?!\d)/)
  await page.getByRole("button", { name: "Search this table" }).click()
  await page.keyboard.type("beras")
  await expect(average).toContainText("60")
  await expectSaved(page)
  await page.reload()
  await expect(average).toContainText(/33\.33(?!\d)/)
})

test("halaman ringkasan menggabungkan grafik dan tabel", async ({ page }) => {
  const table = await shopping(page)
  await page.getByRole("button", { name: "Templates", exact: true }).click()
  await page.getByRole("button", { name: /Dashboard page/ }).click()
  await expect(titleBox(page)).toHaveValue("Dashboard")
  const add = async (what: string) => {
    await page.getByRole("button", { name: "Add card" }).click()
    await page.getByLabel("What to show").selectOption({ label: what })
    await page.getByRole("button", { name: "Add", exact: true }).click()
  }
  const cards = editor(page).locator("ul.grid > li")
  await add("New bar chart")
  await add("New number")
  await add("View “Table”")
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(1)).toContainText("Row count")
  await expect(cards.nth(1)).toContainText("3")
  // Kartu grafik berdampingan, sedangkan tabelnya selebar halaman.
  const [a, b, c] = await Promise.all(
    [0, 1, 2].map(async (i) => (await cards.nth(i).boundingBox())!)
  )
  expect(a.y).toBe(b.y)
  expect(c.width).toBeGreaterThan(a.width * 1.8)

  // Isi tabel di kartunya bisa diubah, dan grafiknya langsung mengikuti.
  await setStatus(page, "Kopi", "Done")
  await expect(cards.nth(0).getByRole("listitem")).toHaveText(["Done3"])

  await page.getByRole("button", { name: "Card 2 menu" }).click()
  await page.getByRole("menuitem", { name: "Move earlier" }).click()
  await expect(cards.nth(0).locator("h3")).toHaveText("Row count")
  await expectSaved(page)
  await page.reload()
  await expect(cards.nth(0).locator("h3")).toHaveText("Row count")
  await expect(cards.nth(0).getByRole("link")).toHaveText("Belanja")

  // Grafik yang diberi nama sendiri menampilkan namanya di kartunya.
  await page.goto(table)
  await page.getByRole("button", { name: "Number", exact: true }).click()
  await page.getByRole("button", { name: "Number", exact: true }).click()
  await page.getByLabel("View name").fill("Jumlah belanja")
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await sidebar(page).getByRole("link", { name: "Dashboard" }).click()
  await expect(cards.nth(0).getByRole("link")).toHaveText(
    "Belanja · Jumlah belanja"
  )

  // Tampilan yang dihapus dari tabelnya tidak merusak ringkasan.
  await page.goto(table)
  // Tampilan ini yang terakhir dibuka, jadi sekali klik membuka pengaturannya.
  await page.getByRole("button", { name: "Jumlah belanja" }).click()
  await page.getByRole("button", { name: "Delete view" }).click()
  await expectSaved(page)
  await sidebar(page).getByRole("link", { name: "Dashboard" }).click()
  await expect(cards.nth(0)).toContainText("This view was deleted")
  await page.getByRole("button", { name: "Card 1 menu" }).click()
  await page.getByRole("menuitem", { name: "Remove card" }).click()
  await expect(cards).toHaveCount(2)
})

test("blok ringkasan ikut saat halamannya diduplikat", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Proyek")
  await editor(page).locator("p").last().click()
  await page.keyboard.type("/table view")
  await page.getByRole("option", { name: /^Table view/ }).click()
  await nameTable(page, "Tugas")
  await expect(page.getByRole("region", { name: "Table Tugas" })).toContainText(
    "0 rows"
  )
  await editor(page).locator("p").last().click()
  // Editor memasang kursornya sesaat setelah diklik.
  await page.waitForTimeout(150)
  await page.keyboard.type("/dashboard")
  await page.getByRole("option", { name: /^Dashboard/ }).click()
  await page.getByRole("button", { name: "Add card" }).click()
  await page.getByLabel("What to show").selectOption({ label: "New number" })
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expectSaved(page)
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await expect(titleBox(page)).toHaveValue("Proyek (copy)")

  // Baris baru di salinannya hanya dihitung di salinannya.
  const number = page.getByRole("region", { name: "Row count" })
  await expect(number).toContainText("0")
  await page.getByRole("button", { name: "New row" }).click()
  await expect(number).toContainText("1")
  await expectSaved(page)
  await sidebar(page).getByRole("link", { name: "Proyek", exact: true }).click()
  await expect(titleBox(page)).toHaveValue("Proyek")
  await expect(number).toContainText("0")
})
