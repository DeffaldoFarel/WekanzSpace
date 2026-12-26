import { expect } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import { editor, makeKey, openPage, register, test } from "./helpers"

// Contoh tata letak di petunjuk alatnya harus bisa dipakai apa adanya.

test.afterEach(closeAgents)

const idIn = (text: string) => text.match(/\(([\w-]+)\)/)![1]

test("kolom dan tab dari petunjuk jadi berdampingan dan bisa dibuka", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const { ask, refused, client } = await agent(key)
  const table = idIn(
    await ask("create_table", {
      title: "Bills",
      columns: [{ name: "Amount", type: "number" }],
    })
  )
  await ask("add_rows", { table, rows: [{ Name: "Listrik", Amount: 5 }] })

  // Contohnya diambil dari keterangan alatnya, bukan disalin ke sini.
  const { tools } = await client.listTools()
  const guide = (name: string) =>
    tools.find((tool) => tool.name === name)!.description!
  const example = guide("create_page").match(
    /<columns>\n[\s\S]*?<\/columns>/
  )![0]
  expect(guide("edit_page")).toContain(example)
  const tabs = [
    "<tabs>",
    '<tab title="Bills">',
    `<database table="${table}"/>`,
    "</tab>",
    '<tab title="Ideas">',
    "Nabung dulu",
    "</tab>",
    "</tabs>",
  ].join("\n")
  const made = await ask("create_page", {
    title: "Ringkas",
    width: "full",
    markdown: `${example.replace('table="…" view="…"', `table="${table}"`)}\n${tabs}\nTotal: 5\nCatatan: aman`,
  })
  await page.reload()
  await openPage(page, "Ringkas")

  const columns = editor(page).locator(".column")
  await expect(columns).toHaveCount(2)
  await expect(columns.first()).toContainText("Listrik")
  const [left, right] = await Promise.all(
    [0, 1].map(async (at) => (await columns.nth(at).boundingBox())!)
  )
  expect(Math.abs(left.y - right.y)).toBeLessThan(2)
  expect(left.width / right.width).toBeCloseTo(2, 0)
  await page.getByRole("tab", { name: "Ideas" }).click()
  await expect(editor(page).getByText("Nabung dulu")).toBeVisible()

  // Yang sudah tersusun menurun bisa dijajarkan tanpa menulis ulang halamannya.
  const id = idIn(made)
  await ask("edit_page", {
    page: id,
    old_text: "Total: 5\nCatatan: aman",
    new_text:
      "<columns>\n<column>\nTotal: 5\n</column>\n<column>\nCatatan: aman\n</column>\n</columns>",
  })
  await expect(columns).toHaveCount(4)
  await expect(columns.last()).toHaveText(/Catatan: aman/)
  await expect(columns.first()).toContainText("Listrik")
  expect(
    await refused("edit_page", {
      page: id,
      append: "<columns><column>a</column><column>b</column></columns>",
    })
  ).toContain("on separate lines")
})
