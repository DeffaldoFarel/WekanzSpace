import { expect, type Page } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import {
  cell,
  chooseAction,
  expectSaved,
  makeKey,
  openOption,
  openPage,
  pickOption,
  pickValues,
  register,
  test,
} from "./helpers"

// Aturan yang mengerjakan lebih dari mengisi kolom di barisnya sendiri.

test.afterEach(closeAgents)

type Ask = Awaited<ReturnType<typeof agent>>["ask"]
const undoId = (text: string) => text.match(/call undo with change: (\S+)/)![1]

async function buildTables(ask: Ask, rules: object[] = []) {
  await ask("create_table", {
    title: "Payments",
    columns: [
      { name: "Bill", type: "title" },
      { name: "Amount", type: "number" },
    ],
  })
  await ask("create_table", {
    title: "Bills",
    columns: [
      { name: "Name", type: "title" },
      { name: "Status", type: "select", options: ["Unpaid", "Paid"] },
      { name: "Amount", type: "number" },
    ],
    rules,
  })
}

const pay = {
  when: '[Status] = "Paid" and [Amount] > 0',
  steps: [{ do: "add", table: "Payments", values: { Amount: "= [Amount]" } }],
}

const setStatus = async (page: Page, row: string, name: string) => {
  await cell(page, "Status", row).dblclick()
  await page.getByRole("option", { name, exact: true }).click()
  await expect(cell(page, "Status", row)).toHaveText(name)
  await expect(page.getByRole("option")).toHaveCount(0)
}

test("aturan dengan dua syarat menambah baris di tabel lain", async ({
  page,
}) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  await buildTables(ask)
  await ask("add_rows", {
    table: "Bills",
    rows: [
      { Name: "Rent", Status: "Unpaid", Amount: 500 },
      { Name: "Free", Status: "Unpaid" },
    ],
  })
  await openPage(page, "Bills")
  const dialog = page.getByRole("dialog")
  await openOption(page, "Automations")
  await dialog.getByRole("button", { name: "Add automation" }).click()
  const conditions = dialog.getByRole("group", { name: "Conditions" })
  await pickOption(conditions.getByLabel("Columns"), "Status")
  await pickValues(conditions, "Paid")
  await conditions.getByRole("button", { name: "Add filter" }).click()
  await expect(page.getByRole("option", { name: "Formula" })).toHaveCount(0)
  await page.getByRole("option", { name: "Amount", exact: true }).click()
  const amount = conditions.getByRole("group", { name: "Amount filter" })
  await pickOption(amount.getByLabel("Condition"), ">")
  await amount.getByLabel("Value").fill("0")
  const action = dialog.getByRole("region", { name: "Action 1" })
  await action.getByRole("button", { name: /^Do this/ }).click()
  await expect(page.getByRole("option", { name: "Copy text" })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await chooseAction(
    action.getByRole("button", { name: /^Do this/ }),
    "Add a row to a table"
  )
  await pickOption(action.getByRole("combobox", { name: "Table" }), "Payments")
  await expect(action.getByText("Open the new row")).toHaveCount(0)
  await action.getByRole("button", { name: "Fill a column" }).click()
  await pickOption(action.getByLabel("Column to fill"), "Amount")
  await action.getByLabel("Value", { exact: true }).fill("500")
  await expect(dialog.getByText("Run again if the row")).toBeVisible()
  await dialog.getByRole("button", { name: "Save" }).click()
  const item = dialog.getByRole("listitem")
  await expect(item).toContainText("When Status is Paid and Amount > 0")
  await expect(item).toContainText("Add a row to a table: Payments")
  await page.keyboard.press("Escape")

  const rows = () => ask("query_rows", { table: "Payments" })
  const reports = page.getByRole("listitem").filter({ hasText: "Automation:" })
  await setStatus(page, "Free", "Paid")
  await setStatus(page, "Rent", "Paid")
  await expect(reports).toHaveCount(1)
  await expect.poll(rows).toContain("1 row")
  expect(await rows()).toContain("500")

  // Bolak-balik tidak mencatatnya dua kali.
  await setStatus(page, "Rent", "Unpaid")
  await setStatus(page, "Rent", "Paid")
  await expectSaved(page)
  expect(await rows()).toContain("1 row")

  // Yang diurungkan boleh berjalan lagi.
  await reports.getByRole("button", { name: "Undo" }).click()
  await expect.poll(rows).not.toContain("500")
  await expectSaved(page)
  await setStatus(page, "Rent", "Unpaid")
  await setStatus(page, "Rent", "Paid")
  await expect.poll(rows).toContain("500")
})

test("agen memicu aturan, dan bisa mengurungkannya", async ({ page }) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  await buildTables(ask, [pay])
  expect(await ask("read_table", { table: "Bills" })).toMatch(
    /When .*Paid.* and .*Amount.*, add a row in “Payments”.*\(once per row\)/
  )
  const rows = () => ask("query_rows", { table: "Payments" })
  // Baris baru yang sudah memenuhinya juga memicunya.
  const added = await ask("add_rows", {
    table: "Bills",
    rows: [
      { Name: "Rent", Status: "Paid", Amount: 500 },
      { Name: "Water", Status: "Paid", Amount: 70 },
      { Name: "Power", Status: "Unpaid", Amount: 90 },
    ],
  })
  expect(added).toContain("Automation ran for 2 rows.")
  expect(await rows()).toContain("2 rows")
  await ask("undo", { change: undoId(added) })
  expect(await rows()).not.toContain("500")

  await ask("add_rows", {
    table: "Bills",
    rows: [{ Name: "Gas", Status: "Unpaid", Amount: 30 }],
  })
  const set = (Status: string) =>
    ask("update_rows", {
      table: "Bills",
      rows: [{ row: "Gas", values: { Status } }],
    })
  expect(await set("Paid")).toContain("Automation:")
  await set("Unpaid")
  // Aturan yang ditulis ulang dengan isi yang sama tetap ingat.
  const extra = { when: "[Amount] > 1000", set: { Status: "Unpaid" } }
  await ask("update_table", { table: "Bills", rules: [extra, pay] })
  expect(await set("Paid")).not.toContain("Automation")
  expect(await rows()).toContain("1 row")

  // Dengan "again", setiap kali.
  await ask("update_table", {
    table: "Bills",
    rules: [{ ...pay, again: true }],
  })
  await set("Unpaid")
  expect(await set("Paid")).toContain("Automation:")
  expect(await rows()).toContain("2 rows")

  for (const [rule, message] of [
    [{ when: '[Status] = "Paid"' }, "needs “set” or “steps”"],
    [{ set: { Amount: 1 } }, "needs “when”"],
    [
      { on: "add", steps: [{ do: "copy", text: "a" }] },
      "nobody is looking when it runs",
    ],
  ] as const) {
    expect(
      await refused("update_table", { table: "Bills", rules: [rule] })
    ).toContain(message)
  }
})

test("aturan baris baru di dua tabel tidak saling memicu selamanya", async ({
  page,
}) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  await buildTables(ask)
  const adds = (table: string) => ({
    on: "add",
    set: { Amount: 7 },
    steps: [{ do: "add", table }],
  })
  await ask("update_table", { table: "Bills", rules: [adds("Payments")] })
  await ask("update_table", { table: "Payments", rules: [adds("Bills")] })
  // Bills → Payments → Bills, lalu berhenti.
  await ask("add_rows", { table: "Bills", rows: [{ Name: "Rent" }] })
  expect(await ask("query_rows", { table: "Bills" })).toContain("2 rows")
  expect(await ask("query_rows", { table: "Payments" })).toContain("1 row")

  // Di aplikasinya pun begitu.
  await openPage(page, "Payments")
  await page.getByRole("button", { name: "New", exact: true }).first().click()
  await expect
    .poll(() => ask("query_rows", { table: "Payments" }))
    .toContain("3 rows")
  await expect
    .poll(() => ask("query_rows", { table: "Bills" }))
    .toContain("3 rows")
  await expectSaved(page)
  expect(await ask("query_rows", { table: "Payments" })).toContain("3 rows")
})
