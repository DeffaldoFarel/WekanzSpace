import { randomUUID } from "node:crypto"
import { expect } from "@playwright/test"
import type { Access } from "../src/lib/agent-access"
import { bf, connect } from "../src/lib/baseforge"
import { shiftDay, today } from "../src/lib/calendar"
import {
  createDatabase,
  createRow,
  fetchDatabases,
  loadTables,
  updateDatabase,
} from "../src/lib/databases"
import {
  saveContent,
  saveEverything,
  uploadFile,
  type Blocks,
} from "../src/lib/documents"
import { setFavorite } from "../src/lib/favorites"
import {
  createPage,
  fetchAllPages,
  fetchPages,
  trashPage,
  updatePage,
} from "../src/lib/pages"
import { createSynced } from "../src/lib/synced"
import { TITLE_COLUMN, type Step } from "../src/lib/table"
import { agent, closeAgents, column, type Key } from "./agent"
import { PASSWORD, PNG, makeKey, register, test } from "./helpers"
import { project } from "./server"

// Halaman yang tidak boleh dipakai agen dianggap tidak ada, lewat alat mana pun.

test.afterEach(closeAgents)

const SECRET = "Rahasia"
const text = (words: string, more: object[] = []) => ({
  type: "paragraph",
  content: [{ type: "text", text: words, styles: {} }, ...more],
})
const blocks = (...list: object[]) =>
  list.map((block) => ({ id: randomUUID(), ...block })) as unknown as Blocks

async function limit(key: Key, access: Access) {
  const response = await fetch(
    `${key.baseUrl}/api/p/${key.projectId}/auth/api-keys/current`,
    { headers: { Authorization: `Bearer ${key.key}` } }
  )
  const { id } = (await response.json()).apiKey
  const limits = bf.collection("agent_access")
  await limits.delete(id).catch(() => {})
  await limits.create({ id, userId: bf.auth.user!.id, ...access })
}

/** Halaman Keuangan yang disembunyikan, disebut dari banyak tempat di Rumah. */
async function fillAccount(key: Key) {
  await connect(key)
  await Promise.all([fetchPages(), fetchDatabases()])
  const make = async (title: string, parent: string | null = null) =>
    (await createPage(parent, title))!.id
  const home = await make("Rumah tangga")
  const finance = await make(`${SECRET} Keuangan`)
  const inner = await make(`${SECRET} Anggaran`, finance)
  const mixed = await make("Campuran")
  const nested = await make(`${SECRET} Terselip`, mixed)
  const gone = await make(`${SECRET} Terbuang`, finance)
  await trashPage(gone)

  const bills = (await createDatabase(finance, { title: `${SECRET} Tagihan` }))!
    .id
  const tasks = (await createDatabase(home, { title: "Tugas" }))!.id
  await loadTables([bills, tasks])
  updateDatabase(bills, column("amount", "Amount", "number"))
  updateDatabase(bills, column("due", "Due", "date", { reminder: { days: 0 } }))
  updateDatabase(
    tasks,
    column("bill", "Bill", "relation", { relation: { table: bills } })
  )
  updateDatabase(tasks, column("done", "Done", "checkbox"))
  updateDatabase(
    tasks,
    column("total", "Total", "formula", { formula: `sum({${bills}.amount})` })
  )
  const fill = (id: string, name: string, steps: Step[]) =>
    updateDatabase(tasks, column(id, name, "button", { steps }))
  const done = { column: "done", kind: "set", value: true } as const
  fill("safe", "Aman", [{ kind: "fill", values: [done] }])
  fill("steal", "Curi", [
    {
      kind: "fill",
      values: [
        {
          column: TITLE_COLUMN,
          kind: "formula",
          value: `text(sum({${bills}.amount}))`,
        },
      ],
    },
  ])
  fill("through", "Lewat", [{ kind: "push", button: "steal" }])
  const rent = (await createRow(
    bills,
    { amount: 777_001, due: shiftDay(today(), 1) },
    `${SECRET} Sewa`
  ))!.id
  const task = (await createRow(tasks, { bill: [rent] }, "Bayar"))!.id

  const synced = (await createSynced(
    blocks(text(`${SECRET} sinkron tersembunyi`))
  ))!
  const shared = (await createSynced(blocks(text("Sinkron bersama"))))!
  const block = (id: string) => ({
    type: "syncedBlock",
    props: { syncedId: id },
  })
  await saveContent(
    inner,
    blocks(text(`${SECRET} anggaran`), block(synced), block(shared)),
    ""
  )
  const secretFile = await uploadFile(
    inner,
    new File([`${SECRET} isi`], "rahasia.txt")
  )
  const file = await uploadFile(
    inner,
    new File([PNG], "struk.png", { type: "image/png" })
  )
  await saveContent(
    home,
    blocks(
      text("Belanja bulanan"),
      block(shared),
      { type: "database", props: { databaseId: bills } },
      { type: "image", props: { url: file, name: "struk.png" } }
    ),
    ""
  )
  await setFavorite(finance, true)
  await saveEverything()
  return {
    home,
    finance,
    inner,
    mixed,
    nested,
    gone,
    bills,
    tasks,
    rent,
    task,
    synced,
    shared,
    file,
    secretFile,
  }
}

test("semua kecuali: isinya tidak terbaca dan tidak bisa diubah lewat alat mana pun", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const ids = await fillAccount(key)
  const { ask, refused, call } = await agent(key)
  // Sebelum dibatasi, semuanya terbaca: ujiannya memang memuat rahasianya.
  expect(await ask("list_pages")).toContain(SECRET)
  expect(await ask("list_reminders")).toContain(SECRET)
  expect(await ask("search", { query: "sinkron tersembunyi" })).toContain(
    "Anggaran"
  )

  await limit(key, { mode: "except", pages: [ids.finance, ids.nested] })
  const hidden = [
    ids.finance,
    ids.inner,
    ids.nested,
    ids.gone,
    ids.bills,
    ids.rent,
  ]
  const answers = [
    await ask("list_pages"),
    await ask("list_pages", { show: "favorites" }),
    await ask("list_pages", { show: "recent" }),
    await ask("list_pages", { show: "trash" }),
    await ask("search", { query: SECRET }),
    await ask("search", { query: "sinkron" }),
    await ask("list_reminders", { days: 30 }),
    await ask("read_page", { page: ids.home }),
    await ask("read_page", { page: ids.task }),
    await ask("read_table", { table: "Tugas" }),
    await ask("query_rows", { table: "Tugas" }),
  ]
  for (const answer of answers) {
    // Kata yang dicari ikut disebut di jawaban pencarian yang kosong.
    expect(answer.replace(`“${SECRET}”`, "")).not.toContain(SECRET)
    expect(answer).not.toContain("777")
  }
  expect(answers[0]).toContain("Rumah tangga")
  expect(answers[5]).toContain("Rumah tangga")
  // Synced block terbaca bila ada halaman yang boleh dibuka memuatnya.
  expect(await ask("read_page", { page: ids.shared })).toContain(
    "Sinkron bersama"
  )
  await refused("read_page", { page: ids.synced })
  await refused("edit_page", { page: ids.synced, append: "x" })
  expect(answers[10]).toContain("Bayar")

  // Server membatasi permintaan per menit, jadi sisanya cukup di satu tabel.
  for (const id of hidden) {
    const all = [
      ["read_page", { page: id }],
      ["update_page", { page: id, title: "x" }],
      ["trash", { pages: [id] }],
    ] as const
    const rest = [
      ["read_table", { table: id }],
      ["query_rows", { table: id }],
      ["edit_page", { page: id, append: "x" }],
      ["add_rows", { table: id, rows: [{ Name: "x" }] }],
      ["create_page", { title: "x", parent: id }],
      ["update_page", { page: ids.home, parent: id }],
      ["restore", { pages: [id] }],
      ["create_table", { title: "x", parent: id, columns: [] }],
      ["update_table", { table: id, remove: ["Amount"] }],
      ["set_view", { table: id, type: "list" }],
      ["check_formula", { formula: "1", table: id }],
      [
        "update_table",
        {
          table: ids.tasks,
          add: [{ name: "x", type: "relation", relation: { table: id } }],
        },
      ],
    ] as const
    for (const [tool, input] of id === ids.bills ? [...all, ...rest] : all) {
      const answer = await call(tool, input)
      expect(answer.failed, `${tool} ${answer.text}`).toBe(true)
      expect(answer.text).not.toContain(SECRET)
    }
  }
  await refused("calculate", { formula: `sum([${SECRET} Tagihan.Amount])` })

  // File dan versi lama milik halaman yang tidak boleh dilihat.
  for (const [tool, input] of [
    ["read_file", { file: ids.secretFile }],
    ["read_file", { file: ids.file }],
    ["page_history", { page: ids.inner }],
    ["restore_version", { page: ids.inner, version: "x" }],
    ["add_file", { page: ids.inner, name: "a.txt", text: "x" }],
  ] as const) {
    expect(await refused(tool, input)).not.toContain(SECRET)
  }
  const note = await ask("add_file", {
    page: ids.home,
    name: "a.txt",
    text: "boleh",
  })
  const { 0: address } = note.match(/wekanz-file:[^\s)"]+/)!
  expect(await ask("read_file", { file: address })).toContain("boleh")
  expect(await ask("page_history", { page: ids.home })).toContain("- ")

  // Yang boleh tetap bisa dipakai, juga baris yang menunjuk ke sana.
  await ask("update_rows", {
    table: "Tugas",
    rows: [{ row: "Bayar", values: { Done: true } }],
  })
  await ask("add_rows", { table: "Tugas", rows: [{ Name: "Sapu" }] })
  await ask("create_page", { title: "Di atas", markdown: "halo" })
  await ask("create_table", {
    title: "Tabel baru",
    parent: ids.home,
    columns: [
      {
        name: "Task",
        type: "relation",
        relation: { table: "Tugas", reverse: "New" },
      },
    ],
  })
  await ask("edit_page", { page: ids.home, append: "akhir" })
  // Membuangnya akan ikut membuang halaman yang tidak terlihat.
  expect(await refused("trash", { pages: [ids.mixed] })).toContain(
    "no access to"
  )

  await fetchAllPages()
  const pages = bf.collection("pages")
  for (const id of hidden) {
    const { trashedAt, title } = await pages.getOne(id)
    expect(title).toContain(SECRET)
    expect(Boolean(trashedAt)).toBe(id === ids.gone)
  }
  const { properties } = await bf.collection("page_properties").getOne(ids.task)
  expect(properties).toMatchObject({ bill: [ids.rent], done: true })
})

test("jadwal dan tombolnya tidak bisa menyalin yang tersembunyi", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const ids = await fillAccount(key)
  await limit(key, { mode: "except", pages: [ids.finance, ids.nested] })
  const { ask, refused } = await agent(key)
  // Jadwal berjalan dengan akses penuh, jadi tidak boleh menyentuh, menekan,
  // atau menyalin yang tidak terlihat.
  const steal = (step: object) =>
    refused("set_schedule", {
      table: ids.tasks,
      name: "x",
      every: "hour",
      steps: [step],
    })
  for (const [step, reason] of [
    [{ do: "add", table: ids.bills, values: { Name: "x" } }, "no table"],
    [
      { do: "add", table: "Tugas", values: { Name: "= text([Total])" } },
      "Formula error",
    ],
    [
      { do: "press", table: "Tugas", where: "true", button: "Curi" },
      "[Curi] uses something",
    ],
    [
      { do: "press", table: "Tugas", where: "true", button: "Lewat" },
      "[Curi] uses something",
    ],
    [{ do: "copy_page", page: ids.mixed }, "can’t be copied"],
    [{ do: "create_page", template: "Campuran" }, "no “Campuran” template"],
    [{ do: "create_page", template: ids.mixed }, "template"],
    [{ do: "create_page", parent: ids.finance }, "no page"],
  ] as const) {
    const answer = await steal(step)
    expect(answer).not.toContain(SECRET)
    expect(answer).toContain(reason)
  }
  const button = {
    page: ids.home,
    label: "x",
    steps: [{ do: "copy_page", page: ids.mixed }],
  }
  expect(await refused("set_button", button)).toContain("no access to")
  await ask("set_schedule", {
    table: ids.tasks,
    name: "Boleh",
    every: "hour",
    steps: [
      { do: "copy_page", page: ids.home },
      { do: "press", table: "Tugas", where: "true", button: "Aman" },
    ],
  })

  // Menampilkannya di halaman sendiri akan membukanya, dan salinan halaman
  // tidak lagi ikut tersembunyi.
  expect(
    await refused("edit_page", {
      page: ids.home,
      append: `<synced page="${ids.synced}"/>`,
    })
  ).not.toContain(SECRET)
  await refused("read_page", { page: ids.synced })
  expect(await refused("duplicate", { page: ids.mixed })).toContain(
    "no access to"
  )
  await refused("duplicate", { page: ids.finance })
})

test("hanya yang dipilih: selain itu tidak ada, dan tidak ada yang bisa keluar", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const ids = await fillAccount(key)
  await limit(key, { mode: "only", pages: [ids.mixed, ids.tasks] })
  const { ask, refused } = await agent(key)

  const list = await ask("list_pages")
  expect(list).toContain("Campuran")
  expect(list).toContain("Terselip")
  expect(list).toContain("Tugas")
  expect(list).not.toContain("Rumah")
  expect(list).not.toContain("Keuangan")
  await refused("read_page", { page: ids.home })

  const inside = "only add pages inside"
  for (const step of [
    { do: "create_page" },
    { do: "copy_page", page: ids.mixed },
  ]) {
    const schedule = { name: "x", every: "hour", steps: [step] }
    expect(
      await refused("set_schedule", { table: ids.tasks, ...schedule })
    ).toContain(inside)
  }
  expect(await refused("create_page", { title: "Baru" })).toContain(inside)
  expect(
    await refused("create_table", { title: "Baru", columns: [] })
  ).toContain(inside)
  await ask("create_table", { title: "Dalam", parent: ids.mixed, columns: [] })
  expect(
    await refused("update_page", { page: ids.nested, parent: "" })
  ).toContain(inside)
  const made = await ask("create_page", {
    title: "Di dalam",
    parent: "Campuran",
    markdown: "- [ ] satu",
  })
  await ask("undo", { change: made.match(/change: ([\w-]+)/)![1] })
  // Halaman yang dipilih sendiri boleh dibuang dan dikembalikan.
  await ask("trash", { pages: [ids.mixed] })
  await ask("restore", { pages: [ids.mixed] })
  expect(await ask("read_page", { page: ids.mixed })).toContain("Campuran")

  // Dicabut semuanya, tanpa menyambungkan ulang.
  await limit(key, { mode: "only", pages: [] })
  expect(await ask("list_pages")).not.toContain("Campuran")
  await refused("read_page", { page: ids.mixed })
  await updatePage(ids.mixed, { title: "Campuran baru" })
  await limit(key, { mode: "all", pages: [] })
  expect(await ask("list_pages")).toContain("Campuran baru")
})

test("akun yang dihapus tidak meninggalkan batas maupun catatan agennya", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  await connect(key)
  const user = bf.auth.user!.id
  await limit(key, { mode: "except", pages: [] })
  const { ask } = await agent(key)
  await ask("create_page", { title: "Dari agen" })

  const { call } = await project()
  const filter = encodeURIComponent(`userId = "${user}"`)
  const left = () =>
    Promise.all(
      ["agent_access", "agent_changes", "pages"].map(async (collection) => {
        const { items } = await call<{ items: object[] }>(
          `/collections/${collection}/records?filter=${filter}`
        )
        return items.length > 0
      })
    )
  expect(await left()).toEqual([true, true, true])
  await page.goto("/settings")
  await page
    .getByRole("region", { name: "Delete account" })
    .getByRole("button", { name: "Delete account" })
    .click()
  const dialog = page.getByRole("alertdialog")
  await dialog.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await dialog.getByRole("button", { name: "Delete permanently" }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect(await left()).toEqual([false, false, false])
})
