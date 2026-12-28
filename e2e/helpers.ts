import { randomBytes } from "node:crypto"
import { crc32, deflateSync } from "node:zlib"
import { randomUUID } from "node:crypto"
import { expect, type Locator, type Page } from "@playwright/test"
import { API, admin, project, randomIp } from "./server"

export { signIn, test, withoutLive } from "./account"

export const PASSWORD = "rahasia-123"

// PNG 2×2 yang sah.
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==",
  "base64"
)

/** PNG berisi titik acak, jadi ukurannya besar seperti foto. */
export function noise(width: number, height: number) {
  const part = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name), data])
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, sum])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 2], 8)
  const rows = randomBytes((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) rows[y * (width * 3 + 1)] = 0
  return Buffer.concat([
    PNG.subarray(0, 8),
    part("IHDR", head),
    part("IDAT", deflateSync(rows, { level: 1 })),
    part("IEND", Buffer.alloc(0)),
  ])
}

/** Akun baru sekali pakai, untuk uji yang mengubah akun atau butuh orang lain. */
export async function register(page: Page, name = "Uji") {
  // Bentuk alamat ini yang dibersihkan setelah uji selesai (clean-up.ts).
  const email = `uji-${randomUUID()}@example.com`
  const ip = randomIp()
  await page.route("**/auth/register", (route) =>
    route.continue({
      headers: {
        ...route.request().headers(),
        "x-forwarded-for": ip,
      },
    })
  )
  await page.goto("/register")
  await page.getByLabel("Name").fill(name)
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible()
  return email
}

/** Pilih aksi tombol lewat pencariannya. `field` adalah pilihannya. */
export async function chooseAction(field: Locator, name: string) {
  const page = field.page()
  await field.click()
  await page.getByLabel("Search actions").fill(name)
  await page.getByRole("option", { name, exact: true }).click()
  await expect(field).toContainText(name)
}

/** Pilih satu isi `Select` menurut tulisannya. */
export async function pickOption(field: Locator, name: string | RegExp) {
  const page = field.page()
  await field.click()
  await page.getByRole("option", { name, exact: true }).click()
  // Daftarnya tetap terpasang setelah tertutup.
  await expect(
    page.locator('[data-slot="select-content"]').filter({ visible: true })
  ).toHaveCount(0)
}

/** Tambahkan syarat untuk kolom `name`, atau "Formula". */
export async function addFilter(scope: Page | Locator, name: string) {
  const page = "page" in scope ? scope.page() : scope
  await scope.getByRole("button", { name: "Add filter" }).click()
  const menu = page.getByRole("dialog", { name: "Add filter" })
  await menu.getByRole("option", { name, exact: true }).click()
  // Bukan menurut perannya: di belakang dialog rumus, perannya sudah tidak ada.
  await expect(page.getByPlaceholder("Search columns…")).toHaveCount(0)
}

/** Pilih beberapa isi sebuah syarat, lalu tutup daftarnya. */
export async function pickValues(scope: Page | Locator, ...names: string[]) {
  const page = "page" in scope ? scope.page() : scope
  const field = scope.getByRole("button", { name: /^Value: / })
  await field.click()
  for (const name of names) {
    await page.getByRole("option", { name, exact: true }).click()
  }
  await page.keyboard.press("Escape")
  await expect(page.getByRole("option")).toHaveCount(0)
}

export const sidebar = (page: Page) =>
  page.getByRole("navigation", { name: "Pages" })
/** Hasil pencarian yang judulnya `name`. Pencariannya harus sudah terbuka. */
const found = (page: Page, name: string) =>
  page
    .getByRole("dialog")
    .getByRole("option")
    .filter({ has: page.getByText(name, { exact: true }) })

/** Buka lewat pencarian, karena tabel tidak ada di sidebar. */
export async function openPage(page: Page, name: string) {
  await page.keyboard.press("Control+k")
  await page.getByRole("dialog").getByRole("combobox").fill(name)
  await found(page, name).first().click()
  await expect(titleBox(page)).toHaveValue(name)
}

/** Masih ada, atau sudah di Sampah, menurut pencarian. */
export async function expectPage(page: Page, name: string, exists: boolean) {
  await page.keyboard.press("Control+k")
  const query = page.getByRole("dialog").getByRole("combobox")
  await query.fill(name)
  await expect(found(page, name)).toHaveCount(exists ? 1 : 0)
  await page.keyboard.press("Escape")
  await expect(query).toHaveCount(0)
}

export const editor = (page: Page | Locator) => page.locator(".bn-editor")
export const titleBox = (page: Page | Locator) => page.getByLabel("Page title")

export const saveStatus = (page: Page) =>
  page.getByRole("banner").getByRole("status")

/** Header menampilkan "Tersimpan" hanya setelah semuanya masuk ke server. */
export const expectSaved = (page: Page) =>
  expect(saveStatus(page)).toHaveText("Saved")

export async function createPage(page: Page, title: string, body?: string) {
  const before = page.url()
  await page.getByRole("button", { name: "New page" }).click()
  await expect(page).not.toHaveURL(before)
  await titleBox(page).fill(title)
  await expect(editor(page)).toBeVisible()
  if (body) {
    await titleBox(page).press("Enter")
    await page.keyboard.type(body)
    await expect(saveStatus(page)).not.toHaveText("Saved")
  }
  await expectSaved(page)
  return page.url()
}

/** Tambahkan gambar 2×2 di baris baru pada akhir isi halaman. */
export async function uploadImage(page: Page, name = "titik.png") {
  await editor(page).click()
  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/image")
  await page.getByRole("option", { name: /^Image/ }).click()
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: "image/png", buffer: PNG })
  await expect
    .poll(() =>
      editor(page)
        .locator("img")
        .evaluate((el: HTMLImageElement) => el.naturalWidth)
    )
    .toBe(2)
  await expectSaved(page)
}

/** Tanpa SMTP, BaseForge menaruh email di kotak keluar yang bisa dibaca admin. */
export async function emailLink(
  email: string,
  action: "verify-email" | "confirm-password-reset"
) {
  const call = await admin()
  const mails = Object.values(
    await call<object>("/settings/mail/outbox")
  ).flat() as unknown[]
  const pattern = new RegExp(`http[^"\\s\\\\<]*${action}\\?token=[^"\\s\\\\<]*`)
  const links = mails
    .map((mail) => JSON.stringify(mail))
    .filter((mail) => mail.includes(email))
    .flatMap((mail) => mail.match(pattern) ?? [])
    .map((link) => link.replaceAll("&amp;", "&"))
  // Email otomatis saat mendaftar tidak membawa alamat kembali ke aplikasi.
  const link = links.find((l) => l.includes("redirect_to"))
  if (!link) throw new Error(`Tidak ada tautan ${action} untuk ${email}`)
  return link
}

/** Isi sel yang tampil, bukan kotak tanggal yang sedang terbuka untuknya. */
export const cell = (page: Page | Locator, column: string, row: string) =>
  page
    .getByLabel(new RegExp(`^${column}, ${row.replace(/[{}]/g, "\\$&")}(:|$)`))
    .and(page.locator(":not(input[type=date])"))

/** Tabel baru langsung jadi, dan menunggu namanya diketik di judulnya. */
export async function nameTable(page: Page, title: string) {
  const name = page.getByLabel("Table name").last()
  await expect(name).toBeFocused()
  await page.keyboard.type(title)
  await page.keyboard.press("Enter")
}

/** Buat tabel di akhir halaman yang terbuka, lalu buka selayar penuh. */
export async function insertTable(page: Page, title: string) {
  await editor(page).locator(".bn-block-outer").last().click()
  // Editor memasang kursornya sesaat setelah diklik.
  await page.waitForTimeout(150)
  await page.keyboard.press("Control+End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("/table view")
  await page.getByRole("option", { name: /^Table view/ }).click()
  await nameTable(page, title)
  const block = page.getByRole("region", { name: `Table ${title}` })
  await expect(block).toBeVisible()
  await expectSaved(page)
  await block.getByRole("link", { name: "Open as full page" }).click()
  await expect(titleBox(page)).toHaveValue(title)
  return page.url()
}

/** Tabel di dalam halaman baru, terbuka selayar penuh. */
export async function createTable(page: Page, title: string) {
  await createPage(page, "Rumah")
  return insertTable(page, title)
}

export async function fill(
  page: Page,
  column: string,
  row: string,
  value: string
) {
  await cell(page, column, row).dblclick()
  const input = page.locator(
    `:is(input, textarea)[aria-label="${column}, ${row}"]`
  )
  await input.fill(value)
  await input.press("Enter")
}

/** Membuka salah satu pengaturan di menu Options tabelnya. */
export async function openOption(page: Page, name: string) {
  await page.getByRole("button", { name: "Options", exact: true }).click()
  await page
    .getByRole("dialog", { name: "Options" })
    .getByRole("button", { name })
    .click()
}

export async function addRow(page: Page, name: string) {
  await page.getByRole("button", { name: "New row" }).click()
  // Namanya langsung siap diketik.
  await expect(page.locator('input[aria-label^="Name, "]')).toBeFocused()
  await page.keyboard.type(name)
  await page.keyboard.press("Enter")
  await expect(cell(page, "Name", name)).toBeVisible()
}

/** Panel samping berisi baris yang baru dibuka. */
export const panel = (page: Page) =>
  page.getByRole("complementary", { name: "Opened row" })

/** Dari panel samping ke halaman penuhnya. */
export async function enlargeRow(page: Page) {
  await panel(page).getByRole("link", { name: "Open as full page" }).click()
  await expect(panel(page)).toHaveCount(0)
}

/** Buka baris dari tabel, sampai selayar penuh. */
export async function openRow(page: Page, name: string) {
  await page.getByRole("link", { name: `Open ${name}` }).click()
  await enlargeRow(page)
}

export async function addColumn(page: Page, type: string, name: string) {
  await page.getByRole("button", { name: "Add column" }).click()
  await page
    .getByRole("listbox")
    .getByRole("option", { name: type, exact: true })
    .click()
  await page.getByLabel("Column name").fill(name)
  await page.keyboard.press("Enter")
  await expect(page.getByLabel("Column name")).toHaveCount(0)
}

/** Buka menu sebuah kolom, lalu salah satu barisnya. */
export async function openColumnMenu(page: Page, column: string, item: string) {
  // Menu sebelumnya masih ada sebentar selama menutup.
  await expect(page.getByLabel("Column name")).toHaveCount(0)
  await page
    .getByRole("button", { name: `${column} column` })
    .click({ button: "right" })
  await columnMenuItem(page, item).click()
}
/** Barisnya bisa berakhir dengan yang sedang berlaku, misalnya jenisnya. */
export const columnMenuItem = (page: Page, item: string) =>
  page
    .getByRole("dialog")
    .filter({ has: page.getByLabel("Column name") })
    .getByRole("button", { name: new RegExp(`^${item}`) })

export async function addView(
  page: Page,
  type: "Board" | "Calendar" | "List" | "Gallery" | "Pivot table"
) {
  await page.getByRole("button", { name: "Add view" }).click()
  await page.getByRole("menuitem", { name: type }).click()
}

/** Yang baru dijatuhkan masih meluncur sebentar, jadi letaknya belum pasti. */
export const settled = (page: Page) =>
  page.evaluate(async () => {
    const moving = document
      .getAnimations()
      .filter(
        ({ timeline, effect }) =>
          timeline === document.timeline &&
          effect?.getTiming().iterations !== Infinity
      )
    await Promise.allSettled(moving.map(({ finished }) => finished))
  })

/** Tarik `from` lalu jatuhkan di `ratio` tinggi `to` (0 atas, 1 bawah). */
export async function drag(
  page: Page,
  from: Locator,
  to: Locator,
  ratio = 0.5
) {
  await from.scrollIntoViewIfNeeded()
  await settled(page)
  const start = (await from.boundingBox())!
  const end = (await to.boundingBox())!
  const x = start.x + Math.min(20, start.width / 2)
  const y = start.y + start.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 10, y + 10)
  await page.mouse.move(end.x + 40, end.y + end.height * ratio, { steps: 8 })
  // Orang juga berhenti sejenak sebelum melepas.
  await page.waitForTimeout(150)
  await page.mouse.up()
}

/** Kunci API pribadi untuk menjalankan kode aplikasi di luar browser. */
export async function makeKey(email: string, scope: "read" | "write") {
  const { id } = await project()
  const call = async (path: string, body: object, token?: string) => {
    const response = await fetch(`${API}/api/p/${id}/auth/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": randomIp(),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(await response.text())
    return response.json()
  }
  const { accessToken } = await call("login", { email, password: PASSWORD })
  const { key } = await call(
    "api-keys",
    { name: "uji", scope, password: PASSWORD },
    accessToken
  )
  return { baseUrl: API, projectId: id, key: key as string }
}

/** Pindahkan baris ke Trash dari menu pegangan atau kartunya. */
export async function trashRow(page: Page, name: string) {
  await page
    .getByRole("button", { name: new RegExp(`^(Move|Actions for) ${name}$`) })
    .click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
}

/** Pilihan di "Lock page", di menu halaman yang terbuka. */
export async function lockPage(page: Page, choice = "Everything") {
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Page menu" })
    .click()
  await page.getByRole("menuitem", { name: "Lock page" }).click()
  await page.getByRole("menuitemradio", { name: choice }).click()
  await expect(page.getByRole("menu")).toHaveCount(0)
}

/** Tempel seperti salinan dari Excel, ke sel yang sedang fokus. */
export const paste = (page: Page, text: string) =>
  page.evaluate((text) => {
    const data = new DataTransfer()
    data.setData("text/plain", text)
    data.setData("text/html", "<table></table>")
    document.body.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      })
    )
  }, text)
