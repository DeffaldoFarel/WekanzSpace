import { expect } from "@playwright/test"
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

test("huruf halaman berlaku untuk semua isinya", async ({ page }) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  const made = await ask("create_table", {
    title: "Kas",
    columns: [
      { name: "Jumlah", type: "number" },
      {
        name: "Bayar",
        type: "button",
        steps: [{ do: "fill", values: { Name: "Lunas" } }],
      },
    ],
  })
  await ask("add_rows", { table: "Kas", rows: [{ Name: "Air", Jumlah: 30 }] })
  const table = /\(([\w-]+)\)/.exec(made)![1]
  await ask("create_page", {
    title: "Beranda",
    markdown: [
      'Total <formula value="1+2"/>',
      '<button label="Tambah"/>',
      "<tabs>",
      '<tab title="Satu">',
      "Isi",
      "</tab>",
      "</tabs>",
      `<database table="${table}"/>`,
    ].join("\n"),
  })
  // Menyisakan satu versi di riwayatnya.
  await ask("edit_page", { page: "Beranda", append: "Tambahan" })
  await page.reload()
  await openPage(page, "Beranda")
  await expect(editor(page).getByText("Air", { exact: true })).toBeVisible()

  // Huruf semua tulisan di dalam `root`.
  const fonts = (root: string) =>
    page.locator(root).evaluate((element) => {
      const found = new Set<string>()
      for (const part of element.querySelectorAll("*"))
        if (
          [...part.childNodes].some(
            (node) => node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim()
          )
        )
          found.add(getComputedStyle(part).fontFamily)
      return [...found]
    })
  for (const [name, font] of [
    ["Serif", /Georgia/],
    ["Mono", /Consolas/],
    ["Default", /^"Inter Variable"/],
  ] as const) {
    await page.getByRole("button", { name: "Page menu" }).click()
    await page.getByRole("menuitem", { name: "Display" }).click()
    // "Default" juga pilihan lebar halaman, yang ada di atasnya.
    await page.getByRole("menuitemradio", { name }).last().click()
    await page.keyboard.press("Escape")
    await page.keyboard.press("Escape")
    await expect(titleBox(page)).toHaveCSS("font-family", font)
    await expect
      .poll(() => fonts("article"))
      .toEqual([expect.stringMatching(font)])
    // Pratinjau di riwayatnya juga.
    await page.getByRole("button", { name: "Page history" }).click()
    const history = page.getByRole("dialog", { name: "Page history" })
    await expect(history.locator(".bn-editor")).toHaveCSS("font-family", font)
    await expect(history.getByRole("button", { name: "Tambah" })).toHaveCSS(
      "font-family",
      font
    )
    await page.keyboard.press("Escape")
    await expect(history).toHaveCount(0)
    // Menu dan sidebar tetap memakai huruf aplikasi.
    await expect(page.getByRole("link", { name: "Beranda" }).first()).toHaveCSS(
      "font-family",
      /^"Inter Variable"/
    )
  }
  await expectSaved(page)
})
