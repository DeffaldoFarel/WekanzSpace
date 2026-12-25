import { expect } from "@playwright/test"
import { bf, connect } from "../src/lib/baseforge"
import { today } from "../src/lib/calendar"
import {
  createDatabase,
  createRow,
  fetchDatabases,
  loadTables,
  updateDatabase,
} from "../src/lib/databases"
import { saveContent, saveEverything } from "../src/lib/documents"
import { applyMarkdown } from "../src/lib/markdown-merge"
import { createPage, fetchPages, updatePage } from "../src/lib/pages"
import { lockTable, type Step } from "../src/lib/table"
import { agent, closeAgents, column, type Key } from "./agent"
import {
  cell,
  editor,
  expectSaved,
  makeKey,
  openPage,
  register,
  sidebar,
  test,
  titleBox,
} from "./helpers"

// Agen mengubah isi akun sementara aplikasinya terbuka di browser. Halamannya
// tidak pernah dimuat ulang, jadi yang tampil datang lewat realtime.

test.afterEach(closeAgents)

/** Bagian ujung jawaban tiap perubahan. */
const undoId = (text: string) => {
  const id = text.match(/call undo with change: (\S+)/)?.[1]
  expect(id, text).toBeTruthy()
  return id!
}
const idOf = (text: string, name: string) => {
  const found = text.match(
    new RegExp(`${name.replace(/[{}]/g, "\\$&")}”? \\(([\\w-]+)\\)`)
  )?.[1]
  expect(found, text).toBeTruthy()
  return found!
}

/** Pengingat, kebiasaan, dan tagihan, masing-masing dengan tombolnya. */
async function fillAccount(key: Key) {
  await connect(key)
  await Promise.all([fetchPages(), fetchDatabases()])
  const home = (await createPage(null, "Harian"))!.id
  const make = async (title: string) =>
    (await createDatabase(home, { title }))!.id
  const reminders = await make("Pengingat")
  const habits = await make("Kebiasaan")
  const logs = await make("Catatan kebiasaan")
  const bills = await make("Tagihan")
  const payments = await make("Pembayaran")
  await loadTables([reminders, habits, logs, bills, payments])
  const now = { kind: "today", value: 0 } as const
  const set = (id: string, value: string | boolean) =>
    ({ column: id, kind: "set", value }) as const
  const copy = (id: string, value: string) =>
    ({ column: id, kind: "formula", value }) as const

  updateDatabase(
    reminders,
    column("when", "When", "date", { reminder: { days: 0 } })
  )
  updateDatabase(reminders, column("done", "Done", "checkbox"))
  updateDatabase(reminders, column("doneOn", "Done on", "date"))
  updateDatabase(reminders, (config) => ({
    ...config,
    automations: {
      rules: [
        {
          id: "r",
          when: { id: "f", column: "done", operator: "is", value: true },
          then: [{ column: "doneOn", ...now }],
        },
      ],
    },
  }))

  updateDatabase(
    logs,
    column("habit", "Habit", "relation", {
      relation: { table: habits },
    })
  )
  updateDatabase(logs, column("day", "Day", "date", { initial: now }))
  updateDatabase(
    habits,
    column("logs", "Logs", "relation", {
      relation: { table: logs, column: "habit" },
    })
  )
  updateDatabase(
    habits,
    column("count", "Times", "rollup", {
      rollup: { relation: "logs", column: "title", calculation: "count" },
    })
  )
  const checkIn: Step[] = [
    { kind: "add", table: logs, values: [], link: "logs" },
  ]
  updateDatabase(
    habits,
    column("check", "Check in", "button", { steps: checkIn })
  )

  for (const change of [
    column("amount", "Amount", "number"),
    column("status", "Payment", "select", {
      initial: { kind: "set", value: "u" },
      options: [
        { id: "u", name: "Unpaid", color: "red" },
        { id: "p", name: "Paid", color: "green" },
      ],
    }),
    column("tags", "Tags", "multi", {
      options: [
        { id: "h", name: "Home", color: "blue" },
        { id: "w", name: "Work, office", color: "gray" },
      ],
    }),
    column("due", "Due", "date"),
    column("paid", "Payments", "relation", { relation: { table: payments } }),
    column("no", "No", "serial", { prefix: "T" }),
    column("pay", "Pay", "button", {
      look: { confirm: "Sudah ditransfer?", disabled: '{status} = "Paid"' },
      steps: [
        {
          kind: "add",
          table: payments,
          values: [copy("sum", "{amount}"), { column: "on", ...now }],
          link: "paid",
        },
        { kind: "fill", values: [set("status", "p")] },
      ],
    }),
  ]) {
    updateDatabase(bills, change)
  }
  updateDatabase(payments, column("sum", "Sum", "number"))
  updateDatabase(payments, column("on", "On", "date"))
  await createRow(habits, {}, "Membaca")
  await createRow(bills, { amount: 350_000, due: today() }, "Listrik")
  await createRow(bills, { amount: 425_500 }, "Internet")
  const shown = [reminders, habits, bills, payments]
    .map((id) => `<database table="${id}"/>`)
    .join("\n")
  await saveContent(home, applyMarkdown([], `Halo\n${shown}`), "")
  await saveEverything()
  return { home, reminders, habits, logs, bills, payments }
}

test("mencatat pengingat, kebiasaan, dan pembayaran, lalu mengurungkannya", async ({
  page,
}) => {
  const email = await register(page)
  const key = await makeKey(email, "write")
  const { bills } = await fillAccount(key)
  const { ask, refused } = await agent(key)
  await page.reload()
  await openPage(page, "Harian")
  await expect(cell(page, "Amount", "Listrik")).toHaveText("350,000")

  // Pengingat: aturan tabelnya ikut berjalan.
  const added = await ask("add_rows", {
    table: "Pengingat",
    rows: [{ Name: "Pajak motor", When: today(), Done: true }],
  })
  expect(added).toContain("Added 1 row to “Pengingat”")
  expect(added).toContain(`[Done on]: ${today()}`)
  await expect(cell(page, "Name", "Pajak motor")).toBeVisible()
  await expect(page.getByRole("button", { name: /^Reminders/ })).toHaveText(
    "Reminders1"
  )
  expect(await ask("undo", { change: undoId(added) })).toContain("Undone")
  await expect(cell(page, "Name", "Pajak motor")).toHaveCount(0)
  expect(await refused("undo", { change: undoId(added) })).toContain(
    "already undone"
  )

  // Check-in: tombolnya menambah baris di tabel lain.
  await expect(cell(page, "Times", "Membaca")).toHaveText("0")
  const checked = await ask("press_button", {
    button: "Check in",
    page: "Membaca",
  })
  expect(checked).toContain("[Times]: 0 → 1")
  await expect(cell(page, "Times", "Membaca")).toHaveText("1")
  const [, log] = (await ask("query_rows", { table: "Catatan kebiasaan" }))
    .split("\n")
    .slice(1)
  expect(log).toContain(`${today()}`)
  expect(log).toContain("Membaca")
  await ask("undo", { change: undoId(checked) })
  await expect(cell(page, "Times", "Membaca")).toHaveText("0")

  // Pembayaran: tombolnya bertanya dulu, lalu mati setelah dibayar.
  const asked = await ask("press_button", { button: "pay", page: "Listrik" })
  expect(asked).toContain("Sudah ditransfer?")
  await expect(cell(page, "Payment", "Listrik")).toHaveText("Unpaid")
  const pay = { button: "Pay", page: "Listrik", confirmed: true }
  const paid = await ask("press_button", pay)
  expect(paid).toContain("[Payment]: Unpaid → Paid")
  await expect(cell(page, "Payment", "Listrik")).toHaveText("Paid")
  expect(await ask("query_rows", { table: "Pembayaran" })).toContain(
    `350000,${today()}`
  )
  const again = await ask("press_button", pay)
  expect(again).toContain("disabled right now")
  expect(again).not.toContain("undo")

  await ask("undo", { change: undoId(paid) })
  await expect(cell(page, "Payment", "Listrik")).toHaveText("Unpaid")
  expect(await ask("query_rows", { table: "Pembayaran" })).toContain(
    "No matching rows"
  )
  expect(await ask("query_rows", { table: bills })).not.toContain("Paid")
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("isian dibaca menurut kolomnya, dan banyak baris dihitung dulu", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const { bills } = await fillAccount(key)
  const { ask, refused } = await agent(key)
  await page.reload()
  await openPage(page, "Harian")

  const added = await ask("add_rows", {
    table: "Tagihan",
    rows: [
      {
        Name: "Sewa",
        "[Amount]": "1200000.5",
        Tags: "Work, office",
        Due: "2026-12-01 → 2026-12-31",
      },
      { Name: "Air", Amount: 90_000, Payment: "paid", Tags: ["Home", "w"] },
    ],
  })
  expect(added).toContain(
    "[Amount]: 1200000.5; [Payment]: Unpaid; [Tags]: Work, office; [Due]: 2026-12-01 → 2026-12-31; [No]: T-3"
  )
  expect(added).toContain("[Payment]: Paid; [Tags]: Home, Work, office")
  await expect(cell(page, "No", "Air")).toHaveText("T-4")

  // Satu per satu, juga relasi yang disimpan di seberang.
  const bill = await ask("update_rows", {
    table: bills,
    rows: [
      { row: "Air", values: { Amount: 95_000, Tags: null, Name: "Air PAM" } },
    ],
  })
  expect(bill).toContain(
    "[Name]: Air → Air PAM; [Amount]: 90000 → 95000; [Tags]: Home, Work, office → (empty)"
  )
  await expect(cell(page, "Amount", "Air PAM")).toHaveText("95,000")
  await ask("undo", { change: undoId(bill) })
  await expect(cell(page, "Amount", "Air")).toHaveText("90,000")
  const log = await ask("add_rows", {
    table: "Catatan kebiasaan",
    rows: [{ Name: "Pagi" }],
  })
  const linked = await ask("update_rows", {
    table: "Kebiasaan",
    rows: [{ row: "Membaca", values: { Logs: [idOf(log, "Pagi")] } }],
  })
  expect(linked).toContain("[Logs]: (empty) → Pagi; [Times]: 0 → 1")
  await ask("undo", { change: undoId(linked) })
  await expect(cell(page, "Times", "Membaca")).toHaveText("0")

  // Yang berubah setelahnya oleh pengguna tidak ikut diurungkan.
  const first = await ask("update_rows", {
    table: bills,
    rows: [{ row: "Air", values: { Amount: 1, Payment: "Unpaid" } }],
  })
  await expect(cell(page, "Amount", "Air")).toHaveText("1")
  await cell(page, "Amount", "Air").dblclick()
  await page.locator('input[aria-label="Amount, Air"]').fill("2")
  await page.keyboard.press("Enter")
  await expectSaved(page)
  await ask("undo", { change: undoId(first) })
  await expect(cell(page, "Payment", "Air")).toHaveText("Paid")
  await expect(cell(page, "Amount", "Air")).toHaveText("2")

  // Banyak baris: dihitung dulu, dan jumlahnya harus sama.
  const all = {
    table: bills,
    where: '[Payment] = "Unpaid"',
    values: { Payment: "Paid" },
  }
  const plan = await ask("update_rows", all)
  expect(plan).toContain("Nothing has been saved. 3 rows match, and 3 would")
  expect(plan).toContain("[Payment]: Unpaid → Paid")
  expect(plan).toContain("confirm_rows: 3")
  expect(await ask("update_rows", { ...all, confirm_rows: 2 })).toContain(
    "You confirmed 2, but now 3 rows match"
  )
  await expect(cell(page, "Payment", "Internet")).toHaveText("Unpaid")
  const saved = await ask("update_rows", { ...all, confirm_rows: 3 })
  expect(saved).toContain("Changed 3 rows")
  await expect(cell(page, "Payment", "Internet")).toHaveText("Paid")
  await ask("undo", { change: undoId(saved) })
  await expect(cell(page, "Payment", "Internet")).toHaveText("Unpaid")
  await expect(cell(page, "Payment", "Air")).toHaveText("Paid")

  // Yang salah ditolak dengan penjelasan, dan tidak ada yang tersimpan.
  const before = await ask("query_rows", { table: bills })
  for (const [values, reason] of [
    [{ Payment: "Lunas" }, "Options: Unpaid | Paid"],
    [{ Amount: "banyak" }, "needs a number"],
    [{ Due: "31/12/2026" }, "a date like"],
    [{ No: 7 }, "filled in automatically"],
    [{ Pay: true }, "Use press_button"],
    [{ Harga: 1 }, "Columns: [Name]"],
    [{ Payments: ["Tidak ada"] }, "has no “Tidak ada”"],
  ] as const) {
    const text = await refused("add_rows", {
      table: bills,
      rows: [{ Name: "Salah" }, { Name: "Salah juga", ...values }],
    })
    expect(text).toContain(reason)
  }
  expect(await ask("query_rows", { table: bills })).toBe(before)
})

test("halaman dibuat, diubah sebagian, dipindahkan, dan dibuang", async ({
  page,
}) => {
  const key = await makeKey(await register(page), "write")
  const { home, bills } = await fillAccount(key)
  const { ask, refused } = await agent(key)
  await page.reload()
  await openPage(page, "Harian")

  const total = 'sumif([Tagihan.Amount], [Tagihan.Payment] = "Unpaid")'
  const made = await ask("create_page", {
    title: "Rencana",
    icon: "🎯",
    parent: "Harian",
    markdown: [
      "## Bulan ini",
      `Sisa <formula value="${total.replaceAll('"', "&quot;")}"/> lagi.`,
      "- [ ] Bayar listrik",
      `Ingat <date value="${today()}" remind="0"/> ya`,
    ].join("\n"),
  })
  const plan = idOf(made, "Rencana")
  await page.goto(page.url().replace(home, plan))
  await expect(titleBox(page)).toHaveValue("Rencana")
  await expect(editor(page).locator(".inline-formula")).toHaveText("775,500")
  await expect(page.getByRole("button", { name: /^Reminders/ })).toHaveText(
    "Reminders1"
  )

  // Hanya bagiannya yang berganti, dan rumusnya tetap menghitung.
  const read = await ask("read_page", { page: plan })
  const sentence = read.split("\n").find((line) => line.startsWith("Sisa"))!
  const edited = await ask("edit_page", {
    page: plan,
    old_text: sentence,
    new_text: sentence.replace("lagi.", "untuk dibayar."),
  })
  await expect(editor(page)).toContainText("untuk dibayar.")
  await expect(editor(page).locator(".inline-formula")).toHaveText("775,500")
  const appended = await ask("edit_page", {
    page: plan,
    append: "- [ ] Bayar internet\n\n> Selesai",
  })
  await expect(editor(page)).toContainText("Bayar internet")
  await expect(editor(page)).toContainText("Bayar listrik")

  // Setelah pengguna menulis lagi, urungkan tidak menimpanya.
  await editor(page).click()
  await page.keyboard.press("Control+End")
  await page.keyboard.type(" sekali")
  await expectSaved(page)
  expect(await refused("undo", { change: undoId(appended) })).toContain(
    "edited after this change"
  )
  expect(await refused("undo", { change: undoId(edited) })).toContain(
    "page history"
  )
  await expect(editor(page)).toContainText("Selesai sekali")
  await page.getByRole("button", { name: "Page history" }).click()
  await expect(
    page.getByRole("dialog").getByRole("button", { name: /202\d/ }).first()
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  const last = await ask("edit_page", { page: plan, append: "Tambahan" })
  await expect(editor(page)).toContainText("Tambahan")
  await ask("undo", { change: undoId(last) })
  await expect(editor(page)).not.toContainText("Tambahan")

  for (const [input, reason] of [
    [{ old_text: "tidak ada", new_text: "" }, "isn’t on the page"],
    [{ old_text: "Bayar", new_text: "" }, "on the page 2 times"],
    [{ append: '<formula value="sum([Tagihan.Harga])"/>' }, "Formula error"],
    [{ append: '<database table="abc"/>' }, "no table with the ID “abc”"],
    [{ append: "a", old_text: "b" }, "either append"],
  ] as const) {
    expect(await refused("edit_page", { page: plan, ...input })).toContain(
      reason
    )
  }

  // Judul, ikon, tempat, dan favorit.
  const moved = await ask("update_page", {
    page: plan,
    title: "Rencana Desember",
    icon: "",
    parent: "",
    favorite: true,
  })
  await expect(titleBox(page)).toHaveValue("Rencana Desember")
  const favorites = page.getByRole("navigation", { name: "Favorites" })
  await expect(favorites).toContainText("Rencana Desember")
  expect(await ask("list_pages")).toContain(
    `\n- page: Rencana Desember (${plan})`
  )
  await ask("undo", { change: undoId(moved) })
  await expect(titleBox(page)).toHaveValue("Rencana")
  await expect(favorites).toHaveCount(0)
  expect(await ask("list_pages")).toContain(`\n  - page: Rencana (${plan})`)
  // Lebar halaman; huruf yang dipilih pengguna setelahnya tetap.
  const article = page.locator("article").first()
  const narrow = (await article.boundingBox())!.width
  const widened = await ask("update_page", { page: plan, width: "full" })
  expect(widened).toContain("full width")
  await expect
    .poll(async () => (await article.boundingBox())!.width)
    .toBeGreaterThan(narrow)
  expect(await ask("read_page", { page: plan })).toContain("· full width")
  await updatePage(plan, { layout: { width: "full", font: "serif" } })
  await ask("undo", { change: undoId(widened) })
  await expect
    .poll(async () => (await article.boundingBox())!.width)
    .toBe(narrow)
  const { layout } = await bf.collection("pages").getOne(plan)
  expect(layout).toEqual({ font: "serif" })
  const wide = await ask("create_page", { title: "Lebar", width: "wide" })
  expect(await ask("read_page", { page: "Lebar" })).toContain("· wide width")
  await ask("undo", { change: undoId(wide) })
  expect(
    await refused("update_page", { page: bills, width: "full" })
  ).toContain("is a table")
  expect(
    await refused("update_page", { page: "Harian", parent: plan })
  ).toContain("inside itself")
  expect(await refused("update_page", { page: plan, icon: "abc" })).toContain(
    "one emoji"
  )
  expect(await refused("update_page", { page: plan, parent: bills })).toContain(
    "add_rows"
  )

  // Trash dan kembali, juga untuk baris.
  await ask("trash", { pages: ["Harian"] })
  await expect(sidebar(page)).not.toContainText("Harian")
  expect(await refused("read_page", { page: plan })).toContain("in the Trash")
  expect(await refused("restore", { pages: [plan] })).toContain(
    `Restore that one`
  )
  expect(await ask("list_pages", { show: "trash" })).toContain("page: Harian")
  await ask("restore", { pages: ["Harian"] })
  await expect(sidebar(page)).toContainText("Harian")
  const row = await ask("trash", { table: bills, pages: ["Internet"] })
  expect(await ask("query_rows", { table: bills })).not.toContain("Internet")
  await ask("undo", { change: undoId(row) })
  expect(await ask("query_rows", { table: bills })).toContain("Internet")

  // Template bawaan.
  const journal = await ask("create_page", { template: "Meeting notes" })
  expect(journal).toContain("Created “Meeting ")
  await expect(sidebar(page)).toContainText("Meeting ")
})

test("tombol di halaman mengisi kontrolnya", async ({ page }) => {
  const key = await makeKey(await register(page), "write")
  await fillAccount(key)
  const steps: Step[] = [
    { kind: "control", control: "c", content: { kind: "set", value: 7 } },
  ]
  const control = {
    type: "paragraph",
    content: [
      {
        type: "control",
        props: { id: "c", name: "Batas", kind: "slider", value: "3", max: 10 },
      },
    ],
  }
  const button = {
    id: "tombol",
    type: "actionButton",
    props: { label: "Isi", steps: JSON.stringify(steps) },
  }
  const place = (await createPage(null, "Panel"))!.id
  await saveContent(place, [control, button] as never, "")
  const { ask, refused } = await agent(key)
  await page.reload()
  await openPage(page, "Panel")
  const slider = editor(page).getByRole("slider")
  await expect(slider).toHaveValue("3")

  const pressed = await ask("press_button", { button: "Isi", page: "Panel" })
  await expect(slider).toHaveValue("7")
  await ask("undo", { change: undoId(pressed) })
  await expect(slider).toHaveValue("3")
  expect(
    await refused("press_button", { button: "Hapus", page: "Panel" })
  ).toContain("Buttons: Isi (tombol)")
})

test("yang dikunci, kunci baca, dan akun lain tidak bisa diubah", async ({
  page,
}) => {
  const email = await register(page)
  const key = await makeKey(email, "write")
  const { home, bills } = await fillAccount(key)
  const { ask, refused } = await agent(key)
  const before = await ask("query_rows", { table: bills })
  const listrik = before.match(/([\w-]+),Listrik/)![1]
  const add = { table: bills, rows: [{ Name: "Baru" }] }
  const update = {
    table: bills,
    rows: [{ row: "Listrik", values: { Amount: 1 } }],
  }
  const writes = [
    ["add_rows", add],
    ["update_rows", update],
    ["trash", { pages: [listrik] }],
    ["edit_page", { page: listrik, append: "Catatan" }],
    ["update_page", { page: listrik, title: "Lain" }],
  ] as const

  // Kunci yang hanya bisa membaca.
  const reader = await agent(await makeKey(email, "read"))
  for (const [name, input] of [
    ...writes,
    ["create_page", { title: "Baru" }],
    ["update_page", { page: home, favorite: true }],
    ["press_button", { button: "Pay", page: listrik, confirmed: true }],
  ] as const) {
    expect(await reader.refused(name, input), name).toContain(
      "this computer’s key can only read"
    )
  }
  expect(await ask("query_rows", { table: bills })).toBe(before)

  // Tabel yang dikunci: baris tetap, tombolnya jalan seperti di aplikasi.
  updateDatabase(bills, lockTable("rows"))
  await saveEverything()
  for (const [name, input] of writes) {
    expect(await refused(name, input), name).toContain("is locked")
  }
  expect(await refused("update_page", { page: bills, title: "X" })).toContain(
    "is locked"
  )
  expect(await ask("query_rows", { table: bills })).toBe(before)
  const paid = await ask("press_button", {
    button: "Pay",
    page: listrik,
    confirmed: true,
  })
  await ask("undo", { change: undoId(paid) })

  // Halaman yang dikunci.
  await updatePage(home, { locked: true })
  for (const [name, input] of [
    ["edit_page", { page: home, append: "x" }],
    ["update_page", { page: home, title: "x" }],
    ["update_page", { page: home, width: "full" }],
  ] as const) {
    expect(await refused(name, input), name).toContain("is locked")
  }

  // Akun lain.
  updateDatabase(bills, lockTable(undefined))
  await saveEverything()
  await page.context().clearCookies()
  await page.evaluate(() => localStorage.clear())
  const stranger = await agent(await makeKey(await register(page), "write"))
  for (const [name, input] of [
    ...writes,
    ["edit_page", { page: home, append: "x" }],
    ["trash", { pages: [home] }],
    ["restore", { pages: [home] }],
    ["press_button", { button: "Pay", page: listrik, confirmed: true }],
  ] as const) {
    expect(await stranger.refused(name, input), name).toMatch(/There’s no/)
  }
  expect(await stranger.refused("undo", { change: undoId(paid) })).toContain(
    "can’t be undone here"
  )
  expect(await ask("query_rows", { table: bills })).toBe(before)
})
