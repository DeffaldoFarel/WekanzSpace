import { expect } from "@playwright/test"
import { connect } from "../src/lib/baseforge"
import { fetchPages, trashPage } from "../src/lib/pages"
import { agent, closeAgents } from "./agent"
import {
  addRow,
  cell,
  editor,
  expectSaved,
  lockPage,
  makeKey,
  openPage,
  register,
  sidebar,
  test,
  titleBox,
} from "./helpers"

test.afterEach(closeAgents)

const idIn = (text: string) => text.match(/\(([\w-]+)\)/)![1]

test("kunci tulisan membiarkan kontrol, tombol, checklist, dan tabel dipakai", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const { ask, refused } = await agent(key)
  const table = idIn(
    await ask("create_table", {
      title: "Bills",
      columns: [{ name: "Amount", type: "number" }],
    })
  )
  await ask("add_rows", { table, rows: [{ Name: "Water", Amount: 5 }] })
  const home = idIn(
    await ask("create_page", {
      title: "Panel",
      markdown: [
        "Limit",
        '<control kind="slider" name="Limit" value="5" max="50"/>',
        "- [ ] Check meter",
        `<database table="${table}"/>`,
      ].join("\n\n"),
    })
  )
  await ask("set_button", {
    page: home,
    label: "Raise",
    steps: [{ do: "set_control", control: "Limit", value: "= [Limit] + 10" }],
  })

  await page.reload()
  await openPage(page, "Panel")
  const slider = page.getByRole("slider", { name: "Limit" })
  const raise = page.getByRole("button", { name: "Raise", exact: true })
  const check = editor(page).locator("[data-content-type=checkListItem] input")
  await expect(slider).toHaveValue("5")
  await expect(raise).toBeEnabled()

  // Semuanya: tidak ada yang bisa dipakai.
  await lockPage(page, "Everything")
  await expect(editor(page)).toHaveAttribute("contenteditable", "false")
  await expect(slider).toBeDisabled()
  await expect(check).toBeDisabled()
  await expect(raise).toBeDisabled()
  expect(await ask("read_page", { page: home })).toContain("· locked")
  expect(
    await refused("press_button", { page: home, button: "Raise" })
  ).toContain("“Panel” is locked")

  // Tulisannya saja, langsung berlaku tanpa memuat ulang.
  await lockPage(page, "Text and layout")
  await expect(page.getByRole("button", { name: "Unlock page" })).toHaveText(
    "Text locked"
  )
  await expect(editor(page)).toHaveAttribute("contenteditable", "false")
  await expect(titleBox(page)).not.toBeEditable()
  await expect(slider).toBeEnabled()
  await slider.fill("20")
  await raise.click()
  await expect(slider).toHaveValue("30")
  await check.check()
  await cell(page, "Amount", "Water").dblclick()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("7")
  await page.keyboard.press("Enter")
  await expect(cell(page, "Amount", "Water")).toHaveText("7")
  await addRow(page, "Power")
  // Pengaturan kontrol dan tombolnya bagian dari tulisannya.
  await expect(
    page.getByRole("button", { name: "Edit control Limit" })
  ).toHaveCount(0)
  await raise.click({ button: "right" })
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await editor(page).getByText("Check meter").click()
  await page.keyboard.type("xyz")
  await expect(editor(page)).not.toContainText("xyz")
  await expectSaved(page)

  await page.reload()
  await expect(slider).toHaveValue("30")
  await expect(slider).toBeEnabled()
  await expect(check).toBeChecked()
  await check.uncheck()
  await expectSaved(page)

  // Agen mengikuti aturan yang sama.
  await ask("press_button", { page: home, button: "Raise" })
  await expect(slider).toHaveValue("40")
  const read = await ask("read_page", { page: home })
  expect(read).toContain("text and layout locked")
  expect(read).toContain("[ ] Check meter")
  for (const [name, input] of [
    ["edit_page", { page: home, append: "x" }],
    ["update_page", { page: home, title: "x" }],
    ["set_button", { page: home, label: "x", steps: [] }],
    ["trash", { pages: [home] }],
  ] as const) {
    expect(await refused(name, input), name).toContain("text and layout of")
  }

  // Trash menunggu kuncinya dibuka.
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Page menu" })
    .click()
  const trash = page.getByRole("menuitem", { name: "Move to Trash" })
  await expect(trash).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(trash).toHaveCount(0)
  await sidebar(page).getByRole("link", { name: "Panel" }).hover()
  await sidebar(page).getByRole("button", { name: "Panel menu" }).click()
  await expect(trash).toBeDisabled()
  await page.keyboard.press("Escape")
  await connect(key)
  await fetchPages()
  await trashPage(home).catch(() => {})
  await page.reload()
  await expect(titleBox(page)).toHaveValue("Panel")

  await page.getByRole("button", { name: "Unlock page" }).click()
  await expect(editor(page)).toHaveAttribute("contenteditable", "true")
  await check.check()
  await expect(check).toBeChecked()
  await expectSaved(page)
  await page.reload()
  await expect(check).toBeChecked()
})

test("baris dan halaman tabel yang hanya tulisannya dikunci tetap bisa diisi", async ({
  page,
}) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  const table = idIn(
    await ask("create_table", {
      title: "Bills",
      columns: [{ name: "Amount", type: "number" }],
    })
  )
  await ask("add_rows", { table, rows: [{ Name: "Water", Amount: 5 }] })
  await page.reload()
  await openPage(page, "Bills")
  await lockPage(page, "Title and cover")
  await expect(titleBox(page)).not.toBeEditable()
  await addRow(page, "Power")

  const water = (await ask("search", { query: "Water" })).match(
    /\(([\w-]{8,})\)/
  )![1]
  await page.goto(`/p/${water}`)
  await lockPage(page, "Text and layout")
  await expect(titleBox(page)).not.toBeEditable()
  await page.getByRole("button", { name: "Amount, Water: 5" }).dblclick()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("6")
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("button", { name: "Amount, Water: 6" })
  ).toBeVisible()
  await expectSaved(page)
  await ask("update_rows", {
    table,
    rows: [{ row: water, values: { Amount: 9 } }],
  })
  expect(await ask("query_rows", { table })).toContain("Water,9")
  expect(
    await refused("update_rows", {
      table,
      rows: [{ row: water, values: { Name: "x" } }],
    })
  ).toContain("text and layout of")
})
