import { expect } from "@playwright/test"
import { repeatId } from "../src/lib/automation"
import { connect } from "../src/lib/baseforge"
import { pressButton } from "../src/lib/buttons"
import { shiftDay, today } from "../src/lib/calendar"
import {
  createDatabase,
  fetchDatabases,
  updateDatabase,
} from "../src/lib/databases"
import { saveEverything } from "../src/lib/documents"
import { createPage, fetchPages } from "../src/lib/pages"
import { NOWHERE } from "../src/lib/schedule"
import { changeRepeats, lockTable } from "../src/lib/table"
import { createRowFromTemplate } from "../src/lib/templates"
import { agent, closeAgents, column } from "./agent"
import { cell, editor, makeKey, openPage, register, test } from "./helpers"

// Yang berjalan sendiri, tombol dan kontrol di halaman, serta tampilannya,
// dibuat agen dengan alatnya sendiri.

test.afterEach(closeAgents)

const undoId = (text: string) => {
  const id = text.match(/call undo with change: (\S+)/)?.[1]
  expect(id, text).toBeTruthy()
  return id!
}
/** ID pertama di dalam kurung. */
const idIn = (text: string) => text.match(/\(([\w-]+)\)/)![1]

const bills = {
  title: "Bills",
  columns: [
    { name: "Amount", type: "number" },
    { name: "Status", type: "select", options: ["Unpaid", "Late", "Paid"] },
    { name: "Due", type: "date" },
  ],
}

test("template baris berulang menurut jadwalnya", async ({ page }) => {
  const key = await makeKey(await register(page), "write")
  const { ask, refused } = await agent(key)
  const table = idIn(await ask("create_table", bills))
  const now = today()

  const made = await ask("set_row_template", {
    table,
    name: "Rent",
    icon: "house blue",
    values: { Amount: 1_200_000, Status: "Unpaid" },
    markdown: "Transfer before noon",
    repeat: { every: "month", from: now, date_column: "Due" },
  })
  const template = idIn(made)
  expect(made).toContain("It repeats: Monthly")
  expect(await ask("read_table", { table })).toMatch(
    /Monthly.*\n?.*Rent|Rent.*Monthly/
  )
  const read = await ask("read_page", { page: template })
  expect(read).toContain("Template of the table “Bills”")
  expect(read).toContain("[Amount]: 1200000")
  expect(read).toContain("Transfer before noon")
  expect(read).toContain("icon house blue")

  // Barisnya dibuat saat aplikasinya dibuka, sekali saja.
  await page.reload()
  await openPage(page, "Bills")
  await expect(cell(page, "Amount", "Rent")).toHaveText(/1,?200,?000/)
  await expect
    .poll(() => ask("query_rows", { table }))
    .toContain(`Rent,1200000,Unpaid,${now}`)
  expect(await ask("query_rows", { table })).toContain("1 row")

  const changed = await ask("set_row_template", {
    table,
    template: "Rent",
    name: "House rent",
    values: { Amount: 1_300_000 },
    repeat: { every: "week", on: ["monday", "friday"], interval: 2 },
  })
  expect(changed).toContain("2 weeks")
  await ask("undo", { change: undoId(changed) })
  const before = await ask("read_table", { table })
  expect(before).toContain("Rent")
  expect(before).not.toContain("House rent")
  expect(before).toContain("Monthly")

  const stopped = await ask("set_row_template", {
    table,
    template,
    repeat: null,
  })
  expect(stopped).toContain("no longer repeats")
  expect(await ask("read_table", { table })).not.toContain("Monthly")

  for (const [input, reason] of [
    [{}, "needs a name"],
    [{ name: "rent" }, "already a template"],
    [{ template: "Rent", markdown: "x" }, "edit_page"],
    [{ name: "A", repeat: {} }, "needs every"],
    [{ name: "A", repeat: { every: "day", on: ["monday"] } }, "only for every"],
    [{ name: "A", repeat: { every: "day", from: "besok" } }, "a date like"],
    [
      { name: "A", repeat: { every: "day", date_column: "Amount" } },
      "not a date column",
    ],
    [{ name: "A", values: { Status: "Lunas" } }, "has no “Lunas”"],
    [{ name: "A", icon: "tidakada" }, "There’s no icon"],
  ] as const) {
    expect(await refused("set_row_template", { table, ...input })).toContain(
      reason
    )
  }
  expect(await ask("read_table", { table })).not.toContain("A (")

  await connect(key)
  await Promise.all([fetchPages(), fetchDatabases()])
  updateDatabase(table, lockTable("rows"))
  await saveEverything()
  expect(await refused("set_row_template", { table, name: "B" })).toContain(
    "is locked"
  )
  expect(
    await refused("set_schedule", { table, schedule: "x", remove: true })
  ).toContain("is locked")
})

test("otomasi berjadwal ditulis, diubah, dan dijalankan", async ({ page }) => {
  const key = await makeKey(await register(page), "write")
  const { ask, refused } = await agent(key)
  const table = idIn(await ask("create_table", bills))
  await ask("add_rows", {
    table,
    rows: [
      { Name: "Water", Status: "Unpaid", Due: shiftDay(today(), -1) },
      { Name: "Power", Status: "Unpaid", Due: shiftDay(today(), 5) },
    ],
  })
  const late = {
    do: "change",
    table: "this table",
    where: '[Status] = "Unpaid" and [Due] < today()',
    values: { Status: "Late" },
  }
  const made = await ask("set_schedule", {
    table,
    name: "Mark late",
    every: "day",
    time: "7:05",
    steps: [late, { do: "add", table: "Bills", values: { Name: "Check" } }],
  })
  expect(made).toContain("Every day at")
  expect(made).toContain("Run in the background")
  const line = (await ask("read_table", { table }))
    .split("\n")
    .find((l) => l.includes("Schedule “Mark late”"))!
  expect(line).toContain(
    'change rows of this table where [Status] = "Unpaid" and [Due] < today(): set [Status] to Late, then add a row to this table with [Name] = Check'
  )
  const changed = await ask("set_schedule", {
    table,
    schedule: "mark late",
    every: "week",
    on: ["monday"],
    off: true,
  })
  expect(changed).toContain("(off)")
  expect(changed).toContain("Monday")
  await ask("undo", { change: undoId(changed) })
  expect(await ask("read_table", { table })).toContain(line)

  for (const [input, reason] of [
    [{ name: "x" }, "needs name, every, and steps"],
    [{ name: "Mark late", every: "day", steps: [late] }, "already a schedule"],
    [{ name: "x", every: "week", steps: [late] }, "needs on"],
    [{ name: "x", every: "month", steps: [late] }, "needs day"],
    [{ name: "x", every: "day", time: "25:00", steps: [late] }, "a time like"],
    [
      { name: "x", every: "day", steps: [{ do: "copy", text: "a" }] },
      "nobody is looking",
    ],
    [
      { name: "x", every: "day", steps: [{ do: "fill", values: {} }] },
      "no row of its own",
    ],
    [
      { name: "x", every: "day", steps: [{ do: "delete" }] },
      "there is no row here",
    ],
    [
      {
        name: "x",
        every: "day",
        steps: [
          { do: "add", table: "Bills", values: { Amount: "= [Amount]" } },
        ],
      },
      "Amount",
    ],
    [{ schedule: "lain", remove: true }, "There’s no schedule"],
  ] as const) {
    expect(await refused("set_schedule", { table, ...input })).toContain(reason)
  }

  // Dijalankan seperti oleh server.
  await connect(key)
  await fetchPages()
  const { automations } = (await fetchDatabases()).find((d) => d.id === table)!
  const [{ id, steps, days, time }, ...others] = automations!.schedules!
  expect(others).toHaveLength(0)
  expect({ days, time }).toEqual({ days: [], time: "07:05" })
  const result = await pressButton(NOWHERE, { id, steps })
  expect(result.error).toBeUndefined()
  await saveEverything()
  const rows = await ask("query_rows", { table })
  expect(rows).toMatch(/Water,,Late/)
  expect(rows).toMatch(/Power,,Unpaid/)
  expect(rows).toContain("Check")

  await ask("set_schedule", { table, schedule: "Mark late", remove: true })
  expect(await ask("read_table", { table })).not.toContain("Mark late")
})

test("kontrol dan tombol di halaman dipakai di aplikasi", async ({ page }) => {
  const key = await makeKey(await register(page), "write")
  const { ask, refused } = await agent(key)
  const table = idIn(await ask("create_table", bills))
  await ask("add_rows", {
    table,
    rows: [
      { Name: "Water", Amount: 5, Status: "Unpaid", Due: today() },
      { Name: "Old", Amount: 7, Status: "Paid", Due: "2020-01-05" },
    ],
  })
  const home = idIn(
    await ask("create_page", {
      title: "Panel",
      markdown: [
        'Cost <control kind="number" name="Cost" value="25"/>',
        '<control kind="range" name="Period" value="this-year" filters="Bills.Due"/> <control kind="select" name="State" options="Unpaid|Paid"/> <control kind="relation" name="Pick" table="Bills" value="Old"/>',
        'Twice <formula value="[Cost] * 2"/>',
        '<button label="Add bill"/>',
        `<database table="${table}"/>`,
      ].join("\n"),
    })
  )
  expect(await ask("read_page", { page: home })).toContain("not set up yet")
  const set = await ask("set_button", {
    page: home,
    button: "Add bill",
    steps: [
      {
        do: "add",
        table: "Bills",
        values: { Name: "New", Amount: "= [Cost]", Due: "= today()" },
      },
      {
        do: "change",
        table: "Bills",
        where: "[Amount] < [Button page.Cost]",
        values: { Amount: "= [Amount] + [Button page.Cost]" },
      },
      { do: "set_control", control: "Cost", value: "= [Cost] + 1" },
    ],
    look: { color: "green" },
  })
  expect(set).toContain("[Amount] = [Cost]")
  expect(set).toContain("where [Amount] < [Button page.Cost]")
  const second = await ask("set_button", {
    page: home,
    label: "Start over",
    steps: [{ do: "reset_controls" }, { do: "press", button: "Add bill" }],
  })
  const read = await ask("read_page", { page: home })
  expect(read).toContain(
    "reset all controls on this page, then press “Add bill”"
  )
  // Yang tidak diubah tetap persis sama.
  const control = read.match(/<control[^>]*name="Period"[^>]*>/)![0]
  await ask("edit_page", {
    page: home,
    old_text: "Twice",
    new_text: "Two times",
  })
  expect(await ask("read_page", { page: home })).toContain(control)

  await page.reload()
  await openPage(page, "Panel")
  // Rentangnya menyaring tabel di halaman itu.
  await expect(cell(page, "Amount", "Water")).toHaveText("5")
  await expect(cell(page, "Amount", "Old")).toHaveCount(0)
  const twice = editor(page).locator(".inline-formula")
  await expect(twice).toHaveText("50")
  await editor(page).getByRole("button", { name: "Add bill" }).click()
  await expect(cell(page, "Amount", "New")).toHaveText("25")
  await expect(cell(page, "Amount", "Water")).toHaveText("30")
  await expect(twice).toHaveText("52")
  await expect(page.getByRole("alert")).toHaveCount(0)

  // Isi halamannya sudah berubah, jadi tombolnya tidak dikembalikan diam-diam.
  await expect
    .poll(async () => (await ask("read_page", { page: home })).includes('"26"'))
    .toBe(true)
  await refused("undo", { change: undoId(second) })

  const append = (markdown: string) => ({ page: home, append: markdown })
  for (const [markdown, reason] of [
    ['<control kind="apa" name="A"/>', "no kind “apa”"],
    ['<control kind="select" name="A"/>', "needs options"],
    ['<control kind="select" name="A" options="x" value="y"/>', "options: x"],
    ['<control kind="slider" name="A" value="200"/>', "from 0 to 100"],
    ['<control kind="range" name="A" value="kapan"/>', "this-month"],
    ['<control kind="time" name="A" value="25:00"/>', "a time like"],
    ['<control kind="relation" name="A"/>', "needs table"],
    ['<control kind="relation" name="A" table="Bills" value="Z"/>', "“Z”"],
    ['<control kind="range" name="A" filters="Bills.Amount"/>', "can’t filter"],
    ['<control kind="range" name="A" filters="Bills.Entah"/>', "Entah"],
    ['<control kind="number" name="A" formula="today()"/>', "gives a date"],
  ] as const) {
    const answer = await refused("edit_page", append(markdown))
    expect(answer).toContain(reason)
    expect(answer).toContain("Control “A”")
  }
  for (const [input, reason] of [
    [{ label: "x" }, "needs label and steps"],
    [{ button: "Entah", steps: [] }, "has no “Entah” button"],
    [
      { button: "Add bill", steps: [{ do: "press", button: "Add bill" }] },
      "no other “Add bill”",
    ],
    [
      { label: "x", steps: [{ do: "set_control", control: "Z", value: 1 }] },
      "Controls: Cost, Period, State, Pick",
    ],
    [
      { label: "x", steps: [{ do: "fill", values: { Amount: 1 } }] },
      "no row of its own",
    ],
  ] as const) {
    expect(await refused("set_button", { page: home, ...input })).toContain(
      reason
    )
  }
  expect(await refused("set_button", { page: table, label: "x" })).toContain(
    "use update_table"
  )
})

test("nama baris, kartu galeri, sampul, ikon, dan template halaman", async ({
  page,
}) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  const shops = await ask("create_table", {
    title: "Shops",
    icon: "store",
    columns: [
      { name: "Code", type: "text", names_rows: true },
      { name: "Photo", type: "file" },
    ],
    views: [
      {
        type: "gallery",
        name: "Cards",
        cards: { image: "Photo", size: "large", icon: false, layout: "list" },
        open_in: "center",
        limit: 25,
      },
    ],
  })
  const table = idIn(shops)
  await ask("add_rows", { table, rows: [{ Name: "Ana", Code: "A-1" }] })
  const read = await ask("read_table", { table })
  expect(read).toContain("names the rows everywhere")
  expect(read).toContain("cards with [Photo], large, no icon, list layout")
  expect(read).toContain("opens rows in center")
  expect(read).toContain("loads 25 at a time")
  expect(await ask("list_pages", { show: "recent" })).toContain("A-1")
  await ask("update_table", {
    table,
    change: [{ column: "Code", names_rows: false }],
  })
  expect(await ask("read_table", { table })).not.toContain("names the rows")
  for (const [input, reason] of [
    [{ type: "gallery", cards: { image: "Code" } }, "file column"],
    [{ type: "table", open_in: "full" }, "open_in"],
  ] as const) {
    expect(await refused("set_view", { table, ...input })).toContain(reason)
  }

  const plan = idIn(
    await ask("create_page", {
      title: "Trip plan",
      icon: "plane blue",
      cover: "Ocean",
      markdown: "Pack",
      is_template: true,
    })
  )
  expect(await ask("read_page", { page: plan })).toMatch(
    /template.*icon plane blue.*cover Ocean/
  )
  const trip = idIn(
    await ask("create_page", { title: "Bali", template: "Trip plan" })
  )
  expect(await ask("read_page", { page: trip })).toContain("Pack")
  const changed = await ask("update_page", {
    page: trip,
    icon: "🏝️",
    cover: "",
  })
  expect(await ask("read_page", { page: trip })).not.toContain("cover")
  await ask("undo", { change: undoId(changed) })
  expect(await ask("read_page", { page: trip })).toContain("cover Ocean")
  await ask("update_page", { page: plan, is_template: false })
  await refused("create_page", { title: "Lagi", template: "Trip plan" })
  for (const [input, reason] of [
    [{ icon: "plane ungu" }, "no icon color"],
    [{ icon: "walet" }, "There’s no icon"],
    [{ cover: "Merah" }, "Dawn"],
  ] as const) {
    expect(await refused("update_page", { page: trip, ...input })).toContain(
      reason
    )
  }

  await page.reload()
  await openPage(page, "Bali")
  await expect(editor(page)).toContainText("Pack")
  await openPage(page, "Shops")
  await expect(page.getByText("Ana").first()).toBeVisible()
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("baris berulang yang terputus di tengah jalan dilengkapi tanggalnya", async ({
  page,
}) => {
  await connect(await makeKey(await register(page), "write"))
  await Promise.all([fetchPages(), fetchDatabases()])
  const table = (await createDatabase(null, { title: "Rutin" }))!.id
  updateDatabase(table, column("tgl", "Due", "date"))
  const template = (await createPage(table, "Sewa", { template: true }))!.id
  const now = today()
  // Barisnya sempat dibuat, tetapi halamannya ditutup sebelum tanggalnya diisi.
  await createRowFromTemplate(
    table,
    template,
    {},
    { id: repeatId(template, now) }
  )
  updateDatabase(
    table,
    changeRepeats(() => [
      {
        template,
        every: "day",
        days: [],
        column: "tgl",
        last: shiftDay(now, -1),
      },
    ])
  )
  await saveEverything()

  await page.reload()
  await openPage(page, "Rutin")
  await expect(cell(page, "Due", "Sewa")).not.toHaveText("")
  await expect(cell(page, "Due", "Sewa")).toHaveCount(1)
})
