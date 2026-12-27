import { expect, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  editor,
  expectSaved,
  makeKey,
  openPage,
  register,
  test,
} from "./helpers"

test.afterEach(closeAgents)

const CALLOUT = `<callout icon="💡">\nIsi\n</callout>`
const COLUMNS =
  "<columns>\n<column>\nKiri\n</column>\n<column>\nKanan\n</column>\n</columns>"
const TABLE = "table"
const CODE = "```js\nkode\n```"

const WITHOUT_TEXT = [TABLE, "---"]
const selected = (page: Page) =>
  editor(page).locator(".ProseMirror-selectednode")

/** Jenis semua blok berisi di halaman ini, menurut urutannya. */
const kinds = (page: Page) =>
  editor(page).evaluate((root) =>
    [...root.querySelectorAll("[data-content-type]")].map((e) =>
      e.getAttribute("data-content-type")
    )
  )
const lines = (page: Page) =>
  editor(page).locator('[data-content-type="paragraph"]')

/** Baris kosong di antara tiap pasangan blok; `table` menjadi tabelnya. */
async function checkBetween(page: Page, pairs: [string, string][]) {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  const made = await ask("create_table", {
    title: "Tagihan",
    columns: [{ name: "Biaya", type: "number" }],
  })
  const table = `<database table="${made.match(/\(([\w-]+)\)/)![1]}"/>`
  const cases = pairs.map((pair) =>
    pair.map((block) => (block === TABLE ? table : block))
  )
  for (const [i, [above, below]] of cases.entries()) {
    await ask("create_page", {
      title: `Celah ${i}`,
      markdown: ["Awal", above, "XX", below, "Akhir"].join("\n\n"),
    })
  }
  await page.reload()
  for (const i of cases.keys()) {
    await openPage(page, `Celah ${i}`)
    for (const key of ["Backspace", "Delete"]) {
      const line = editor(page).getByText("XX", { exact: true })
      await line.click()
      await page.keyboard.press("End")
      const full = await kinds(page)
      await page.keyboard.press("Backspace")
      await page.keyboard.press("Backspace")
      await expect(line).toHaveCount(0)
      expect(await kinds(page)).toEqual(full)
      const at = await editor(page).evaluate((root) =>
        [...root.querySelectorAll("[data-content-type]")].findIndex((e) =>
          e.contains(getSelection()!.anchorNode)
        )
      )
      expect(full[at]).toBe("paragraph")

      // Hanya barisnya sendiri yang hilang, dengan sekali tekan.
      await page.keyboard.press(key)
      const name = `${key} di Celah ${i}`
      const rest = full.filter((_, n) => n !== at)
      await expect.poll(() => kinds(page), name).toEqual(rest)
      if (WITHOUT_TEXT.includes(pairs[i][0]) && pairs[i][0] === pairs[i][1]) {
        // Kursornya tidak melompat ke tulisan yang jauh.
        await expect(selected(page), name).toHaveCount(1)
      } else {
        // Kursornya tetap di tulisan.
        await page.keyboard.type("ZZ")
        await expect(editor(page).getByText("ZZ"), name).toHaveCount(1)
        await page.keyboard.press("Backspace")
        await page.keyboard.press("Backspace")
        await expect.poll(() => kinds(page), name).toEqual(rest)
      }
      // Sekali urung mengembalikannya.
      await expect(async () => {
        await page.keyboard.press("Control+z")
        await expect(line).toBeVisible({ timeout: 100 })
      }, name).toPass()
      expect(await kinds(page), name).toEqual(full)
    }
  }
}

test("baris kosong terhapus di sebelah tabel", ({ page }) =>
  checkBetween(page, [
    [TABLE, TABLE],
    [CALLOUT, TABLE],
    [TABLE, CALLOUT],
    [COLUMNS, TABLE],
    [TABLE, COLUMNS],
  ]))

test("baris kosong terhapus di sebelah blok lain", ({ page }) =>
  checkBetween(page, [
    [CALLOUT, CALLOUT],
    [COLUMNS, COLUMNS],
    ["---", "---"],
    [CODE, CODE],
    ["- Butir", "- Butir"],
  ]))

test("baris yang baru disisipkan langsung bisa dihapus lagi", async ({
  page,
}) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  const made = await ask("create_table", {
    title: "Tagihan",
    columns: [{ name: "Biaya", type: "number" }],
  })
  const table = `<database table="${made.match(/\(([\w-]+)\)/)![1]}"/>`
  await ask("create_page", {
    title: "Celah",
    markdown: [table, table, "Akhir"].join("\n\n"),
  })
  await page.reload()
  await openPage(page, "Celah")
  const tables = editor(page).locator('[data-content-type="database"]')
  await expect(tables.last().getByText("New row")).toBeVisible()
  const menu = page.getByRole("option", { name: "Heading 1" }).first()

  for (const [key, edge] of [
    ["Backspace", "bottom"],
    ["Delete", "bottom"],
    ["Backspace", "top"],
    ["Delete", "top"],
  ]) {
    const box = (await tables.first().boundingBox())!
    const y = edge === "top" ? box.y : box.y + box.height
    await page.mouse.move(box.x + 200, box.y + box.height / 2)
    await page.mouse.move(box.x + 200, y)
    await page.getByRole("button", { name: "Add block here" }).click()
    await expect(menu).toBeVisible()
    await expect(lines(page)).toHaveCount(2)
    await page.keyboard.press(key)
    await expect(lines(page)).toHaveText(["Akhir"])
    await expect(menu).toHaveCount(0)
    // Ditekan lagi, tabelnya tetap aman.
    await page.keyboard.press("Backspace")
    await expect(tables).toHaveCount(2)
    await expect(lines(page)).toHaveText(["Akhir"])
  }
  await expectSaved(page)
})

test("di dalam kolom, dan judul kosong menjadi paragraf dulu", async ({
  page,
}) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  await ask("create_page", {
    title: "Kolom",
    markdown: [
      "<columns>\n<column>\nXX",
      CALLOUT,
      "YY\n</column>\n<column>\nKanan\n</column>\n</columns>",
      "# Judul",
      CODE,
    ].join("\n\n"),
  })
  await page.reload()
  await openPage(page, "Kolom")
  const empty = async (text: string) => {
    await editor(page).getByText(text, { exact: true }).click()
    await page.keyboard.press("End")
    for (let n = 0; n < text.length; n++) {
      await page.keyboard.press("Backspace")
    }
  }
  // Baris pertama sebuah kolom.
  const column = editor(page).locator(".column").first()
  await empty("XX")
  await page.keyboard.press("Backspace")
  await expect(column.locator("[data-content-type]")).toHaveCount(2)
  await page.keyboard.type("Q")
  await expect(column).toHaveText(/QIsi.*YY/s)
  await empty("YY")
  await page.keyboard.press("Backspace")
  await expect(column.locator("[data-content-type]")).toHaveCount(1)
  await expect(editor(page).locator(".column")).toHaveCount(2)

  await empty("Judul")
  const heading = editor(page).locator('[data-content-type="heading"]')
  await expect(heading).toHaveCount(1)
  await page.keyboard.press("Backspace")
  await expect(heading).toHaveCount(0)
  await expect(lines(page)).toHaveCount(2)
  await page.keyboard.press("Delete")
  await expect(lines(page)).toHaveCount(1)
  await expect(
    editor(page).locator('[data-content-type="codeBlock"]')
  ).toContainText("kode")
})
