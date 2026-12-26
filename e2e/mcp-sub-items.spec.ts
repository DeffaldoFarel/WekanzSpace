import { expect } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import { cell, makeKey, openPage, register, test } from "./helpers"

// Sub-baris dari agen memakai kolom otomatis yang sama dengan di aplikasi.

test.afterEach(closeAgents)

const idIn = (text: string) => text.match(/\(([\w-]+)\)/)![1]
const header = (name: string) => ({ name, exact: true })

test("sub-baris dinyalakan agen dengan kolom yang tersembunyi", async ({
  page,
}) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  const table = idIn(
    await ask("create_table", {
      title: "Tugas",
      columns: [{ name: "Biaya", type: "number" }],
      views: [
        { type: "table", name: "Semua" },
        { type: "table", name: "Dua" },
      ],
    })
  )
  const changed = await ask("set_view", {
    table,
    view: "Semua",
    sub_items: "auto",
  })
  expect(changed).toContain("sub-items through [Parent item]")
  expect(changed).toContain(
    "Added the hidden columns [Parent item] and [Sub-items]"
  )
  await ask("add_rows", { table, rows: [{ Name: "Rumah" }] })
  await ask("add_rows", {
    table,
    rows: [{ Name: "Atap", "Parent item": "Rumah" }],
  })

  await page.reload()
  await openPage(page, "Tugas")
  await expect(
    page.getByRole("button", { name: "Sub-items of Rumah" })
  ).toBeVisible()
  for (const name of ["Parent item", "Sub-items"]) {
    await expect(page.getByRole("columnheader", header(name))).toHaveCount(0)
  }
  // Yang dari agen dan yang dari tombolnya tercatat di kolom yang sama.
  await page.getByRole("button", { name: "Sub-items of Rumah" }).click()
  await expect(cell(page, "Name", "Atap")).toHaveCount(0)
  await page.getByRole("button", { name: "Sub-items of Rumah" }).click()
  await expect(cell(page, "Name", "Atap")).toBeVisible()

  // Tampilan lain memakai pasangan yang sama, bukan membuat yang baru.
  const second = await ask("set_view", {
    table,
    view: "Dua",
    sub_items: "auto",
  })
  expect(second).not.toContain("Added")
  await ask("set_view", { table, view: "Dua", sub_items: "" })
  await ask("set_view", { table, view: "Semua", sub_items: "" })
  await ask("set_view", { table, view: "Dua", sub_items: "auto" })
  const about = await ask("read_table", { table })
  expect(about.match(/- \[Parent item/g)).toHaveLength(1)
  expect(about.match(/sub-items through/g)).toHaveLength(1)
  expect(about).toMatch(/Dua.*sub-items through.*shows \[Name\], \[Biaya\]$/m)

  expect(
    await refused("set_view", { table, view: "Dua", sub_items: "Biaya" })
  ).toContain("relation to this same table")
})

test("tabel baru langsung bertingkat, dan urungkan membuang kolomnya", async ({
  page,
}) => {
  const { ask } = await agent(await makeKey(await register(page), "write"))
  const made = await ask("create_table", {
    title: "Proyek",
    columns: [
      { name: "Parent item", type: "text" },
      { name: "Biaya", type: "number" },
    ],
    views: [
      { type: "table", columns: ["Biaya"], sub_items: "auto" },
      { type: "list", name: "Daftar" },
    ],
  })
  // Nama yang sudah dipakai tidak ditimpa.
  expect(made).toContain("sub-items through [Parent item 2]")
  expect(made.match(/shows \[Name\], \[Biaya\]$/gm)).toHaveLength(2)

  const plain = idIn(
    await ask("create_table", {
      title: "Datar",
      columns: [{ name: "Biaya", type: "number" }],
    })
  )
  const on = await ask("set_view", {
    table: plain,
    view: "Table",
    sub_items: "auto",
  })
  await ask("undo", { change: on.match(/undo with change: (\S+)/)![1] })
  const back = await ask("read_table", { table: plain })
  expect(back).not.toContain("Parent item")
  expect(back).not.toContain("sub-items")
})
