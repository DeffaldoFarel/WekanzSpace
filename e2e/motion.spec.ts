import { expect, type Locator, type Page } from "@playwright/test"
import {
  addColumn,
  addRow,
  addView,
  createPage,
  createTable,
  drag,
  openOption,
  pickOption,
  panel,
  sidebar,
  signIn,
  test,
  titleBox,
} from "./helpers"

const card = (page: Page, name: string) =>
  page.locator("li[data-settle]").filter({ hasText: name })
const row = (page: Page, name: string) =>
  page.locator("tr[data-row]").filter({
    has: page.getByRole("button", { name: `Move ${name}` }),
  })

type Frame = { x: number; y: number; height: number }

/** Catat letak `target` di tiap gambar layar selama `action` dan sesudahnya. */
async function record(target: Locator, action: () => Promise<unknown>) {
  const handle = await target.elementHandle()
  const key = await handle!.evaluate((element) => {
    const { settle, row } = (element as HTMLElement).dataset
    const id = settle || row
    const selector = id ? `[data-settle="${id}"], [data-row="${id}"]` : null
    const frames: Frame[] = []
    const look = () => {
      // Kartunya bisa dibuat ulang di kelompok lain.
      const now = selector ? document.querySelector(selector) : element
      if (now?.isConnected) {
        const { x, y, height } = now.getBoundingClientRect()
        frames.push({ x, y, height })
      }
      if (frames.length < 2000) requestAnimationFrame(look)
    }
    look()
    Object.assign(window, { frames })
    return id
  })
  await action()
  await target.page().waitForTimeout(500)
  const frames = await target
    .page()
    .evaluate(() => (window as unknown as { frames: Frame[] }).frames)
  expect(frames.length, `rekaman ${key}`).toBeGreaterThan(5)
  return frames
}

/**
 * Letak sebelum sampai di akhirnya. Yang melompat hanya punya letak awalnya;
 * saat komputernya sibuk, yang bergerak pun hanya sempat tergambar beberapa kali.
 */
function between(values: number[]) {
  const end = values.at(-1)!
  return new Set(
    values.map(Math.round).filter((value) => Math.abs(value - end) > 1)
  ).size
}

test("panel baris meluncur keluar, dan langsung lenyap bila halamannya berganti", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Gerak panel")
  await addRow(page, "Satu")
  await page.getByRole("link", { name: "Open Satu" }).click()
  await expect(panel(page)).toBeVisible()
  await page.waitForTimeout(300)
  const frames = await record(panel(page), () =>
    panel(page).getByRole("button", { name: "Close panel" }).click()
  )
  expect(new Set(frames.map(({ x }) => Math.round(x))).size).toBeGreaterThan(3)
  await expect(page.locator("aside[aria-label='Opened row']")).toHaveCount(0)

  await page.getByRole("link", { name: "Open Satu" }).click()
  await expect(panel(page)).toBeVisible()
  const both = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let most = 0
        const observer = new MutationObserver(() => {
          most = Math.max(
            most,
            document.querySelectorAll('[aria-label="Page title"]').length
          )
        })
        observer.observe(document.body, { childList: true, subtree: true })
        setTimeout(() => resolve(most), 1200)
      })
  )
  await panel(page).getByRole("link", { name: "Open as full page" }).click()
  await expect(page.locator("aside[aria-label='Opened row']")).toHaveCount(0)
  expect(await both).toBeLessThanOrEqual(2)
})

test("panel yang ditinggalkan tidak ikut ke halaman berikutnya", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Tujuan")
  await createTable(page, "Gerak pindah")
  await addRow(page, "Satu")
  await page.getByRole("link", { name: "Open Satu" }).click()
  await expect(panel(page)).toBeVisible()
  const stayed = page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        let stayed = false
        const observer = new MutationObserver(() => {
          const titles = [
            ...document.querySelectorAll<HTMLTextAreaElement>(
              '[aria-label="Page title"]'
            ),
          ]
          stayed ||=
            titles.some(({ value }) => value === "Tujuan") &&
            document.querySelector("aside[aria-label='Opened row']") !== null
        })
        observer.observe(document.body, { childList: true, subtree: true })
        setTimeout(() => resolve(stayed), 2000)
      })
  )
  await sidebar(page).getByRole("link", { name: "Tujuan" }).click()
  await expect(titleBox(page)).toHaveValue("Tujuan")
  expect(await stayed).toBe(false)
})

test("kartu yang dilepas meluncur dari kursor, dan yang lain memberi ruang", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Gerak papan")
  for (const name of ["Satu", "Dua", "Tiga"]) await addRow(page, name)
  await addView(page, "Board")
  await expect(card(page, "Tiga")).toBeVisible()

  const lifted = await record(card(page, "Tiga"), () =>
    drag(page, card(page, "Tiga"), card(page, "Satu"), 0.2)
  )
  expect(between(lifted.map(({ y }) => y))).toBeGreaterThan(1)
  const pushed = await record(card(page, "Satu"), () =>
    drag(page, card(page, "Dua"), card(page, "Satu"), 0.2)
  )
  expect(between(pushed.map(({ y }) => y))).toBeGreaterThan(1)

  // Ke kelompok lain: unsurnya baru, tetapi tetap berangkat dari kursornya.
  const across = await record(card(page, "Satu"), () =>
    drag(
      page,
      card(page, "Satu"),
      page.getByRole("region", { name: "Done", exact: true }),
      0.8
    )
  )
  expect(between(across.map(({ x }) => x))).toBeGreaterThan(1)
  await expect(page.locator("[data-settling]")).toHaveCount(0)
})

test("baris dan kolom tabel bergeser ke tempat barunya", async ({ page }) => {
  await signIn(page)
  await createTable(page, "Gerak tabel")
  for (const name of ["Satu", "Dua", "Tiga"]) await addRow(page, name)
  await addColumn(page, "Number", "Harga")
  await row(page, "Tiga").hover()
  const rows = await record(row(page, "Satu"), () =>
    drag(
      page,
      page.getByRole("button", { name: "Move Tiga" }),
      row(page, "Satu"),
      0.2
    )
  )
  expect(between(rows.map(({ y }) => y))).toBeGreaterThan(1)

  const heads = page.locator("th[data-column]")
  const columns = await record(heads.first(), () =>
    drag(
      page,
      page.getByRole("button", { name: "Harga column" }),
      heads.first(),
      0.5
    )
  )
  expect(between(columns.map(({ x }) => x))).toBeGreaterThan(1)
  await expect(page.locator("[data-settling]")).toHaveCount(0)
})

test("sub-halaman membuka dan menutup setinggi isinya", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Induk gerak", "Isi")
  await page
    .getByRole("button", { name: "Add sub-page to Induk gerak" })
    .click()
  const tree = page.getByRole("navigation", { name: "Pages" })
  const collapse = tree.getByRole("button", { name: "Collapse Induk gerak" })
  await expect(collapse).toBeAttached()
  const child = page.locator(".fold").first()
  await expect(child).toBeVisible()
  const closing = await record(child, () => collapse.click({ force: true }))
  expect(new Set(closing.map(({ height }) => height)).size).toBeGreaterThan(3)
  await expect(child).toHaveCount(0)

  await tree
    .getByRole("button", { name: "Expand Induk gerak" })
    .click({ force: true })
  await expect(child).toBeVisible()
  await expect(child).not.toHaveAttribute("data-move", /./)
})

test("tidak ada yang meluncur bila geraknya dikurangi", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await signIn(page)
  await createTable(page, "Tanpa gerak")
  for (const name of ["Satu", "Dua"]) await addRow(page, name)
  const still = await record(row(page, "Satu"), async () => {
    await row(page, "Dua").hover()
    await drag(
      page,
      page.getByRole("button", { name: "Move Dua" }),
      row(page, "Satu"),
      0.2
    )
  })
  expect(between(still.map(({ y }) => y))).toBeLessThanOrEqual(1)

  await page.getByRole("link", { name: "Open Satu" }).click()
  await expect(panel(page)).toBeVisible()
  await panel(page).getByRole("button", { name: "Close panel" }).click()
  await expect(page.locator("aside[aria-label='Opened row']")).toHaveCount(0)
})

test("isi kalender dan kelompok yang dilipat ikut meluncur", async ({
  page,
}) => {
  await signIn(page)
  await createTable(page, "Gerak kalender")
  await addView(page, "Calendar")
  const days = page.locator('section[aria-label*="20"]')
  const add = days.nth(10).getByRole("button", { name: /^Add row on/ })
  await add.click({ force: true })
  await page.keyboard.type("Rapat")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Escape")
  await expect(card(page, "Rapat")).toBeVisible()
  const moved = await record(card(page, "Rapat"), () =>
    drag(page, card(page, "Rapat"), days.nth(12), 0.8)
  )
  expect(between(moved.map(({ x }) => x))).toBeGreaterThan(1)
  await expect(days.nth(12).getByText("Rapat")).toBeVisible()

  await page.getByRole("button", { name: "Table", exact: true }).click()
  await openOption(page, "Group and sub-items")
  await pickOption(page.getByRole("combobox", { name: "Group by" }), "Status")
  await page.keyboard.press("Escape")
  const head = page.getByRole("button", { name: /^No Status, 1 row$/ })
  const below = page.locator("tr", { has: page.locator("[data-new-row]") })
  const folded = await record(below, () => head.click())
  expect(between(folded.map(({ y }) => y))).toBeGreaterThan(1)
  await expect(row(page, "Rapat")).toHaveCount(0)
})
