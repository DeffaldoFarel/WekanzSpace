import { expect, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  editor,
  expectSaved,
  makeKey,
  openPage,
  register,
  test,
  titleBox,
} from "./helpers"

test.afterEach(closeAgents)

const EMBED = '<embed url="https://example.com/x"/>'
/** Blok tanpa tulisan, yang bisa dihapus dengan papan ketik. */
const BLOCKS = {
  embed: EMBED,
  divider: "---",
  actionButton: '<button label="Add"/>',
  image: "![a](https://example.com/a.png)",
  mathBlock: "$$\nx^2\n$$",
}
const selected = (page: Page) =>
  editor(page).locator(".ProseMirror-selectednode")
const block = (page: Page, type: string) =>
  editor(page).locator(`[data-content-type="${type}"]`)
const texts = (page: Page) => block(page, "paragraph")

async function open(page: Page, pages: Record<string, string>) {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  for (const [title, markdown] of Object.entries(pages)) {
    await ask("create_page", { title, markdown })
  }
  await page.reload()
  return ask
}

/** Kursor di awal atau akhir baris `text`. */
async function put(page: Page, text: string, key: "Home" | "End") {
  await editor(page).getByText(text, { exact: true }).click()
  await page.keyboard.press(key)
}

test("Backspace di bawah embed tidak memakan tulisan di atasnya", async ({
  page,
}) => {
  await open(
    page,
    Object.fromEntries(
      Object.entries(BLOCKS).map(([type, markdown]) => [
        `Bawah ${type}`,
        `Atas\n\n${markdown}\n\nXX`,
      ])
    )
  )
  for (const type of Object.keys(BLOCKS)) {
    await openPage(page, `Bawah ${type}`)
    await put(page, "XX", "End")
    for (let n = 0; n < 3; n++) await page.keyboard.press("Backspace")
    // Baris kosongnya hilang dan bloknya terpilih, belum terhapus.
    await expect(texts(page), type).toHaveText(["Atas"])
    await expect(block(page, type)).toHaveCount(1)
    await expect(selected(page), type).toHaveCount(1)
    await page.keyboard.press("Backspace")
    await expect(block(page, type)).toHaveCount(0)
    await expect(texts(page), type).toHaveText(["Atas"])
  }
  await expectSaved(page)
})

test("blok di sebelah tulisan terpilih dulu sebelum terhapus", async ({
  page,
}) => {
  await open(page, {
    Garis: `Atas\n\n---\n\nXX`,
    Kode: "Atas\n\n```js\nkode\n```\n\nXX",
  })
  await openPage(page, "Garis")
  for (const [text, key] of [
    ["XX", "Backspace"],
    ["Atas", "Delete"],
  ]) {
    await put(page, text, key === "Delete" ? "End" : "Home")
    await page.keyboard.press(key)
    await expect(selected(page)).toHaveCount(1)
    await expect(texts(page)).toHaveText(["Atas", "XX"])
    await page.keyboard.press(key)
    await expect(block(page, "divider")).toHaveCount(0)
    await page.keyboard.press("Control+z")
    await expect(block(page, "divider")).toHaveCount(1)
  }
  // Kode tidak lagi hilang beserta isinya.
  await openPage(page, "Kode")
  await put(page, "Atas", "End")
  await page.keyboard.press("Delete")
  await page.keyboard.type("Q")
  await expect(block(page, "codeBlock")).toContainText("Qkode")
  await expect(texts(page)).toHaveText(["Atas", "XX"])
})

test("tulisan tidak hilang ke toggle dan tab yang tertutup", async ({
  page,
}) => {
  const ask = await open(page, {
    Toggle:
      "Atas\n\n<details>\n<summary>Buka</summary>\nDalam\n</details>\n\n**XX** lagi",
    Tab: '<tabs>\n<tab title="A">\nIsi A\n</tab>\n<tab title="B">\nIsi B\n</tab>\n</tabs>\n\nXX',
  })
  await openPage(page, "Toggle")
  await editor(page).getByText("lagi").click()
  await page.keyboard.press("Home")
  await page.keyboard.press("Backspace")
  await page.keyboard.type("-")
  await expect(block(page, "toggleListItem")).toContainText("Buka-XX lagi")
  await page.keyboard.press("End")
  await page.keyboard.press("Delete")
  await expectSaved(page)
  await expect(async () => {
    const saved = await ask("read_page", { page: "Toggle" })
    expect(saved).toMatch(/Buka-\*\*XX\*\* lagi<\/summary>\s+Dalam/)
  }).toPass()

  await openPage(page, "Tab")
  await put(page, "XX", "Home")
  await page.keyboard.press("Backspace")
  await expect(editor(page).getByText("Isi AXX")).toBeVisible()
  await expect(page.getByRole("tab", { name: "A" })).toHaveAttribute(
    "aria-selected",
    "true"
  )
})

test("Tab yang tidak bisa menggeser tidak keluar dari tulisan", async ({
  page,
}) => {
  await open(page, { Halaman: "Satu\n\nDua" })
  await openPage(page, "Halaman")
  await put(page, "Satu", "End")
  for (const key of ["Shift+Tab", "Tab"]) {
    await page.keyboard.press(key)
    await page.keyboard.type("x")
  }
  await expect(texts(page)).toHaveText(["Satuxx", "Dua"])
  await expect(titleBox(page)).toHaveValue("Halaman")
  // Yang bisa digeser tetap tergeser.
  await put(page, "Dua", "End")
  await page.keyboard.press("Tab")
  const nested = editor(page).locator(".bn-block-group .bn-block-group")
  await expect(nested).toHaveText("Dua")
  await page.keyboard.press("Shift+Tab")
  await expect(nested).toHaveCount(0)
})

test("bilah embed tidak menawarkan mengganti atau mengunduh gambar", async ({
  page,
}) => {
  await open(page, { Halaman: `Atas\n\n${EMBED}\n\nXX` })
  await openPage(page, "Halaman")
  await put(page, "XX", "Home")
  await page.keyboard.press("Backspace")
  await expect(selected(page)).toHaveCount(1)
  await expect(page.locator(".bn-formatting-toolbar")).toHaveCount(0)
})
