import { expect, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  expectSaved,
  makeKey,
  openOption,
  openPage,
  pickOption,
  register,
  test,
  settled,
} from "./helpers"

test.afterEach(closeAgents)

const ROWS = [
  ["Dompet", "Darurat", "Kas", 10],
  ["Tabungan", "Darurat", "Kas", 20],
  ["Reksa A", "Darurat", "Dana", 5],
  ["Reksa B", "Panjang", "Dana", 7],
  ["Emas", "Investasi", "Dana", 30],
  ["Koin", "Investasi", "Kas", 50],
]

async function setUp(page: Page, view: object) {
  const tools = await agent(await makeKey(await register(page), "write"))
  await tools.ask("create_table", {
    title: "Aset",
    columns: [
      {
        name: "Tujuan",
        type: "select",
        options: [
          { name: "Darurat", color: "blue" },
          { name: "Panjang", color: "gray" },
          { name: "Investasi", color: "green" },
        ],
      },
      { name: "Jenis", type: "select", options: ["Kas", "Dana"] },
      { name: "Nilai", type: "number" },
    ],
    views: [{ type: "table", name: "Aset", totals: { Nilai: "sum" }, ...view }],
  })
  await tools.ask("add_rows", {
    table: "Aset",
    rows: ROWS.map(([Name, Tujuan, Jenis, Nilai]) => ({
      Name,
      Tujuan,
      Jenis,
      Nilai,
    })),
  })
  await page.setViewportSize({ width: 1700, height: 900 })
  await page.reload()
  await openPage(page, "Aset")
  return tools
}

/** Judul kelompok, dengan urutan di layar. */
const heads = (page: Page) =>
  page.locator(
    "button[aria-expanded][aria-label$='row'], button[aria-expanded][aria-label$='rows']"
  )
const order = (page: Page, labels: string[]) =>
  expect
    .poll(() =>
      heads(page).evaluateAll((all) =>
        all.map((e) =>
          e.getAttribute("aria-label")!.replace(/, \d+ rows?$/, "")
        )
      )
    )
    .toEqual(labels)
const head = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}, \\d+ rows?$`) })

/** Tarik judul `from` ke tepi awal atau ujung `to`. */
async function pull(page: Page, from: string, to: string, end = false) {
  const box = async (name: string) => (await head(page, name).boundingBox())!
  await settled(page)
  const [a, b] = [await box(from), await box(to)]
  await page.mouse.move(a.x + 40, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + 60, a.y + a.height / 2 + 8, { steps: 3 })
  await page.mouse.move(
    end ? b.x + b.width - 4 : b.x + 4,
    end ? b.y + b.height - 2 : b.y + 2,
    { steps: 8 }
  )
  await expect(page.locator("[data-group-line]")).toBeVisible()
  await page.mouse.up()
}

test("judul kelompok ditarik untuk menyusun urutannya sendiri", async ({
  page,
}) => {
  await setUp(page, { by: "Tujuan", columns: ["Nilai"] })
  await order(page, ["Darurat", "Panjang", "Investasi"])
  await pull(page, "Investasi", "Darurat")
  await order(page, ["Investasi", "Darurat", "Panjang"])
  // Menarik tidak ikut melipatnya, tetapi menekan tetap melipat.
  await expect(head(page, "Investasi")).toHaveAttribute("aria-expanded", "true")
  await pull(page, "Investasi", "Panjang", true)
  await order(page, ["Darurat", "Panjang", "Investasi"])
  await pull(page, "Panjang", "Darurat")
  await head(page, "Panjang").click()
  await expect(head(page, "Panjang")).toHaveAttribute("aria-expanded", "false")
  await expectSaved(page)
  await page.reload()
  await order(page, ["Panjang", "Darurat", "Investasi"])

  // Dari menu klik kanannya, lalu kembali ke urutan isinya.
  await head(page, "Panjang").click({ button: "right" })
  await expect(page.getByRole("menuitem", { name: "Move up" })).toBeDisabled()
  await page.getByRole("menuitem", { name: "Move down" }).click()
  await order(page, ["Darurat", "Panjang", "Investasi"])
  await head(page, "Darurat").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Sort groups descending" }).click()
  await order(page, ["Investasi", "Panjang", "Darurat"])
  await openOption(page, "Group and sub-items")
  const choice = page.getByRole("combobox", { name: "Group order" })
  await expect(choice).toHaveText("Descending")
  await pickOption(choice, "Ascending")
  await page.keyboard.press("Escape")
  await order(page, ["Darurat", "Panjang", "Investasi"])

  await head(page, "Darurat").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Collapse all groups" }).click()
  await expect(page.getByRole("button", { name: "New row" })).toBeVisible()
  await expect(page.locator("td[data-name]")).toHaveCount(0)
  await page.getByRole("button", { name: "Group menu, Darurat" }).click()
  await page.getByRole("menuitem", { name: "Ungroup" }).click()
  await expect(heads(page)).toHaveCount(0)
  await expect(page.locator("td[data-name]")).toHaveCount(6)
})

test("kelompok yang berjajar ditarik ke samping, dan di kisi ke dua arah", async ({
  page,
}) => {
  const tools = await setUp(page, {
    by: "Tujuan",
    position: "top",
    columns: ["Nilai"],
  })
  await pull(page, "Investasi", "Darurat")
  await order(page, ["Investasi", "Darurat", "Panjang"])

  await tools.ask("set_view", {
    table: "Aset",
    view: "Aset",
    position: "left",
    then_by: "Jenis",
    then_position: "top",
  })
  await expect(
    page.getByRole("button", { name: "Group menu, Kas" })
  ).toBeVisible()
  await order(page, ["Investasi", "Darurat", "Panjang"])
  // Tombol di sampingnya tidak memotong nama kelompoknya.
  expect(
    await head(page, "Investasi").evaluate((title) =>
      [title, ...title.querySelectorAll("*")].every(
        (part) => part.scrollWidth <= part.clientWidth || !part.clientWidth
      )
    )
  ).toBe(true)
  await pull(page, "Panjang", "Investasi")
  await order(page, ["Panjang", "Investasi", "Darurat"])
  const across = async () => {
    const at = async (name: string) =>
      (await page
        .locator("[data-group-box]")
        .getByText(name, { exact: true })
        .first()
        .boundingBox())!.x
    return (await at("Kas")) < (await at("Dana"))
  }
  expect(await across()).toBe(true)
  await page.getByRole("button", { name: "Group menu, Kas" }).click()
  await page.getByRole("menuitem", { name: "Move right" }).click()
  await expect.poll(across).toBe(false)
  await order(page, ["Panjang", "Investasi", "Darurat"])
})

test("agent menyusun urutannya, dan tabel terkunci tidak bisa digeser", async ({
  page,
}) => {
  const tools = await setUp(page, {
    by: "Tujuan",
    group_order: ["Investasi", "Panjang"],
    then_by: "Jenis",
    then_group_order: "desc",
  })
  await order(page, [
    "Investasi",
    "Investasi, Dana",
    "Investasi, Kas",
    "Panjang",
    "Panjang, Dana",
    "Darurat",
    "Darurat, Dana",
    "Darurat, Kas",
  ])
  // Urutan tingkat kedua sama di semua kelompok.
  await pull(page, "Darurat, Kas", "Darurat, Dana")
  await expect
    .poll(() => heads(page).nth(1).getAttribute("aria-label"))
    .toBe("Investasi, Kas, 1 row")
  expect(await tools.ask("read_table", { table: "Aset" })).toContain(
    "in their own order"
  )
  expect(
    await tools.refused("set_view", {
      table: "Aset",
      view: "Aset",
      group_order: ["Salah"],
    })
  ).toContain("has no option “Salah”")
  await tools.ask("set_view", {
    table: "Aset",
    view: "Aset",
    group_order: "asc",
  })
  await expect
    .poll(() => heads(page).first().getAttribute("aria-label"))
    .toBe("Darurat, 3 rows")

  await openOption(page, "Lock table")
  await page.getByRole("button", { name: /^Columns and views/ }).click()
  await page.keyboard.press("Escape")
  await expect(
    page.getByRole("button", { name: "Group menu, Darurat", exact: true })
  ).toHaveCount(0)
})
