import { expect, type Page } from "@playwright/test"
import { startGateway, type Gateway } from "./gateway"
import {
  PASSWORD,
  cell,
  chooseAction,
  createTable,
  expectSaved,
  makeKey,
  openOption,
  register,
  test,
  pickOption,
} from "./helpers"

// Jadwal berjalan di gerbang yang sama dengan agen, juga saat aplikasinya
// tertutup.

let gateway: Gateway
// Playwright mengharuskan argumen pertamanya ditulis begini.
// eslint-disable-next-line no-empty-pattern
test.beforeAll(async ({}, info) => {
  gateway = await startGateway(info.outputPath("gateway"))
})
test.afterAll(() => gateway.stop())

/** Di server, Caddy meneruskan alamat ini ke gerbangnya. */
const reachGateway = (page: Page) =>
  page.route("**/oauth/schedules", async (route) =>
    route.fulfill({
      response: await route.fetch({ url: `${gateway.url}/oauth/schedules` }),
    })
  )

/** Jam dinding semenit lagi, dan sisa waktunya cukup untuk menyimpannya. */
function soon() {
  const at = new Date(Date.now() + 75_000)
  const pad = (part: number) => String(part).padStart(2, "0")
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`
}

test("jadwal berjalan di server saat aplikasinya tertutup", async ({
  page,
}) => {
  test.setTimeout(240_000)
  await reachGateway(page)
  const email = await register(page)
  const table = await createTable(page, "Tagihan")

  await openOption(page, "Automations")
  const dialog = page.getByRole("dialog")

  // Aksi yang butuh layar tidak ditawarkan.
  await dialog.getByRole("button", { name: "Add automation" }).click()
  await pickOption(dialog.getByLabel("Runs"), "At set times")
  const save = dialog.getByRole("button", { name: "Save" })
  await expect(save).toBeDisabled()
  await dialog.getByRole("button", { name: /^Do this/ }).click()
  await expect(
    page.getByRole("option", { name: "Create a page" })
  ).toBeVisible()
  for (const name of ["Open a link", "Copy text", "Export rows to CSV"]) {
    await expect(page.getByRole("option", { name })).toHaveCount(0)
  }
  await page.keyboard.press("Escape")

  const first = dialog.getByRole("region", { name: "Action 1" })
  await dialog.getByLabel("Name", { exact: true }).fill("Tagihan rutin")
  await first.getByRole("button", { name: "Fill a column" }).click()
  await pickOption(first.getByLabel("Column to fill"), "Name")
  await first.getByLabel("Value", { exact: true }).fill("Listrik")
  await dialog.getByRole("button", { name: "Add another action" }).click()
  const second = dialog.getByRole("region", { name: "Action 2" })
  await chooseAction(
    second.getByRole("button", { name: /^Then/ }),
    "Change rows in a table"
  )
  await second.getByRole("button", { name: "Fill a column" }).click()
  await pickOption(second.getByLabel("Column to fill"), "Status")
  await pickOption(second.getByLabel("Value", { exact: true }), "In progress")
  await dialog.getByLabel("Time", { exact: true }).fill(soon())
  await save.click()

  // Izinnya baru diminta saat dibutuhkan, dan boleh ditunda.
  const password = dialog.getByLabel("Your password")
  await expect(dialog).toContainText("Run in the background?")
  await dialog.getByRole("button", { name: "Not now" }).click()
  const item = dialog.getByRole("listitem")
  await expect(item).not.toContainText("Next:")
  await dialog.getByRole("button", { name: "Run in the background" }).click()
  await password.fill("salah-sekali")
  await dialog.getByRole("button", { name: "Turn on" }).click()
  await expect(dialog.getByRole("alert")).toHaveText(/password/i)
  await password.fill(PASSWORD)
  await dialog.getByRole("button", { name: "Turn on" }).click()
  await expect(dialog.getByText(/^Runs in the background/)).toBeVisible()
  await expect(item).toContainText("Next:")
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await expectSaved(page)

  // Tidak ada tab yang terbuka selama jadwalnya berjalan.
  await page.goto("about:blank")
  const { baseUrl, projectId, key } = await makeKey(email, "read")
  const result = async () => {
    const response = await fetch(
      `${baseUrl}/api/p/${projectId}/collections/databases/records`,
      { headers: { Authorization: `Bearer ${key}` } }
    )
    const { items } = await response.json()
    return items[0].automations.schedules[0].result?.message
  }
  await expect
    .poll(result, { timeout: 150_000, intervals: [3000] })
    .toContain("Row added to “Tagihan”.")

  await page.goto(table)
  await expect(cell(page, "Name", "Listrik")).toHaveCount(1)
  await expect(cell(page, "Status", "Listrik")).toHaveText("In progress")
  await openOption(page, "Automations")
  await expect(item).toContainText("Last run")

  // Dijalankan sekarang dari aplikasinya, lalu dimatikan dan dibuang.
  await item.getByRole("button", { name: "Run Tagihan rutin now" }).click()
  await expect(page.getByText(/Row added to “Tagihan”/).last()).toBeVisible()
  await item.getByRole("switch").click()
  await expect(item).not.toContainText("Next:")
  await item.getByRole("button", { name: "Delete Tagihan rutin" }).click()
  await expect(item).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(cell(page, "Name", "Listrik")).toHaveCount(2)
  await expectSaved(page)

  // Settings mencatatnya, dan mematikannya mencabut kuncinya.
  await page.goto("/settings")
  const apps = page.getByRole("list", { name: "Connected apps" })
  const section = page.getByRole("region", { name: "Run in the background" })
  await expect(apps).toBeVisible()
  await expect(apps).not.toContainText("Schedules")
  await section.getByRole("button", { name: "Activity" }).click()
  await expect(dialog.getByRole("list", { name: "Changes" })).toContainText(
    "Tagihan rutin"
  )
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Turn off" }).click()
  await expect(
    section.getByRole("button", { name: "Run in the background" })
  ).toBeVisible()
  await expect(section.getByRole("button", { name: "Activity" })).toHaveCount(0)
  await expect(apps).not.toContainText("Schedules")
})

test("ditanya sekali untuk baris berulang, dan bertahan saat ganti password", async ({
  page,
}) => {
  await reachGateway(page)
  await register(page)
  await createTable(page, "Tagihan")
  await openOption(page, "Repeating rows")
  const dialog = page.getByRole("dialog")
  const known = page.waitForResponse("**/oauth/schedules")
  const add = async (name: string) => {
    await dialog.getByRole("button", { name: "Add repeating row" }).click()
    // Baru ditanya bila sudah diketahui jadwalnya belum menyala.
    await known
    await page.waitForTimeout(150)
    await dialog.getByLabel("Name of the row").fill(name)
    await dialog.getByRole("button", { name: "Save" }).click()
  }
  const items = dialog.getByRole("listitem")
  await add("Listrik")
  await dialog.getByRole("button", { name: "Not now" }).click()
  await expect(items).toHaveCount(1)
  await add("Air")
  await expect(items).toHaveCount(2)
  await page.keyboard.press("Escape")
  await expectSaved(page)

  await page.goto("/settings")
  const section = page.getByRole("region", { name: "Run in the background" })
  await section.getByRole("button", { name: "Run in the background" }).click()
  await section.getByLabel("Your password").fill(PASSWORD)
  await section.getByRole("button", { name: "Turn on" }).click()
  const off = section.getByRole("button", { name: "Turn off" })
  await expect(off).toBeVisible()

  await page.getByRole("button", { name: "Change password…" }).click()
  await page.getByLabel("Current password").fill(PASSWORD)
  await page.getByLabel("New password").fill(`${PASSWORD}-baru`)
  await page.getByRole("button", { name: "Change password" }).click()
  await expect(page.getByText("Password changed.")).toBeVisible()
  await expect(page.getByText(/no longer runs/)).toHaveCount(0)
  await page.reload()
  await expect(off).toBeVisible()
})

test("hanya pemiliknya yang bisa menyalakan jadwal, dengan kuncinya sendiri", async ({
  page,
}) => {
  const call = (method: string, token?: string, body?: object) =>
    fetch(`${gateway.url}/oauth/schedules`, {
      method,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: body && JSON.stringify(body),
    }).then(({ status }) => status)
  const email = await register(page)
  const own = await makeKey(email, "write")
  const readOnly = await makeKey(email, "read")
  const token = await page.evaluate(
    () => JSON.parse(localStorage.getItem("wekanzspace_auth")!).token
  )
  await page.context().clearCookies()
  await page.evaluate(() => localStorage.clear())
  const other = await makeKey(await register(page, "Lain"), "write")

  expect(await call("GET")).toBe(401)
  expect(await call("GET", own.key)).toBe(401)
  expect(await call("GET", token)).toBe(200)
  expect(await call("POST", token, { key: other.key })).toBe(400)
  expect(await call("POST", token, { key: readOnly.key })).toBe(400)
  expect(await call("POST", token, {})).toBe(400)
  expect(await call("POST", token, { key: own.key })).toBe(200)
  expect(await call("DELETE", token)).toBe(200)
})
