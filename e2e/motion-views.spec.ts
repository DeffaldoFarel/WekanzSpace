import { expect, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  cell,
  createTable,
  fill,
  openColumnMenu,
  settled,
  signIn,
  test,
  openOption,
  pickOption,
  trashRow,
} from "./helpers"

/**
 * Nilai `read` di tiap gambar layar, mulai dari sebelum `action`. `read`
 * dijalankan di halamannya.
 */
async function sample(
  page: Page,
  read: () => number | null,
  action: () => Promise<unknown>
) {
  await settled(page)
  await page.evaluate(`{
    const read = ${read.toString()}
    const values = (window.values = [])
    const look = () => {
      const value = read()
      if (value !== null) values.push(Math.round(value * 100) / 100)
      if (window.values === values) requestAnimationFrame(look)
    }
    look()
  }`)
  await action()
  await page.waitForTimeout(500)
  return page.evaluate(() => {
    const { values } = window as unknown as { values: number[] }
    Object.assign(window, { values: null })
    return values
  })
}

/** Nilai sebelum sampai di akhirnya. Yang melompat hanya punya nilai awalnya. */
const steps = (values: number[]) =>
  new Set(values.filter((value) => Math.abs(value - values.at(-1)!) > 0.02))
    .size

const rowTop = (name: string) =>
  `() => document.querySelector('tr:has([aria-label="Move ${name}"], [aria-label="Actions for ${name}"])')?.getBoundingClientRect().y ?? null`
/** Fungsi yang ditulis sebagai teks, supaya bisa memuat namanya. */
const text = (code: string) =>
  ({ toString: () => code }) as unknown as () => number | null

test("baris bergeser saat ditambah, diurutkan, dan dibuang", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Gerak urutan")
  for (const name of ["Cabai", "Apel", "Bayam"]) await addRow(page, name)
  const footer = () =>
    document.querySelector("tr:has([data-new-row])")!.getBoundingClientRect().y
  const added = await sample(page, footer, () => addRow(page, "Durian"))
  expect(steps(added)).toBeGreaterThan(1)

  const sorted = await sample(page, text(rowTop("Cabai")), () =>
    openColumnMenu(page, "Name", "Sort ascending")
  )
  expect(steps(sorted)).toBeGreaterThan(1)
  await page.keyboard.press("Escape")

  const trashed = await sample(page, text(rowTop("Durian")), () =>
    trashRow(page, "Apel")
  )
  expect(steps(trashed)).toBeGreaterThan(1)
  await expect(page.locator("[data-settling]")).toHaveCount(0)
})

test("penanda tab bergeser dan isi tampilannya memudar masuk", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Gerak tampilan")
  await addRow(page, "Satu")
  await addView(page, "Board")
  await addView(page, "List")
  await expect(page.locator("[data-marker]")).toHaveCount(1)
  const back = () => page.getByRole("button", { name: "Table", exact: true })
  const marker = await sample(
    page,
    () =>
      document.querySelector("[data-marker]")?.getBoundingClientRect().x ??
      null,
    () => back().click()
  )
  expect(steps(marker)).toBeGreaterThan(1)
  await page.getByRole("button", { name: "Board", exact: true }).click()
  const faded = await sample(
    page,
    () =>
      Number(
        getComputedStyle(
          document
            .querySelector("[data-views]")!
            .closest(".group\\/table")!
            .querySelector(".arrive")!
        ).opacity
      ),
    () => back().click()
  )
  expect(Math.min(...faded)).toBeLessThan(0.7)
  expect(faded.at(-1)).toBe(1)
})

test("bulan kalender masuk dari arah perpindahannya", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Gerak bulan")
  await addView(page, "Calendar")
  const grid = () =>
    document.querySelector("[data-settle-frame] > div")!.getBoundingClientRect()
      .x
  const next = await sample(page, grid, () =>
    page.getByRole("button", { name: "Next month" }).click()
  )
  expect(steps(next)).toBeGreaterThan(1)
  expect(Math.max(...next)).toBeGreaterThan(next.at(-1)!)
  expect(Math.min(...next)).toBe(next.at(-1))
  const previous = await sample(page, grid, () =>
    page.getByRole("button", { name: "Previous month" }).click()
  )
  expect(steps(previous)).toBeGreaterThan(1)
  expect(Math.max(...previous)).toBe(previous.at(-1))
})

test("centang bergerak hanya saat diubah", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Gerak kecil")
  for (const name of ["Satu", "Dua"]) await addRow(page, name)
  await addColumn(page, "Checkbox", "Lunas")
  await addView(page, "List")
  await page.getByRole("button", { name: "Table", exact: true }).click()
  const mark = () => {
    const found = document.querySelector('[data-slot="checkbox-indicator"]')
    return found ? Number(getComputedStyle(found).opacity) : null
  }
  const checked = await sample(page, mark, () =>
    cell(page, "Lunas", "Satu").click()
  )
  expect(Math.min(...checked)).toBeLessThan(0.7)
  expect(checked.at(-1)).toBe(1)

  // Yang sudah tercentang sejak dimuat langsung terlihat.
  await page.getByRole("button", { name: "List", exact: true }).click()
  const loaded = await sample(page, mark, () =>
    page.getByRole("button", { name: "Table", exact: true }).click()
  )
  expect(loaded.length).toBeGreaterThan(3)
  expect(Math.min(...loaded)).toBe(1)
})

test("mengetik di sel tidak menggerakkan baris, dan gerakan bisa dimatikan", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Gerak tenang")
  for (const name of ["Cabai", "Apel"]) await addRow(page, name)
  await addColumn(page, "Number", "Harga")
  const typed = await sample(page, text(rowTop("Apel")), () =>
    fill(page, "Harga", "Apel", "10")
  )
  expect(steps(typed)).toBe(0)

  await page.emulateMedia({ reducedMotion: "reduce" })
  const sorted = await sample(page, text(rowTop("Cabai")), () =>
    openColumnMenu(page, "Name", "Sort ascending")
  )
  expect(steps(sorted)).toBe(1)
  await page.keyboard.press("Escape")
  await addView(page, "Calendar")
  const grid = () =>
    document.querySelector("[data-settle-frame] > div")!.getBoundingClientRect()
      .x
  const month = await sample(page, grid, () =>
    page.getByRole("button", { name: "Next month" }).click()
  )
  expect(steps(month)).toBe(0)
})

test("grafik dan bilah kemajuan bergerak ke nilai barunya", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Gerak grafik")
  await addColumn(page, "Progress", "Selesai")
  for (const [name, value, status] of [
    ["Satu", "20", "Done"],
    ["Dua", "80", "Not started"],
  ]) {
    await addRow(page, name)
    await fill(page, "Selesai", name, value)
    await cell(page, "Status", name).dblclick()
    await page.getByRole("option", { name: status, exact: true }).click()
  }
  const filled = () =>
    document
      .querySelector('[data-cell][aria-label^="Selesai, Satu"] .glide')
      ?.getBoundingClientRect().width ?? null
  const progress = await sample(page, filled, () =>
    fill(page, "Selesai", "Satu", "70")
  )
  expect(steps(progress)).toBeGreaterThan(1)
  await fill(page, "Selesai", "Satu", "20")

  await page.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: "Chart" }).click()
  const measure = async (name: string) => {
    await pickOption(page.getByLabel("What to measure"), name)
  }
  await openOption(page, "Chart settings")
  const bar = await sample(
    page,
    () =>
      Math.min(
        ...[...document.querySelectorAll("section li .glide:first-child")].map(
          (found) => found.getBoundingClientRect().width
        )
      ),
    () => measure("Selesai")
  )
  expect(steps(bar)).toBeGreaterThan(1)
  await page.getByRole("button", { name: "Pie" }).click()
  const pie = await sample(
    page,
    () =>
      Math.min(
        ...[...document.querySelectorAll("circle.glide")].map((found) =>
          parseFloat(getComputedStyle(found).strokeDasharray)
        )
      ),
    () => measure("Row count")
  )
  expect(steps(pie)).toBeGreaterThan(1)
  await page.getByRole("button", { name: "Line" }).click()
  const line = await sample(
    page,
    () =>
      Math.max(
        ...[...document.querySelectorAll("section circle")].map((found) =>
          parseFloat(getComputedStyle(found).getPropertyValue("cy"))
        )
      ),
    () => measure("Selesai")
  )
  expect(steps(line)).toBeGreaterThan(1)
})
