import { expect } from "@playwright/test"
import { agent, closeAgents } from "./agent"
import { editor, makeKey, openPage, register, test } from "./helpers"

// Yang bisa diatur dari menu di aplikasi juga bisa lewat agen: tampilan tabel,
// gaya halaman, salinan, synced block, dan kartu ringkasan.

test.afterEach(closeAgents)

const idIn = (text: string) => text.match(/\(([\w-]+)\)/)![1]
const undoId = (text: string) => text.match(/undo with change: (\S+)/)![1]

test("tampilan: bagian yang disembunyikan, urutan tab, dan linimasa", async ({
  page,
}) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  const table = idIn(
    await ask("create_table", {
      title: "Tugas",
      columns: [
        { name: "Tahap", type: "status" },
        { name: "Mulai", type: "date" },
        {
          name: "Setelah",
          type: "relation",
          relation: { table: "this table" },
        },
      ],
      views: [
        { type: "table", name: "Semua" },
        { type: "timeline", name: "Jadwal", by: "Mulai" },
        { type: "list", name: "Ringkas" },
      ],
    })
  )
  await ask("add_rows", { table, rows: [{ Name: "Cat tembok" }] })
  const clean = await ask("set_view", {
    table,
    view: "Semua",
    hide: ["search", "new_button", "new_row", "new_column", "row_lines"],
    name_height: "two_lines",
    open_button: true,
  })
  expect(clean).toContain(
    "without search, new_button, new_row, new_column, row_lines"
  )
  expect(clean).toContain("name_height two_lines")
  expect(clean).toContain("open button always in sight")

  await page.reload()
  await openPage(page, "Tugas")
  await expect(page.getByText("Cat tembok").first()).toBeVisible()
  await expect(page.getByRole("button", { name: "New row" })).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Search this table" })
  ).toHaveCount(0)
  await ask("set_view", { table, view: "Semua", hide: [] })
  await expect(
    page.getByRole("button", { name: "New row" }).first()
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Search this table" })
  ).toBeVisible()

  // Urutan tab.
  await ask("set_view", { table, view: "Jadwal", after: "Ringkas" })
  const tabs = page.getByRole("group", { name: "Views" })
  await expect(tabs).toHaveText(/Semua.*Ringkas.*Jadwal/)
  await ask("set_view", { table, view: "Ringkas", first: true })
  await expect(tabs).toHaveText(/Ringkas.*Semua.*Jadwal/)
  expect(
    await refused("set_view", { table, view: "Semua", after: "Semua" })
  ).toContain("after itself")

  // Linimasa.
  expect(
    await refused("set_view", { table, view: "Jadwal", shift_overlaps: true })
  ).toContain("needs “depends_on”")
  const line = await ask("set_view", {
    table,
    view: "Jadwal",
    depends_on: "Setelah",
    shift_overlaps: true,
    color_by: "",
  })
  expect(line).toContain("depends on [Setelah], moving later rows")
  expect(line).not.toContain("colored by")
  const colored = await ask("set_view", {
    table,
    view: "Jadwal",
    color_by: "Tahap",
    shift_overlaps: false,
  })
  expect(colored).toContain("colored by [Tahap]")
  expect(colored).toContain("depends on [Setelah]")
  expect(colored).not.toContain("moving later rows")
  expect(
    await refused("set_view", { table, view: "Jadwal", hide: ["row_lines"] })
  ).toContain("has no “row_lines”")
  expect(
    await refused("set_view", { table, view: "Semua", color_by: "Tahap" })
  ).toContain("only for timeline")
})

test("gaya halaman, urutan properti, dan file yang dihapus dari sel", async ({
  page,
}) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  const id = idIn(
    await ask("create_page", {
      title: "Catatan",
      markdown: "# Satu\nIsi\n# Dua\nIsi",
      font: "serif",
    })
  )
  const styled = await ask("update_page", {
    page: id,
    font: "mono",
    small_text: true,
    outline: false,
    width: "wide",
  })
  const about = await ask("read_page", { page: id })
  expect(about).toContain(
    "wide width · mono font · small text · no outline on the side"
  )
  await page.reload()
  await openPage(page, "Catatan")
  const fontOf = () =>
    editor(page)
      .getByText("Isi")
      .first()
      .evaluate((element) => getComputedStyle(element).fontFamily)
  await expect.poll(fontOf).toMatch(/mono/i)
  await ask("undo", { change: undoId(styled) })
  const back = await ask("read_page", { page: id })
  expect(back).toContain("serif font")
  expect(back).not.toContain("small text")

  const table = idIn(
    await ask("create_table", {
      title: "Struk",
      columns: [
        { name: "Toko", type: "text" },
        { name: "Bukti", type: "file" },
        { name: "Lunas", type: "checkbox" },
      ],
    })
  )
  expect(await refused("update_page", { page: table, font: "mono" })).toContain(
    "is a table"
  )
  const order = await ask("update_table", {
    table,
    row_page_order: ["Lunas", "Bukti"],
  })
  expect(order).toContain("[Lunas], [Bukti], [Toko]")
  expect(await ask("read_table", { table })).toContain(
    "[Lunas], [Bukti], [Toko]"
  )
  const row = idIn(
    (await ask("add_rows", { table, rows: [{ Name: "Bensin" }] })).split(
      "\n"
    )[1]
  )
  await openPage(page, "Struk")
  await page.goto(`/p/${row}`)
  const names = page.getByText(/^(Toko|Bukti|Lunas)$/)
  await expect(names).toHaveText(["Lunas", "Bukti", "Toko"])

  for (const name of ["satu.txt", "dua.txt"]) {
    await ask("add_file", { page: row, column: "Bukti", text: "isi", name })
  }
  expect(
    await refused("update_rows", {
      table,
      rows: [{ row, values: { Bukti: ["tiga.txt"] } }],
    })
  ).toContain("only: satu.txt, dua.txt")
  const kept = await ask("update_rows", {
    table,
    rows: [{ row, values: { Bukti: ["dua.txt"] } }],
  })
  const now = await ask("read_page", { page: row })
  expect(now).toContain("dua.txt")
  expect(now).not.toContain("satu.txt")
  await ask("undo", { change: undoId(kept) })
  expect(await ask("read_page", { page: row })).toContain("satu.txt")
  await ask("update_rows", { table, rows: [{ row, values: { Bukti: null } }] })
  expect(await ask("read_page", { page: row })).not.toContain(".txt")
  expect(
    await refused("add_rows", { table, rows: [{ Bukti: ["dua.txt"] }] })
  ).toContain("add_file")
})

test("menyalin halaman, tabel, baris, kolom, dan tampilan", async ({
  page,
}) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  const home = idIn(
    await ask("create_page", { title: "Rumah", markdown: "Halo" })
  )
  const table = idIn(
    await ask("create_table", {
      title: "Belanja",
      parent: home,
      columns: [
        { name: "Harga", type: "number" },
        { name: "Dobel", type: "formula", formula: "[Harga] * 2" },
      ],
    })
  )
  await ask("add_rows", {
    table,
    rows: [{ Name: "Beras", Harga: 70 }, { Name: "Garam" }],
  })

  const copied = await ask("duplicate", { table, column: "Harga" })
  expect(copied).toContain("with 1 filled cell")
  expect(copied).toContain("Harga (copy)")
  const rows = await ask("query_rows", { table })
  expect(rows).toMatch(/Harga,Harga \(copy\),Dobel/)
  expect(rows).toMatch(/Beras,70,70,140/)
  await ask("undo", { change: undoId(copied) })
  expect(await ask("read_table", { table })).not.toContain("(copy)")
  expect(await refused("duplicate", { table, column: "Name" })).toContain(
    "name of each row"
  )

  const view = await ask("duplicate", { table, view: "Table", name: "Kedua" })
  expect(view).toContain("“Kedua”")
  expect(
    await refused("duplicate", { table, view: "Table", name: "kedua" })
  ).toContain("already a view")

  await ask("duplicate", { table, page: "Beras", name: "Beras merah" })
  expect(await ask("query_rows", { table })).toMatch(/Beras merah,70,140/)

  // Halaman beserta tabel di dalamnya.
  const whole = await ask("duplicate", { page: home })
  expect(whole).toContain("“Rumah (copy)”")
  const inside = await ask("list_pages", {
    under: whole.match(/\(([\w-]{36})\)/)![1],
  })
  expect(inside).toContain("Belanja")
  expect(inside).not.toContain(table)
  expect(await ask("read_page", { page: "Rumah (copy)" })).toContain("Halo")
  await ask("undo", { change: undoId(whole) })
  expect(await ask("list_pages")).not.toContain("Rumah (copy)")

  // Template tetap template.
  await ask("set_row_template", { table, name: "Bulanan" })
  await ask("duplicate", { table, page: "Bulanan", name: "Tahunan" }).catch(
    async () =>
      ask("duplicate", {
        page: (await ask("read_table", { table })).match(
          /Bulanan \(([\w-]+)\)/
        )![1],
        name: "Tahunan",
      })
  )
  expect(await ask("read_table", { table })).toMatch(
    /Row templates:[\s\S]*Tahunan/
  )
  expect(await refused("duplicate", {})).toContain("Give one thing")
})

test("synced block dan kartu ringkasan yang ditulis agen", async ({ page }) => {
  const { ask, refused } = await agent(
    await makeKey(await register(page), "write")
  )
  const table = idIn(
    await ask("create_table", {
      title: "Belanja",
      columns: [{ name: "Harga", type: "number" }],
      views: [
        { type: "table", name: "Semua" },
        { type: "chart", name: "Grafik", chart: "number" },
      ],
    })
  )
  await ask("add_rows", { table, rows: [{ Name: "Beras", Harga: 70 }] })
  const made = await ask("create_page", {
    title: "Asal",
    markdown: [
      "Awal",
      "<synced>",
      "Aturan **rumah**",
      'Total <formula value="sum([Belanja.Harga])"/>',
      "</synced>",
      "<dashboard>",
      '<card table="Belanja" view="Grafik"/>',
      '<card table="Belanja"/>',
      "</dashboard>",
      "Akhir",
    ].join("\n"),
  })
  const tag = made.match(/<synced page="([\w-]+)"\/>/)!
  const read = await ask("read_page", { page: idIn(made) })
  expect(read).toContain(tag[0])
  expect(await ask("read_page", { page: tag[1] })).toContain("Aturan **rumah**")
  const cards = read.match(/<card .*\/>/g)!
  expect(cards).toHaveLength(2)
  expect(cards[0]).not.toContain("wide")
  expect(cards[1]).toContain('wide="true"')

  // Isinya sama di halaman lain, dan tampil di layar.
  await ask("create_page", { title: "Lain", markdown: tag[0] })
  await page.reload()
  await openPage(page, "Lain")
  await expect(editor(page).getByText("Aturan rumah")).toBeVisible()
  await openPage(page, "Asal")
  await expect(editor(page).getByText("Aturan rumah")).toBeVisible()
  await expect(editor(page).getByText("Beras")).toBeVisible()

  // Tulisan yang sudah ada dijadikan synced block, dan kartunya dibuang satu.
  const edited = await ask("edit_page", {
    page: "Asal",
    old_text: "Akhir",
    new_text: "<synced>\nAkhir\n</synced>",
  })
  expect(edited).toContain("To show the synced block on another page")
  await ask("edit_page", {
    page: "Asal",
    old_text: `${cards[1]}`,
    new_text: "",
  })
  await expect(editor(page).getByText("Beras")).toHaveCount(0)
  await expect(editor(page).getByText("Akhir")).toBeVisible()
  const after = await ask("read_page", { page: "Asal" })
  expect(after.match(/<card /g)).toHaveLength(1)
  expect(after).toContain(cards[0])

  for (const [append, message] of [
    ['<synced page="tidak-ada"/>', "no synced block"],
    ["<synced>\n</synced>", "Write what’s in"],
    ['<dashboard>\n<card table="Entah"/>\n</dashboard>', "no table “Entah”"],
    [
      '<dashboard>\n<card table="Belanja" view="Entah"/>\n</dashboard>',
      "no “Entah” view",
    ],
    ["<dashboard>\nhalo\n</dashboard>", "Only <card>"],
    ['<card table="Belanja"/>', "<dashboard>"],
  ]) {
    expect(await refused("edit_page", { page: "Asal", append })).toContain(
      message
    )
  }
})
