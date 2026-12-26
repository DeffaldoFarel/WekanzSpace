import { randomUUID } from "node:crypto"
import { expect, type Page } from "@playwright/test"
import {
  closeApps,
  connectApp,
  logIn,
  startGateway,
  type Gateway,
} from "./gateway"
import {
  PASSWORD,
  createPage,
  editor,
  expectPage,
  makeKey,
  openPage,
  register,
  test,
  pickOption,
} from "./helpers"

// Agen dari luar komputer ini: login dan izin di browser, lalu MCP lewat HTTP.

let gateway: Gateway
// Playwright mengharuskan argumen pertamanya ditulis begini.
// eslint-disable-next-line no-empty-pattern
test.beforeAll(async ({}, info) => {
  gateway = await startGateway(info.outputPath("gateway"))
})
test.afterAll(() => gateway.stop())
test.afterEach(closeApps)

/** Sambungkan dari awal sampai bisa dipakai. */
async function connect(
  page: Page,
  email: string,
  write: boolean,
  name?: string
) {
  const app = await connectApp(gateway, name)
  await page.goto(await app.askLogin())
  await logIn(page, email)
  if (write) await page.getByLabel("Read and make changes").check()
  const answer = await app.finish(() =>
    page.getByRole("button", { name: "Allow" }).click()
  )
  return { app, tools: await app.use(answer) }
}

test("login, memilih izin dan halaman, lalu agen menulis; Settings mencatatnya dan bisa memutus", async ({
  page,
}) => {
  const email = await register(page)
  await createPage(page, "Rumah tangga", "daftar belanja")
  await createPage(page, "Keuangan", "saldo rahasia")

  const app = await connectApp(gateway, "Asisten <b>")
  await page.goto(await app.askLogin())
  await expect(page.getByRole("heading")).toHaveText("Connect Asisten <b>")
  await expect(page.getByText("an app on this device")).toBeVisible()
  await logIn(page, email, "salah-sekali")
  await expect(page.getByRole("alert")).toHaveText(
    "Incorrect email or password."
  )
  await expect(page.getByLabel("Email")).toHaveValue(email)
  await logIn(page, email)

  await expect(page.getByRole("heading")).toHaveText("Allow Asisten <b>?")
  await expect(page.getByText(email)).toBeVisible()
  await expect(page.getByLabel("Only read")).toBeChecked()
  await page.getByLabel("Read and make changes").check()
  await page.getByLabel("Keuangan").uncheck()
  const answer = await app.finish(() =>
    page.getByRole("button", { name: "Allow" }).click()
  )
  const tools = await app.use(answer)

  const { tools: known } = await tools.client.listTools()
  expect(known).toHaveLength(24)
  // Komputer yang menjalankannya bukan milik pengguna.
  const { properties } = known.find(({ name }) => name === "add_file")!
    .inputSchema as { properties: object }
  expect(properties).toHaveProperty("url")
  expect(properties).not.toHaveProperty("path")
  const list = await tools.ask("list_pages")
  expect(list).toContain("Rumah tangga")
  expect(list).not.toContain("Keuangan")
  expect(await tools.ask("search", { query: "rahasia" })).toContain(
    "Nothing found"
  )
  await tools.refused("read_page", { page: "Keuangan" })
  const edited = await tools.ask("edit_page", {
    page: "Rumah tangga",
    append: "beli sabun",
  })
  await tools.ask("undo", { change: edited.match(/change: ([\w-]+)/)![1] })
  await tools.ask("create_page", { title: "Dari agen", markdown: "halo" })

  // Kode yang sama tidak bisa dipakai dua kali.
  await expect(app.use(answer)).rejects.toThrow()

  await page.goto("/settings")
  const row = page
    .getByRole("list", { name: "Connected apps" })
    .getByRole("listitem")
  await expect(row).toHaveCount(1)
  await expect(row).toContainText("Asisten <b>")
  await expect(row).toContainText("Can make changes · All pages except 1")

  await row.getByRole("button", { name: "Activity" }).click()
  const changes = page
    .getByRole("list", { name: "Changes" })
    .getByRole("listitem")
  await expect(changes).toHaveCount(3)
  await expect(changes.nth(0)).toContainText("Create a page")
  await expect(changes.nth(1)).toContainText("Undone: Saved “Rumah tangga”")
  await expect(changes.nth(2)).toContainText("Edit a page")
  await changes.nth(0).getByRole("link", { name: "Open" }).click()
  await expect(editor(page)).toContainText("halo")

  // Batas yang diganti langsung berlaku.
  await page.goto("/settings")
  await row.getByRole("button", { name: "Pages" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("checkbox", { name: "Keuangan" })).toBeChecked()
  await pickOption(dialog.getByLabel("Access"), "Only the pages I choose")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(row).toContainText("Only 1 page")
  expect(await tools.ask("read_page", { page: "Keuangan" })).toContain(
    "saldo rahasia"
  )
  await tools.refused("read_page", { page: "Dari agen" })
  expect(await tools.refused("create_page", { title: "Baru" })).toContain(
    "only add pages inside"
  )

  await row.getByRole("button", { name: "Disconnect" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Disconnect" })
    .click()
  await expect(page.getByText("No apps are connected.")).toBeVisible()
  await expect(tools.call("list_pages")).rejects.toThrow()
  // Penyegarnya juga mati, jadi aplikasinya harus login lagi.
  await expect(app.use()).rejects.toThrow()
  await page.getByRole("button", { name: "All activity" }).click()
  await expect(changes).toHaveCount(3)
  await expect(changes.nth(0)).toContainText("Asisten <b> · Create a page")
})

test("izin membaca saja, dan bertahan setelah gerbangnya dijalankan ulang", async ({
  page,
}, info) => {
  const own = await startGateway(info.outputPath("restart"))
  try {
    const email = await register(page)
    await createPage(page, "Catatan", "isi awal")
    const app = await connectApp(own)
    await page.goto(await app.askLogin())
    await logIn(page, email)
    const answer = await app.finish(() =>
      page.getByRole("button", { name: "Allow" }).click()
    )
    const tools = await app.use(answer)
    expect(app.saved.tokens!.scope).toBe("read")
    expect(
      await tools.refused("edit_page", { page: "Catatan", append: "x" })
    ).toContain("only allowed this app to read")

    await own.restart()
    expect(await tools.ask("read_page", { page: "Catatan" })).toContain(
      "isi awal"
    )
    // Tokennya habis: ditukar tanpa login lagi.
    const { access_token: before } = app.saved.tokens!
    app.saved.tokens = { ...app.saved.tokens!, access_token: "ws_access_habis" }
    const again = await app.use()
    expect(await again.ask("list_pages")).toContain("Catatan")
    expect(app.saved.tokens!.access_token).not.toBe(before)

    await page.goto("/")
    await openPage(page, "Catatan")
    await expect(editor(page)).toHaveText("isi awal")
  } finally {
    await own.stop()
  }
})

test("menolak, mencabut dari aplikasinya, dan ganti kata sandi", async ({
  page,
}) => {
  const email = await register(page)
  const denied = await connectApp(gateway)
  await page.goto(await denied.askLogin())
  await logIn(page, email)
  const refusal = await denied.finish(() =>
    page.getByRole("button", { name: "Cancel" }).click()
  )
  expect(refusal.get("error")).toBe("access_denied")
  expect(refusal.has("code")).toBe(false)

  const { app, tools } = await connect(page, email, true, "Satu")
  const second = await connect(page, email, false, "Dua")
  const revoked = await fetch(`${gateway.url}/oauth/revoke`, {
    method: "POST",
    body: new URLSearchParams({ token: app.saved.tokens!.refresh_token! }),
  })
  expect(revoked.status).toBe(200)
  await expect(tools.call("list_pages")).rejects.toThrow()
  await page.goto("/settings")
  const rows = page
    .getByRole("list", { name: "Connected apps" })
    .getByRole("listitem")
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText("Dua")

  await page.getByRole("button", { name: "Change password…" }).click()
  await page.getByLabel("Current password").fill(PASSWORD)
  await page.getByLabel("New password").fill("sandi-baru-456")
  await page.getByRole("button", { name: "Change password" }).click()
  await expect(page.getByText("Password changed.")).toBeVisible()
  await expect(second.tools.call("list_pages")).rejects.toThrow()
})

test("dua akun lewat gerbang yang sama tidak bercampur", async ({
  page,
  browser,
}) => {
  const other = await browser.newPage()
  const [mine, theirs] = [await register(page), await register(other)]
  await createPage(page, "Milik pertama", "satu")
  await createPage(other, "Milik kedua", "dua")
  const [a, b] = [
    await connect(page, mine, true),
    await connect(other, theirs, true),
  ]
  const lists = await Promise.all(
    [a, b, a, b].map(({ tools }) => tools.ask("list_pages"))
  )
  for (const [index, list] of lists.entries()) {
    const first = index % 2 === 0
    expect(list.includes("Milik pertama")).toBe(first)
    expect(list.includes("Milik kedua")).toBe(!first)
  }
  await b.tools.refused("read_page", { page: "Milik pertama" })
  await b.tools.ask("create_page", { title: "Titipan" })
  await page.goto("/")
  await expectPage(page, "Milik pertama", true)
  await expectPage(page, "Titipan", false)
  await other.close()
})

test("yang tidak sah ditolak", async ({ page, browser }) => {
  const email = await register(page)
  const post = (path: string, body: BodyInit, headers = {}) =>
    fetch(gateway.url + path, { method: "POST", body, headers })
  const ping = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" })
  const json = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  }

  const anonymous = await post("/mcp", ping, json)
  expect(anonymous.status).toBe(401)
  const challenge = anonymous.headers.get("WWW-Authenticate")!
  const metadata = challenge.match(/resource_metadata="([^"]+)"/)![1]
  const resource = await (await fetch(metadata)).json()
  expect(resource.resource).toBe(`${gateway.url}/mcp`)
  // Kunci BaseForge bukan token gerbang ini.
  const { key } = await makeKey(email, "read")
  const wrong = await post("/mcp", ping, {
    ...json,
    Authorization: `Bearer ${key}`,
  })
  expect(wrong.status).toBe(401)
  expect(wrong.headers.get("WWW-Authenticate")).toContain("invalid_token")

  const app = await connectApp(gateway)
  const login = await app.askLogin()
  const changed = (name: string, value: string) => {
    const url = new URL(login)
    url.searchParams.set(name, value)
    return url.href
  }
  // Alamat kembali yang tidak terdaftar tidak pernah dikunjungi.
  for (const [name, value] of [
    ["redirect_uri", "https://example.com/callback"],
    ["client_id", "ws_app_tidak-ada"],
    ["client_id", "https://localhost/metadata.json"],
  ]) {
    const response = await page.goto(changed(name, value))
    expect(response!.status()).toBe(400)
    await expect(page.getByRole("heading")).toHaveText("Couldn’t connect")
  }
  for (const [name, value, error] of [
    ["code_challenge_method", "plain", "invalid_request"],
    ["resource", "https://example.com/mcp", "invalid_target"],
    ["response_type", "token", "unsupported_response_type"],
  ]) {
    const { status, headers } = await fetch(changed(name, value), {
      redirect: "manual",
    })
    expect(status).toBe(303)
    const back = new URL(headers.get("Location")!)
    expect(back.searchParams.get("error")).toBe(error)
  }

  // Permintaan milik browser lain tidak bisa dilanjutkan.
  await page.goto(login)
  const request = await page.locator("[name=request]").inputValue()
  const stranger = await browser.newPage()
  await stranger.goto(login)
  await stranger
    .locator("[name=request]")
    .evaluate((input: HTMLInputElement, value) => {
      input.value = value
    }, request)
  await logIn(stranger, email)
  await expect(stranger.getByText("This page has expired.")).toBeVisible()
  await stranger.close()

  // Kode yang dicuri tidak berguna tanpa rahasia aplikasinya.
  await logIn(page, email)
  const answer = await app.finish(() =>
    page.getByRole("button", { name: "Allow" }).click()
  )
  const stolen = await post(
    "/oauth/token",
    new URLSearchParams({
      grant_type: "authorization_code",
      code: answer.get("code")!,
      client_id: app.saved.client!.client_id,
      redirect_uri: new URL(login).searchParams.get("redirect_uri")!,
      code_verifier: randomUUID() + randomUUID(),
    })
  )
  expect(stolen.status).toBe(400)
  expect((await stolen.json()).error).toBe("invalid_grant")
  await expect(app.use(answer)).rejects.toThrow()
  // Kunci yang sudah terlanjur dibuat ikut dicabut; sisanya kunci di atas.
  await page.goto("/settings")
  await expect(
    page.getByRole("list", { name: "Connected apps" }).getByRole("listitem")
  ).toHaveCount(1)
})
