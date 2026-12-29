import { devices, expect, type Locator, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createPage,
  createTable,
  editor,
  expectSaved,
  fill,
  insertTable,
  openOption,
  paste,
  register,
  test,
} from "./helpers"

const { userAgent, hasTouch, isMobile } = devices["Pixel 7"]
// Disiapkan di layar lebar, lalu dibuka selebar ponsel.
test.use({
  userAgent,
  hasTouch,
  isMobile,
  viewport: { width: 1280, height: 780 },
})

async function onPhone(page: Page) {
  await expectSaved(page)
  await page.setViewportSize({ width: 390, height: 780 })
  await page.reload()
}

const LONG = "Beras merah organik dari Cianjur"

/** Tabel 30 baris dengan kolom yang tidak muat di layar ponsel. */
async function fillTable(page: Page) {
  await addColumn(page, "Number", "Harga")
  await addRow(page, "x")
  await cell(page, "Name", "x").focus()
  const lines = Array.from(
    { length: 30 },
    (_, i) => `${i ? `Barang ${i + 1}` : LONG}\t\t\t${i + 1}`
  )
  await paste(page, lines.join("\n"))
  await expect(page.getByText(/^Pasted/)).toBeVisible()
}

/** Menggulir halamannya, bukan tabelnya. */
const scrollPage = (page: Page, top: number) =>
  page.locator("table").evaluate((table, top) => {
    let el: HTMLElement | null = table.parentElement
    while (el && !(el.scrollHeight > el.clientHeight + 100))
      el = el.parentElement
    el!.scrollTop = top
  }, top)

test("nama kolom dan nama baris tetap terlihat saat digulir", async ({
  page,
}) => {
  await register(page)
  await createTable(page, "Belanja")
  await fillTable(page)
  await onPhone(page)

  // Nama yang panjang tidak dipotong.
  const name = cell(page, "Name", LONG)
  await expect(name).toBeVisible()
  const cut = await name
    .locator("span")
    .last()
    .evaluate((e) => e.scrollHeight > e.clientHeight + 1)
  expect(cut).toBe(false)

  const head = page.locator("thead")
  await scrollPage(page, 500)
  await expect
    .poll(async () => Math.round((await head.boundingBox())!.y))
    .toBe(44)
  // Benar-benar di atas barisnya, dan masih bisa ditekan.
  await head.getByRole("button", { name: "Status" }).first().tap()
  await expect(
    page.getByRole("button", { name: "Sort ascending" })
  ).toBeVisible()
  await page.keyboard.press("Escape")

  // Di ujung tabel ia berhenti di baris terakhirnya.
  await scrollPage(page, 99_999)
  const table = (await page.locator("table").boundingBox())!
  const box = (await head.boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(table.y + table.height + 1)

  await scrollPage(page, 0)
  const before = (await name.boundingBox())!.x
  await page.locator("[data-tables]").evaluate((e) => (e.scrollLeft = 200))
  await expect
    .poll(async () =>
      Math.round((await head.getByText("Harga").boundingBox())!.x)
    )
    .toBeLessThan(330)
  expect((await name.boundingBox())!.x).toBeCloseTo(before, 0)
})

test("tombol Kembali menutup yang terbuka, bukan pindah halaman", async ({
  page,
}) => {
  await register(page)
  await createPage(page, "Rumah", "Isi")
  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  await onPhone(page)
  const url = page.url()
  const back = async () => {
    await page.evaluate(() => history.back())
  }

  const templates = page.getByRole("button", {
    name: "Templates",
    exact: true,
  })
  await page.getByRole("button", { name: "Open sidebar" }).tap()
  await expect(templates).toBeVisible()
  await back()
  await expect(templates).toBeHidden()
  expect(page.url()).toBe(url)

  // CloseWatcher, yang dipakai Chrome di Android; di sini dipicu Escape.
  await page.getByRole("button", { name: "Open sidebar" }).tap()
  await expect(templates).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(templates).toBeHidden()

  // Pilihan di dalam dialog ditutup lebih dulu, lalu dialognya.
  await openOption(page, "Find and replace")
  const dialog = page.getByRole("dialog", { name: "Find and replace" })
  await dialog.getByRole("combobox").tap()
  const list = page.getByRole("listbox")
  await expect(list).toBeVisible()
  await back()
  await expect(list).toBeHidden()
  await expect(dialog).toBeVisible()
  await back()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(url)

  await page.getByRole("button", { name: "Page menu" }).tap()
  await expect(page.getByRole("menu")).toBeVisible()
  await back()
  await expect(page.getByRole("menu")).toBeHidden()
  await expect(page).toHaveURL(url)

  // Aplikasi Android bertanya dulu, dan hanya pindah bila tidak dijawab.
  const askPage = () =>
    page.evaluate(
      () => !dispatchEvent(new Event("appback", { cancelable: true }))
    )
  await page.getByRole("button", { name: "Page menu" }).tap()
  await expect(page.getByRole("menu")).toBeVisible()
  expect(await askPage()).toBe(true)
  await expect(page.getByRole("menu")).toBeHidden()
  await expect.poll(askPage).toBe(false)
  await expect(page).toHaveURL(url)

  // Tanpa yang terbuka, Kembali tetap pindah halaman.
  await back()
  await expect(page).not.toHaveURL(url)
})

test("pilihan di menu yang membuka halaman tetap bekerja", async ({ page }) => {
  await register(page)
  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  await onPhone(page)
  const url = page.url()
  await page.getByRole("button", { name: "Move Beras" }).tap()
  // Panel samping tidak ada di ponsel.
  await expect(
    page.getByRole("menuitem", { name: "Open in side peek" })
  ).toHaveCount(0)
  await page.getByRole("menuitem", { name: "Open as full page" }).tap()
  await expect(page).not.toHaveURL(url)
  await page.goBack()
  await expect(page).toHaveURL(url)
})

test("tabel di tengah tulisan memakai dua baris kepala", async ({ page }) => {
  await register(page)
  await createPage(page, "Rumah", "Pengantar")
  const home = page.url()
  await insertTable(page, "Belanja")
  await fillTable(page)
  await page.goto(home)
  await onPhone(page)
  const tools = editor(page).getByRole("region", {
    name: "Table Belanja",
  })
  const options = tools.getByRole("button", { name: "Options", exact: true })
  const add = tools.getByRole("button", { name: "New", exact: true })
  await expect(add).toBeVisible()
  const [a, b] = [(await options.boundingBox())!, (await add.boundingBox())!]
  expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2)).toBeLessThan(3)
  await expect(tools.getByRole("button", { name: "Filter" })).toBeHidden()

  await scrollPage(page, 500)
  await expect
    .poll(async () =>
      Math.round((await tools.locator("thead").boundingBox())!.y)
    )
    .toBe(44)
})

test("filter dan urutan di ponsel hanya ada di Options", async ({ page }) => {
  await register(page)
  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  const filter = page.getByRole("button", { name: "Filter", exact: true })
  const sort = page.getByRole("button", { name: "Sort", exact: true })
  await expect(filter).toBeVisible()
  await expect(sort).toBeVisible()
  await onPhone(page)
  await expect(filter).toBeHidden()
  await expect(sort).toBeHidden()
  await page.getByRole("button", { name: "Options", exact: true }).tap()
  const options = page.getByRole("dialog", { name: "Options" })
  await expect(options.getByRole("button", { name: /^Filter/ })).toBeVisible()
  await expect(options.getByRole("button", { name: /^Sort/ })).toBeVisible()
})

test("tampilan tabel dipilih dari satu daftar", async ({ page }) => {
  await register(page)
  await createPage(page, "Rumah", "Pengantar")
  const home = page.url()
  await insertTable(page, "Belanja")
  await addRow(page, "Beras")
  for (const type of ["Board", "List", "Gallery"] as const)
    await addView(page, type)
  // Di layar lebar tetap berderet.
  const views = page.getByRole("group", { name: "Views" })
  await expect(views.getByRole("button", { name: "Board" })).toBeVisible()
  await onPhone(page)

  const picker = page.getByRole("button", { name: /^View: / })
  await expect(picker).toHaveAccessibleName("View: Gallery")
  await expect(views).toBeHidden()
  const alone = (await picker.boundingBox())!
  expect(alone.x + alone.width).toBeLessThanOrEqual(390)

  // Di tengah tulisan, sebaris dengan toolbarnya.
  await page.goto(home)
  await expect(picker).toHaveAccessibleName("View: Table")
  const add = page.getByRole("button", { name: "New", exact: true })
  const [a, b] = [(await picker.boundingBox())!, (await add.boundingBox())!]
  // Tombolnya hanya ikon.
  expect(b.width).toBeLessThanOrEqual(40)
  expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2)).toBeLessThan(3)
  expect(b.x + b.width).toBeLessThanOrEqual(390)

  await picker.tap()
  await views.getByRole("button", { name: "List" }).tap()
  await expect(views).toBeHidden()
  await expect(picker).toHaveAccessibleName("View: List")

  // Pengaturannya terbuka di menu yang sama, dan bisa kembali ke daftar.
  await picker.tap()
  await page.getByRole("button", { name: "View settings" }).tap()
  await page.getByRole("textbox", { name: "View name" }).fill("Ringkas")
  await page.getByRole("button", { name: "Back to views" }).tap()
  await views.getByRole("button", { name: "Ringkas" }).tap()
  await expect(picker).toHaveAccessibleName("View: Ringkas")

  await picker.tap()
  await page.getByRole("button", { name: "View settings" }).tap()
  await page.getByRole("button", { name: "Move up" }).tap()
  await picker.tap()
  await expect(views.getByRole("button").nth(1)).toHaveText("Ringkas")

  await page.getByRole("button", { name: "Add view" }).tap()
  await page.getByRole("button", { name: "Chart" }).tap()
  await expect(picker).toHaveAccessibleName("View: Chart")

  // Yang dihapus hilang dari daftarnya, dan menunya tetap terbuka.
  await picker.tap()
  await page.getByRole("button", { name: "View settings" }).tap()
  await page.getByRole("button", { name: "Delete view" }).tap()
  await expect(views.getByRole("button")).toHaveCount(4)
  await expect(views.getByRole("button", { name: "Chart" })).toHaveCount(0)
})

test("menu menjadi lembar dari bawah layar", async ({ page }) => {
  await register(page)
  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  await addView(page, "Board")
  const options = page.getByRole("button", { name: "Options", exact: true })
  const panel = page.getByRole("dialog", { name: "Options" })
  // Di layar lebar tetap di dekat tombolnya.
  await options.click()
  expect((await panel.boundingBox())!.width).toBeLessThan(400)
  await page.keyboard.press("Escape")
  await onPhone(page)

  const isSheet = (menu: Locator) =>
    expect(async () => {
      const box = (await menu.boundingBox())!
      expect(Math.round(box.x)).toBe(0)
      expect(Math.round(box.width)).toBe(390)
      expect(Math.round(box.y + box.height)).toBe(780)
      expect(box.y).toBeGreaterThan(80)
    }).toPass()

  await options.tap()
  await isSheet(panel)
  // Mengetuk halaman di belakangnya hanya menutup lembarnya.
  await page.touchscreen.tap(200, 20)
  await expect(panel).toBeHidden()

  // Ditarik sedikit kembali ke tempatnya, ditarik jauh menutup.
  await options.tap()
  await isSheet(panel)
  const pull = async (distance: number) => {
    const y = (await panel.boundingBox())!.y + 12
    await page.mouse.move(195, y)
    await page.mouse.down()
    await page.mouse.move(195, y + distance, { steps: 5 })
    await page.mouse.up()
  }
  await pull(40)
  await isSheet(panel)
  await pull(200)
  await expect(panel).toBeHidden()

  // Pilihan di dalam lembar terbuka di atasnya, lalu lembarnya masih ada.
  await page.getByRole("button", { name: /^View: / }).tap()
  await page.getByRole("button", { name: "View settings" }).tap()
  await page.getByRole("combobox").tap()
  const list = page.locator('[data-slot="select-content"]')
  await isSheet(list)
  await list.getByRole("option").first().tap()
  await expect(list).toBeHidden()
  await expect(page.getByRole("textbox", { name: "View name" })).toBeVisible()
  await page.touchscreen.tap(200, 20)

  await page.getByRole("button", { name: "Page menu" }).tap()
  const menu = page.getByRole("menu")
  await isSheet(menu)
  await page.touchscreen.tap(200, 20)
  await expect(menu).toBeHidden()
})

test("blok tab tetap sebaris dan bisa digulir", async ({ page }) => {
  await register(page)
  await createPage(page, "Rumah", "Pengantar")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/tabs")
  await page.getByRole("option", { name: /^Tabs/ }).first().click()
  const tabs = editor(page).getByRole("tab")
  await expect(tabs).toHaveCount(2)
  const add = editor(page).getByRole("button", { name: "Add tab" })
  for (let n = 3; n <= 7; n++) {
    await add.click()
    await page.keyboard.press("Enter")
    await expect(tabs).toHaveCount(n)
  }
  await onPhone(page)

  const line = async () => {
    const boxes = await tabs.evaluateAll((all) =>
      all.map((e) => e.getBoundingClientRect().y)
    )
    return new Set(boxes.map(Math.round)).size
  }
  await expect(tabs).toHaveCount(7)
  expect(await line()).toBe(1)
  // Tombol tambahnya tidak ikut tergulir keluar.
  await expect(add).toBeInViewport({ ratio: 1 })

  // Yang baru dibawa masuk ke layar, tanpa menggulir halamannya.
  await add.tap()
  await page.keyboard.type("Paling baru")
  await page.keyboard.press("Enter")
  const fresh = tabs.filter({ hasText: "Paling baru" })
  await expect(fresh).toBeInViewport({ ratio: 1 })
  expect(await line()).toBe(1)
  const box = (await fresh.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(
    (await add.boundingBox())!.x + 1
  )
})

test("linimasa dibuka di hari ini", async ({ page }) => {
  await register(page)
  await createTable(page, "Jadwal")
  await addRow(page, "Servis")
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  await fill(
    page,
    "Date",
    "Servis",
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  )
  await addView(page, "Timeline")
  await onPhone(page)
  const bar = page.locator("[data-timeline-row] a, [data-timeline-row] button")
  await expect(async () => {
    const boxes = await bar.evaluateAll((all) =>
      all.map((e) => e.getBoundingClientRect().x)
    )
    expect(boxes.some((x) => x > 130 && x < 380)).toBe(true)
  }).toPass()
})

test("bisa dipasang sebagai aplikasi", async ({ page, request }) => {
  await page.goto("/login")
  const href = await page.locator('link[rel="manifest"]').getAttribute("href")
  const manifest = await (await request.get(href!)).json()
  expect(manifest.display).toBe("standalone")
  for (const { src } of manifest.icons) {
    const icon = await request.get(src)
    expect(icon.headers()["content-type"]).toBe("image/png")
  }
})
