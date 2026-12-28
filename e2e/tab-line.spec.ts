import { expect, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  editor,
  expectSaved,
  lockPage,
  makeKey,
  openPage,
  register,
  test,
} from "./helpers"

test.afterEach(closeAgents)

const shown = (page: Page) => editor(page).locator(".tab-panel:visible")
const line = (page: Page) => shown(page).locator(".bn-trailing-block")

/** Isi tab yang terbuka: jenis tiap blok beserta tulisannya. */
const inTab = (page: Page) =>
  shown(page).evaluate((panel) =>
    [...panel.querySelectorAll("[data-content-type]")].map((e) => {
      const type = e.getAttribute("data-content-type")!
      return type === "paragraph" ? `${type}:${e.textContent}` : type
    })
  )

const tabs = (first: string, after = "") =>
  `<tabs>\n<tab title="Satu">\n${first}\n</tab>\n<tab title="Dua">\nLain\n</tab>\n</tabs>\n${after}`

/** Halaman-halaman bertab, masing-masing berakhir dengan blok yang berbeda. */
async function prepare(page: Page) {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  const made = await ask("create_table", {
    title: "Tagihan",
    columns: [{ name: "Biaya", type: "number" }],
  })
  const table = `<database table="${made.match(/\(([\w-]+)\)/)![1]}"/>`
  const pages = {
    Tabel: tabs(table, "Sesudah"),
    Garis: tabs("---"),
    Callout: tabs(`<callout icon="💡">\nIsi\n</callout>`),
    Tulisan: tabs("Isi"),
  }
  for (const [title, markdown] of Object.entries(pages)) {
    await ask("create_page", { title, markdown })
  }
  await page.reload()
}

test("klik di bawah isi tab menambah baris di dalam tab itu", async ({
  page,
}) => {
  await prepare(page)
  for (const [title, kind] of [
    ["Tabel", "database"],
    ["Garis", "divider"],
    ["Callout", "callout"],
    ["Tulisan", "paragraph:Isi"],
  ]) {
    await openPage(page, title)
    await expect.poll(() => inTab(page)).toEqual([kind])
    await line(page).click()
    await page.keyboard.type("Baru")
    await expect.poll(() => inTab(page)).toEqual([kind, "paragraph:Baru"])
    // Baris kosong cukup satu, dan tempat mengetiknya muncul lagi setelahnya.
    await line(page).click()
    await expect(line(page)).toHaveCount(0)
    await page.keyboard.type("/divider")
    await page
      .getByRole("option", { name: /^Divider/ })
      .first()
      .click()
    await expect
      .poll(async () => (await inTab(page)).slice(0, 3))
      .toEqual([kind, "paragraph:Baru", "divider"])
  }

  // Tetap ada setelah dimuat ulang, dan tab di sebelahnya tidak berubah.
  await openPage(page, "Tabel")
  await expectSaved(page)
  await page.reload()
  await expect(shown(page)).toContainText("Baru")
  await expect(editor(page).getByText("Sesudah")).toHaveText("Sesudah")
  await editor(page).getByRole("tab", { name: "Dua" }).click()
  await expect(shown(page)).toHaveText("Lain")

  // Halaman yang dikunci tidak menawarkannya.
  await expect(line(page)).toHaveCount(1)
  await lockPage(page)
  await expect(line(page)).toHaveCount(0)
})

test("blok bisa ditambahkan di atas tabel yang mengawali tab", async ({
  page,
}) => {
  await prepare(page)
  await openPage(page, "Tabel")
  const table = shown(page).locator('[data-content-type="database"]')
  await expect(table.getByText("New row")).toBeVisible()
  const box = (await table.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 30)
  await page.mouse.move(box.x + box.width / 2, box.y - 1)
  await page.getByRole("button", { name: "Add block here" }).click()
  await page.getByRole("option", { name: "Heading 1" }).first().click()
  await expect.poll(() => inTab(page)).toEqual(["heading", "database"])
})

test("blok dari luar bisa diseret ke atas dan bawah tabel di dalam tab", async ({
  page,
}) => {
  await prepare(page)
  await openPage(page, "Tabel")
  const table = shown(page).locator('[data-content-type="database"]')
  await expect(table.getByText("New row")).toBeVisible()
  const drag = async (y: (top: number, height: number) => number) => {
    // Tabelnya selesai bergeser dulu, supaya gagangnya tidak berpindah.
    await page.waitForTimeout(400)
    await editor(page).getByText("Sesudah").hover()
    const handle = page.locator(".bn-side-menu [draggable=true]")
    await expect(handle).toHaveCount(1)
    const from = (await handle.boundingBox())!
    const box = (await table.boundingBox())!
    const [x0, y0] = [from.x + from.width / 2, from.y + from.height / 2]
    const [x1, y1] = [box.x + 60, y(box.y, box.height)]
    await page.mouse.move(x0, y0)
    await page.mouse.down()
    // Seperti tetikus sungguhan: lompatan besar meninggalkan gagangnya.
    await page.mouse.move(x0 + 4, y0 - 4, { steps: 4 })
    await page.mouse.move(x1, y1 - 4, { steps: 8 })
    await page.mouse.move(x1, y1, { steps: 2 })
    await page.waitForTimeout(150)
    await page.mouse.up()
  }
  // Tepat di atas tabelnya: separuh bawah, lalu separuh atas.
  await drag((top, height) => top + height * 0.8)
  await expect
    .poll(() => inTab(page))
    .toEqual(["database", "paragraph:Sesudah"])
  await drag((top, height) => top + height * 0.2)
  await expect
    .poll(() => inTab(page))
    .toEqual(["paragraph:Sesudah", "database"])
  // Di tempat mengetik di bawahnya.
  await drag((top, height) => top + height + 14)
  await expect
    .poll(() => inTab(page))
    .toEqual(["database", "paragraph:Sesudah"])
  await expect(editor(page).getByText("Sesudah")).toHaveCount(1)
})
