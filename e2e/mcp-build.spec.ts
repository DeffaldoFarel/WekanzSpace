import { expect } from "@playwright/test"
import { connect } from "../src/lib/baseforge"
import { shiftDay, today } from "../src/lib/calendar"
import { fetchDatabases, updateDatabase } from "../src/lib/databases"
import { saveEverything } from "../src/lib/documents"
import { fetchPages } from "../src/lib/pages"
import { changeColumn, lockTable } from "../src/lib/table"
import { agent, closeAgents } from "./agent"
import { cell, editor, makeKey, openPage, register, test } from "./helpers"

// Agen membangun halaman lengkap dari nol, hanya dengan alatnya sendiri.

test.afterEach(closeAgents)

const undoId = (text: string) => {
  const id = text.match(/call undo with change: (\S+)/)?.[1]
  expect(id, text).toBeTruthy()
  return id!
}
/** ID pertama di dalam kurung. */
const idIn = (text: string) => text.match(/\(([\w-]+)\)/)![1]

const money = { type: "number", format: "currency", currency: "IDR" }

type Ask = Awaited<ReturnType<typeof agent>>["ask"]

/** Tagihan, pembayaran, dan investasi seperti di halaman Finance. */
async function buildFinance(ask: Ask) {
  const home = idIn(await ask("create_page", { title: "Finance", icon: "💰" }))
  const bills = idIn(
    await ask("create_table", {
      title: "Bills",
      parent: home,
      columns: [
        { name: "Bill", type: "title" },
        { name: "Amount", ...money },
        {
          name: "Type",
          type: "select",
          options: ["Subscription", { name: "Installment", color: "orange" }],
          initial: "Subscription",
        },
        { name: "Due day", type: "number" },
        {
          name: "Due date",
          type: "formula",
          formula: "adddays(adddays(today(), 1 - day(today())), [Due day] - 1)",
        },
      ],
    })
  )
  const payments = idIn(
    await ask("create_table", {
      title: "Bill payments",
      parent: home,
      columns: [
        { name: "Paid", ...money },
        { name: "On", type: "date", initial: "= today()" },
        {
          name: "Bill",
          type: "relation",
          relation: { table: "Bills", reverse: "Payments" },
        },
        {
          name: "Kind",
          type: "rollup",
          rollup: { through: "Bill", column: "Type", calculation: "show" },
        },
      ],
      views: [
        { type: "table", name: "All payments", totals: { Paid: "sum" } },
        {
          type: "pivot",
          name: "By month",
          by: "Kind",
          then_by: "On",
          then_per: "month",
          value: "Paid",
          calculation: "sum",
        },
      ],
    })
  )
  const updated = await ask("update_table", {
    table: "Bills",
    add: [
      {
        name: "Total paid",
        type: "rollup",
        rollup: { through: "Payments", column: "Paid", calculation: "sum" },
        format: "currency",
        currency: "IDR",
        after: "Amount",
      },
      {
        name: "Status",
        type: "formula",
        formula:
          'if([Total paid] >= [Amount], "Paid", if([Due date] < today(), "Overdue", "Unpaid"))',
        after: "Bill",
      },
      {
        name: "Pay",
        type: "button",
        steps: [
          {
            do: "add",
            table: "Bill payments",
            link: "Payments",
            values: { Name: "= [Bill]", Paid: "= [Amount]", On: "= today()" },
          },
        ],
        look: { color: "green", disable_if: '[Status] = "Paid"' },
      },
    ],
  })
  return { home, bills, payments, updated }
}

test("membangun halaman Finance dari nol", async ({ page }) => {
  const key = await makeKey(await register(page), "write")
  const { ask, refused } = await agent(key)
  const { home, bills, payments, updated } = await buildFinance(ask)
  expect(updated).toContain("[Total paid]: rollup: sum of Paid over [Payments]")
  expect(updated).toContain(
    `add a row in “Bill payments” (${payments}) linked through [Payments] with [Name] = [Bill], [Paid] = [Amount], [On] = today()`
  )
  expect(updated).toContain('off when [Status] = "Paid"')

  // Hari ke-31 tidak pernah terlewat, pada tanggal berapa pun tes ini jalan.
  await ask("add_rows", {
    table: bills,
    rows: [
      { Bill: "Rent", Amount: 2_000_000, "Due day": 31 },
      { Bill: "Phone", Amount: 150_000, "Due day": 31 },
      { Bill: "Laptop", Amount: 900_000, Type: "Installment", "Due day": 31 },
    ],
  })
  const view = await ask("set_view", {
    table: bills,
    name: "To pay",
    type: "table",
    where: '[Status] != "Paid" and [Type] = "Subscription"',
    sort: [{ column: "Amount", direction: "desc" }],
    columns: ["Bill", "Status", "Amount", "Pay"],
    totals: { Amount: "sum" },
    colors: [{ where: "[Amount] > 1000000", color: "red", column: "Amount" }],
    first: true,
  })
  const toPay = view.match(/“To pay” \(([\w-]+)\)/)![1]
  expect(view).toContain(
    'where [Status] != "Paid" and [Type] = "Subscription"; sorted by [Amount] desc; totals: [Amount] sum; red [Amount] when [Amount] > 1000000'
  )
  const chart = (
    await ask("set_view", {
      table: bills,
      name: "Per type",
      type: "chart",
      chart: "pie",
      by: "Type",
      value: "Amount",
      calculation: "sum",
    })
  ).match(/“Per type” \(([\w-]+)\)/)![1]
  const pivot = (await ask("read_table", { table: payments })).match(
    /“By month” \(([\w-]+)\)/
  )![1]
  await ask("edit_page", {
    page: home,
    append: `Left <formula value="sumif([Bills.Amount], [Bills.Status] != &quot;Paid&quot;)" format="&#123;&quot;style&quot;:&quot;currency&quot;,&quot;currency&quot;:&quot;IDR&quot;&#125;"/>
<database table="${bills}" view="${toPay}"/>
<database table="${bills}" view="${chart}"/>
<database table="${payments}" view="${pivot}"/>`,
  })

  // Di aplikasi semuanya langsung bisa dipakai.
  await page.reload()
  await openPage(page, "Finance")
  const total = editor(page).locator(".inline-formula")
  await expect(total).toHaveText(/3,050,000/)
  await expect(cell(page, "Status", "Rent")).toHaveText("Unpaid")
  await expect(cell(page, "Amount", "Laptop")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^Amount calculation: Sum/ })
  ).toContainText("2,150,000")
  await expect(page.getByText("Sum Amount by Type").first()).toBeVisible()
  await expect(
    page.getByText(/Sum Paid by Kind and month/).first()
  ).toBeVisible()

  // Tabel yang diurungkan ikut membawa kolom baliknya.
  const extra = await ask("create_table", {
    title: "Notes",
    columns: [
      {
        name: "Bill",
        type: "relation",
        relation: { table: "Bills", reverse: "Notes" },
      },
    ],
  })
  expect(extra).toContain(`Also changed: “Bills” (${bills})`)
  expect(await ask("read_table", { table: bills })).toContain("[Notes]")
  await ask("undo", { change: undoId(extra) })
  expect(await ask("read_table", { table: bills })).not.toContain("[Notes]")
  await refused("read_table", { table: "Notes" })

  // Tombolnya menambah pembayaran yang terhubung.
  await cell(page, "Pay", "Rent").click()
  await expect(total).toHaveText(/1,050,000/)
  await expect(cell(page, "Amount", "Rent")).toHaveCount(0)
  const paid = await ask("query_rows", { table: payments })
  expect(paid).toContain(`Rent,2000000,${today()}`)
  expect(
    await ask("query_rows", { table: payments, view: "By month" })
  ).toMatch(/Subscription.*2,000,000/)
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("catatan kolom ditulis, dibaca, dan dihapus agen", async ({ page }) => {
  const email = await register(page)
  const { ask } = await agent(await makeKey(email, "write"))
  await ask("create_table", {
    title: "Nota",
    columns: [{ name: "Total", type: "number", note: "without VAT" }],
  })
  expect(await ask("read_table", { table: "Nota" })).toContain(
    "note: “without VAT”"
  )
  await ask("update_table", {
    table: "Nota",
    change: [{ column: "Total", note: "" }],
  })
  expect(await ask("read_table", { table: "Nota" })).not.toContain("note:")
})

test("mengubah susunan tabel, lalu mengurungkannya", async ({ page }) => {
  const key = await makeKey(await register(page), "write")
  const { ask, refused } = await agent(key)
  const table = idIn(
    await ask("create_table", {
      title: "Tasks",
      columns: [
        {
          name: "Status",
          type: "select",
          options: ["Todo", "Doing", "Done"],
          initial: "Todo",
        },
        { name: "Effort", type: "text" },
        { name: "Due", type: "date" },
        { name: "Done on", type: "date", hidden: true },
        { name: "Note", type: "text" },
      ],
      views: [
        { type: "table", name: "All" },
        {
          type: "board",
          name: "Board",
          by: "Status",
          where: '[Status] != "Done"',
        },
      ],
      rules: [{ when: '[Status] = "Done"', set: { "Done on": "= today()" } }],
    })
  )
  await ask("add_rows", {
    table,
    rows: [
      { Name: "Write", Effort: "3", Note: "long" },
      { Name: "Read", Effort: "a lot" },
      { Name: "Rest", Effort: "5", Status: "Doing" },
    ],
  })
  const before = await ask("read_table", { table })
  expect(before).toContain(
    '- When [Status] = "Done", set [Done on] to = today()'
  )
  expect(before).toContain("hides [Done on]")
  const rows = await ask("query_rows", { table })

  // Yang mengosongkan isi dihitung dulu.
  const input = {
    table,
    add: [
      { name: "Days left", type: "formula", formula: "days(today(), [Due])" },
      { name: "No", type: "serial", prefix: "T", after: "" },
    ],
    change: [
      { column: "Effort", name: "Points", type: "number" },
      {
        column: "Status",
        options: ["Todo", { name: "Finished", was: "Done", color: "green" }],
      },
      { column: "Due", remind: { days: 1, until: '[Status] = "Finished"' } },
    ],
    remove: ["Note"],
  }
  const asked = await ask("update_table", input)
  expect(asked).toContain(
    "Nothing has been saved. This would clear 3 filled cells"
  )
  expect(asked).toContain("[Status] loses “Doing”: 1 cell")
  expect(asked).not.toContain("undo")
  expect(await ask("read_table", { table })).toBe(before)

  const saved = await ask("update_table", { ...input, confirm_cells: 3 })
  expect(saved).toContain("[Points]: number")
  expect(saved).toContain('until [Status] = "Finished"')
  const after = await ask("read_table", { table })
  expect(after).toContain('- When [Status] = "Finished", set')
  expect(after).not.toContain("[Note]")
  const changed = await ask("query_rows", { table })
  expect(changed).toMatch(/T-1/)
  expect(changed).toMatch(/Write.*,3,/)
  expect(changed).not.toContain("a lot")

  // Yang diganti pengguna setelahnya tetap.
  await connect(key)
  await Promise.all([fetchPages(), fetchDatabases()])
  updateDatabase(
    table,
    changeColumn("title", () => ({ name: "Task" }))
  )
  await saveEverything()
  await ask("undo", { change: undoId(saved) })
  expect(await ask("read_table", { table })).toBe(
    before.replace("[Name]", "[Task]")
  )
  expect(await ask("query_rows", { table })).toBe(rows.replace("Name", "Task"))

  // Tampilan: diubah, dibuang, dan dikembalikan.
  const gone = await ask("set_view", { table, view: "Board", remove: true })
  expect(await ask("read_table", { table })).not.toContain("Board")
  await ask("undo", { change: undoId(gone) })
  expect(await ask("read_table", { table })).toContain("“Board”")
  const dated = await ask("set_view", {
    table,
    view: "Board",
    type: "calendar",
  })
  expect(dated).toContain("calendar; by [Due]")
  const recent =
    'within([Due], "last 7 days") and ([Status] = "Todo" or [Status] = "Doing")'
  expect(
    await ask("set_view", { table, view: "All", where: recent })
  ).toContain(`where ${recent}`)
  await ask("set_view", { table, view: "All", where: "", limit: 25 })

  // Tabel yang dikunci.
  updateDatabase(table, lockTable("setup"))
  await saveEverything()
  for (const [name, more] of [
    ["update_table", { remove: ["Due"] }],
    ["set_view", { view: "All", name: "Lain" }],
  ] as const) {
    expect(await refused(name, { table, ...more })).toContain("is locked")
  }
  const points = { name: "T", type: "relation" }
  expect(
    await refused("create_table", {
      title: "Lain",
      columns: [{ ...points, relation: { table, reverse: "Balik" } }],
    })
  ).toContain("is locked")
  expect(await ask("list_pages")).not.toContain("Lain")
})

test("cara kolom ditampilkan, status, dan relasi satu baris", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const { ask, refused } = await agent(key)
  await ask("create_table", {
    title: "Clients",
    columns: [{ name: "City", type: "text" }],
  })
  await ask("add_rows", {
    table: "Clients",
    rows: [{ Name: "Andi" }, { Name: "Bela" }],
  })
  await ask("create_table", {
    title: "Jobs",
    columns: [
      { name: "Due", type: "date", display: { date: "dmy", time: "24" } },
      {
        name: "Price",
        ...money,
        display: { symbol: "after", decimals: 2 },
      },
      {
        name: "Chapters",
        type: "number",
        format: "progress",
        max: 12,
        display: { look: "ring", color: "green" },
      },
      { name: "Mood", type: "number", format: "slider", min: 1, max: 5 },
      {
        name: "Score",
        type: "number",
        format: "rating",
        max: 7,
        display: { icon: "heart" },
      },
      {
        name: "Stage",
        type: "status",
        options: [
          { name: "Dropped", group: "done" },
          { name: "New", group: "todo" },
          { name: "Working", group: "progress" },
        ],
      },
      {
        name: "Tags",
        type: "multi",
        options: ["Zebra", "Apple"],
        sort_options: "asc",
      },
      { name: "Mail", type: "email" },
      { name: "Phone", type: "phone" },
      { name: "Active", type: "checkbox", display: { checkbox: "toggle" } },
      {
        name: "Client",
        type: "relation",
        relation: { table: "Clients" },
        one_row: true,
      },
    ],
  })
  const table = await ask("read_table", { table: "Jobs" })
  for (const line of [
    "[Due]: date; dates shown as dmy, time 24",
    "in IDR; 2 decimals; symbol after",
    "shown as progress; max 12; ring; green",
    "shown as slider; min 1; max 5",
    "shown as rating; max 7; icon heart",
    "status, one of New (todo) | Working (progress) | Dropped (done)",
    "one or more of Apple | Zebra; options sorted asc",
    "[Mail]: email",
    "[Active]: checkbox; display toggle",
    "rows of “Clients”",
    "at most one row",
  ]) {
    expect(table).toContain(line)
  }

  const row = {
    Name: "Site",
    Due: "2026-12-05 14:30",
    Price: 2500,
    Chapters: 3,
    Mood: 9,
    Stage: "Working",
    Mail: "budi@contoh.com",
    Client: "Andi",
  }
  expect(
    await refused("add_rows", {
      table: "Jobs",
      rows: [{ ...row, Client: ["Andi", "Bela"] }],
    })
  ).toContain("one row at most")
  await ask("add_rows", { table: "Jobs", rows: [row] })
  await openPage(page, "Jobs")
  await expect(cell(page, "Due", "Site")).toHaveText("05/12/2026, 14:30")
  await expect(cell(page, "Price", "Site")).toHaveText(/^2,500.00\sRp$/)
  await expect(cell(page, "Chapters", "Site")).toHaveText("3/12")
  await expect(cell(page, "Mood", "Site")).toHaveText("5")

  // Yang tidak disebut tetap seperti sebelumnya.
  await ask("update_table", {
    table: "Jobs",
    change: [
      { column: "Price", display: { thousands_separator: false } },
      { column: "Client", relation: { table: "Clients", reverse: "Jobs" } },
      { column: "Tags", add_options: ["Mango"] },
      { column: "Stage", type: "select" },
    ],
  })
  const changed = await ask("read_table", { table: "Jobs" })
  expect(changed).toContain(
    "in IDR; 2 decimals; no thousands separator; symbol after"
  )
  expect(changed).toContain("Apple | Mango | Zebra")
  expect(changed).toContain("[Stage]: one of New | Working | Dropped")
  expect(await ask("read_table", { table: "Clients" })).toContain("[Jobs]")

  for (const [change, reason] of [
    [
      { column: "Price", display: { icon: "heart" } },
      "goes with format: rating",
    ],
    [{ column: "Mail", display: { date: "dmy" } }, "are for dates"],
    [
      { column: "Due", display: { checkbox: "toggle" } },
      "is for checkbox columns",
    ],
    [{ column: "Score", max: 11 }, "1 to 10 icons"],
    [{ column: "Mood", min: 8 }, "above its min"],
  ] as const) {
    expect(
      await refused("update_table", { table: "Jobs", change: [change] })
    ).toContain(reason)
  }
})

test("yang salah ditolak sebelum ada yang tersimpan", async ({ page }) => {
  const email = await register(page)
  const { ask, refused } = await agent(await makeKey(email, "write"))
  const table = idIn(
    await ask("create_table", {
      title: "Items",
      columns: [
        { name: "Price", type: "number" },
        { name: "Kind", type: "select", options: ["A", "B"] },
        { name: "Double", type: "formula", formula: "[Price] * 2" },
        { name: "Tags", type: "multi", options: ["x"] },
      ],
      views: [
        { type: "table", where: "[Double] > 10" },
        { type: "list", name: "Compared", where: "[Double] > [Price]" },
      ],
    })
  )
  const before = await ask("read_table", { table })
  const pages = await ask("list_pages")

  const formula = (source: string) => ({
    add: [{ name: "New", type: "formula", formula: source }],
  })
  const button = (step: object) => ({
    add: [{ name: "New", type: "button", steps: [step] }],
  })
  for (const [input, message] of [
    [{ remove: ["Price"] }, "[Double] in “Items”: A column it uses has been"],
    [{ change: [{ column: "Price", type: "text" }] }, "would break something"],
    [{ remove: ["Double"] }, "would break something"],
    [{ remove: ["Name"] }, "can’t be removed"],
    [{ remove: ["Nope"] }, "There’s no “Nope” column. Columns: [Name]"],
    [formula("[Prise] * 2"), "[New]: Formula error: There’s no “Prise”"],
    [formula("[New] + 1"), "ends up reading itself"],
    [{ add: [{ name: "kind", type: "text" }] }, "already has a [Kind] column"],
    [
      { add: [{ name: "New", type: "text", options: ["a"] }] },
      "“options” is only for select, multi columns, not text",
    ],
    [{ add: [{ name: "New", type: "relation" }] }, "needs “relation”"],
    [
      { add: [{ name: "New", type: "number", initial: "banyak" }] },
      "needs a number",
    ],
    [
      { change: [{ column: "Price", initial: '= "a"' }] },
      "[Price] is a number column, but",
    ],
    [
      { change: [{ column: "Double", type: "number" }] },
      "its type can’t be changed",
    ],
    [button({ do: "add", table: "Nope" }), "step 1 (add): There’s no table"],
    [button({ do: "delete", table: "Items" }), "“table” also needs where"],
    [button({ do: "fill", values: { Double: 1 } }), "filled in automatically"],
    [button({ do: "open_link" }), "needs a column with a link, or a url"],
    [
      { rules: [{ when: "[Double] = 4", set: { Kind: "A" } }] },
      "“when” can’t watch [Double]",
    ],
    [
      { rules: [{ when: "[Price] > [Double]", set: { Kind: "A" } }] },
      "with fixed values",
    ],
    [{}, "Say what to do"],
  ] as const) {
    expect(
      await refused("update_table", { table, ...input }),
      JSON.stringify(input)
    ).toContain(message)
  }
  for (const [input, message] of [
    [{ name: "New" }, "A new view needs a type"],
    [{ type: "board", by: "Price" }, "a board needs a select column"],
    [{ type: "calendar" }, "A calendar needs a date column"],
    [{ type: "table", chart: "bar" }, "only for chart views"],
    [{ type: "table", where: '[Kind] = "C"' }, "[Kind] has no “C”. Options"],
    [{ type: "table", where: "[Price]" }, "needs to be true or false"],
    [
      { type: "chart", value: "Price", calculation: "earliest" },
      "“earliest” doesn’t work for [Price]. Calculations: sum",
    ],
    [{ type: "table", name: "table" }, "is already a view of this table"],
  ] as const) {
    expect(
      await refused("set_view", { table, ...input }),
      JSON.stringify(input)
    ).toContain(message)
  }
  expect(
    await refused("create_table", {
      title: "Broken",
      columns: [
        {
          name: "Item",
          type: "relation",
          relation: { table: "Items", reverse: "Broken" },
        },
        { name: "Bad", type: "formula", formula: "sum([Items.Nope])" },
      ],
    })
  ).toContain("[Bad]: Formula error")
  expect(await ask("read_table", { table })).toBe(before)
  expect(await ask("list_pages")).toBe(pages)

  // Tampilan yang ikut berubah disebut.
  await ask("set_view", { table, view: "Compared", remove: true })
  const loose = await ask("update_table", { table, remove: ["Double"] })
  expect(loose).toContain("lost part of their setup: “Table” (filter)")
  await ask("undo", { change: undoId(loose) })
  expect(await ask("read_table", { table })).toContain("where [Double] > 10")

  // Rumus diperiksa tanpa menyimpan apa pun.
  await ask("add_rows", { table, rows: [{ Name: "One", Price: 7 }] })
  expect(
    await ask("check_formula", { table, formula: "= [Price] + 1" })
  ).toContain("- One: 8")
  expect(
    await ask("check_formula", { table, formula: "[Price] > 5" })
  ).toContain("True for 1 of 1 row.")
  expect(await ask("check_formula", { formula: "[Items.Price]" })).toContain(
    "Not valid. Formula error"
  )
  const wrong = await ask("check_formula", { table, formula: "[Prise]" })
  expect(wrong).toContain("Columns of “Items”: [Name], [Price]")
  // Yang salah dijelaskan bersama fungsi yang dipakainya.
  expect(
    await ask("check_formula", { table, formula: "round([Name], 1)" })
  ).toContain("- round(number, decimals): Round to a number of decimals")
  const help = await ask("check_formula", { functions: ["AT", "filter()"] })
  expect(help).toContain("-1 the last. Example: at(list(3, 1, 2), 2)")
  expect(help).toContain("item > 10")
  expect(await refused("check_formula", { functions: ["xlookup"] })).toContain(
    "no xlookup function"
  )
  expect(await refused("check_formula")).toContain("Give a formula")
  expect(
    await ask("calculate", {
      formula: 'join(filter(list(5, 12, 20), item > 10 and index < 3), "-")',
    })
  ).toBe("12")

  // Kontrol di sebuah halaman ikut dikenali.
  await ask("create_page", {
    title: "Panel",
    markdown: 'Batas <control kind="number" name="Limit" value="5"/>',
  })
  const panel = { page: "Panel" }
  expect(
    await ask("check_formula", { ...panel, formula: "[Limit] * 2" })
  ).toContain("now: 10")
  expect(
    await ask("check_formula", {
      ...panel,
      table,
      formula: "[Price] > [Button page.Limit]",
    })
  ).toContain("True for 1 of 1 row.")
  expect(
    await ask("check_formula", { ...panel, formula: "[Limid]" })
  ).toContain("Controls on the page: [Limit]")

  // Kunci yang hanya bisa membaca boleh memeriksa, tidak boleh membangun.
  const reader = await agent(await makeKey(email, "read"))
  expect(await reader.ask("check_formula", { formula: "1 + 1" })).toContain("2")
  for (const [name, input] of [
    ["create_table", { title: "X", columns: [] }],
    ["update_table", { table, add: [{ name: "X", type: "text" }] }],
    ["set_view", { table, type: "list" }],
  ] as const) {
    expect(await reader.refused(name, input), name).toContain("can only read")
  }
  expect(await ask("read_table", { table })).toContain("1 row")
  expect(await ask("list_pages")).not.toContain("table: X")
})

test("tombol dan aturan yang ditulis agen berjalan seperti di aplikasi", async ({
  page,
}) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  const goals = idIn(
    await ask("create_table", {
      title: "Goals",
      columns: [
        { name: "Target", type: "number", initial: 10 },
        {
          name: "Part of",
          type: "relation",
          relation: { table: "this table", reverse: "Parts" },
        },
        { name: "Site", type: "url" },
      ],
      views: [{ type: "table", sub_items: "Part of" }],
    })
  )
  const logs = idIn(
    await ask("create_table", {
      title: "Logs",
      columns: [
        { name: "Goal name", type: "text" },
        { name: "Count", type: "number", initial: 1 },
        { name: "Old", type: "checkbox" },
        { name: "Day", type: "date", initial: "= today() - 1" },
      ],
    })
  )
  const steps = await ask("update_table", {
    table: goals,
    add: [
      {
        name: "Raise",
        type: "button",
        steps: [
          { do: "fill", values: { Target: "= [Target] + 5" } },
          {
            do: "change",
            table: "Logs",
            where: "[Goal name] = [Button row.Name] and [Old] = false",
            values: { Count: "= [Count] * [Button row.Target]" },
          },
        ],
        look: { message: '= "Now " + text([Target])', confirm: "" },
      },
      {
        name: "Clean",
        type: "button",
        steps: [
          { do: "delete", table: "Logs", where: "[Old]" },
          { do: "press", button: "Raise" },
        ],
      },
      {
        name: "Visit",
        type: "button",
        steps: [{ do: "open_link", column: "Site" }],
      },
    ],
  })
  expect(steps).toContain(
    `change rows of “Logs” (${logs}) where [Goal name] = [Button row.Name] and [Old] = false: set [Count] to = [Count] * [Button row.Target]`
  )
  expect(steps).toContain("asks first")
  expect(steps).toContain("press [Raise] in this row")
  await ask("add_rows", { table: goals, rows: [{ Name: "Run" }] })
  const added = await ask("add_rows", {
    table: logs,
    rows: [
      { Name: "a", "Goal name": "Run", Count: 2 },
      { Name: "b", "Goal name": "Swim" },
      { Name: "c", "Goal name": "Run", Old: true },
    ],
  })
  expect(added).toContain(`[Day]: ${shiftDay(today(), -1)}`)
  const pressed = await ask("press_button", { button: "Clean", page: "Run" })
  expect(pressed).toContain("[Target]: 10 → 15")
  expect(pressed).toContain("Now 15")
  const left = await ask("query_rows", { table: logs })
  expect(left).toMatch(/a,Run,30/)
  expect(left).toMatch(/b,Swim,1/)
  expect(left).not.toContain("c,Run")
})

test("grafik lengkap dari agen, dan hasilnya terbaca kembali", async ({
  page,
}) => {
  const email = await register(page)
  const { ask, refused } = await agent(await makeKey(email, "write"))
  const table = idIn(
    await ask("create_table", {
      title: "Spending",
      columns: [
        { name: "Date", type: "date" },
        { name: "Kind", type: "select", options: ["Food", "Home"] },
        { name: "Out", type: "number" },
        { name: "In", type: "number" },
      ],
    })
  )
  await ask("add_rows", {
    table,
    rows: [
      { Name: "a", Date: "2026-10-02", Kind: "Food", Out: 30, In: 100 },
      { Name: "b", Date: "2026-10-05", Kind: "Home", Out: 50, In: 10 },
      { Name: "c", Date: "2026-11-09", Kind: "Food", Out: 20, In: 40 },
    ],
  })
  const chart = { table, view: "Money" }
  const made = await ask("set_view", {
    table,
    name: "Money",
    type: "chart",
    chart: "bar",
    by: "Date",
    per: "month",
    then_by: "Kind",
    value: "Out",
    calculation: "sum",
    chart_options: { target: 60, running: true },
  })
  expect(made).toContain("bar chart, Running sum Out by month and Kind")
  expect(made).toContain("target 60")
  const rows = await ask("query_rows", chart)
  expect(rows).toContain("October 2026,30,50,80")
  expect(rows).toContain("November 2026,50,50,100")
  expect(rows).toContain("Target: 60")

  await ask("set_view", {
    ...chart,
    then_by: "",
    chart_options: { second_value: "In", running: false, target: null },
  })
  const two = await ask("query_rows", chart)
  expect(two).toContain("Sum Out and Sum In by month")
  expect(two).toContain("October 2026,80,110")
  expect(two).not.toContain("Target")

  await ask("set_view", {
    ...chart,
    by: "Kind",
    chart_options: { second_value: "", hide: ["Home"], color: "per_group" },
  })
  expect(await ask("query_rows", chart)).toContain("1 group hidden.")
  await ask("set_view", {
    ...chart,
    chart: "scatter",
    chart_options: { x: "In" },
  })
  expect(await ask("query_rows", chart)).toContain("Out by In")
  await ask("set_view", {
    ...chart,
    chart: "number",
    chart_options: { compare: { date: "Date", per: "year", whole: true } },
  })
  expect(await ask("query_rows", chart)).toContain("compared with")

  for (const [input, message] of [
    [{ chart: "pie", then_by: "Kind" }, "can’t be split"],
    [{ chart: "bar", chart_options: { x: "In" } }, "only for a scatter"],
    [
      {
        chart: "bar",
        chart_options: { compare: { date: "Date", per: "day" } },
      },
      "only for a number chart",
    ],
    [{ chart: "bar", chart_options: { hide: ["Nope"] } }, "has no option"],
  ] as const) {
    expect(
      await refused("set_view", { ...chart, ...input }),
      JSON.stringify(input)
    ).toContain(message)
  }
})
