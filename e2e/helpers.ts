import { randomUUID } from "node:crypto"
import fs from "node:fs"
import { expect, type APIRequestContext, type Page } from "@playwright/test"

export const PASSWORD = "rahasia-123"

export async function register(page: Page, name = "Uji") {
  const email = `uji-${randomUUID()}@example.com`
  // BaseForge membatasi pendaftaran per alamat IP; tiap akun uji memakai IP sendiri.
  const ip = Array.from({ length: 3 }, () => Math.floor(Math.random() * 256))
  await page.route("**/auth/register", (route) =>
    route.continue({
      headers: {
        ...route.request().headers(),
        "x-forwarded-for": `10.${ip.join(".")}`,
      },
    })
  )
  await page.goto("/register")
  await page.getByLabel("Nama").fill(name)
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Kata sandi").fill(PASSWORD)
  await page.getByRole("button", { name: "Daftar" }).click()
  await expect(page.getByRole("button", { name: "Menu akun" })).toBeVisible()
  return email
}

export const sidebar = (page: Page) =>
  page.getByRole("navigation", { name: "Halaman" })
export const editor = (page: Page) => page.locator(".bn-editor")
export const titleBox = (page: Page) => page.getByLabel("Judul halaman")

export const saveStatus = (page: Page) =>
  page.getByRole("banner").getByRole("status")

/** Header menampilkan "Tersimpan" hanya setelah semuanya masuk ke server. */
export const expectSaved = (page: Page) =>
  expect(saveStatus(page)).toHaveText("Tersimpan")

export async function createPage(page: Page, title: string, body?: string) {
  const before = page.url()
  await page.getByRole("button", { name: "Halaman baru" }).click()
  await expect(page).not.toHaveURL(before)
  await titleBox(page).fill(title)
  await expect(editor(page)).toBeVisible()
  if (body) {
    await titleBox(page).press("Enter")
    await page.keyboard.type(body)
    await expect(saveStatus(page)).not.toHaveText("Tersimpan")
  }
  await expectSaved(page)
  return page.url()
}

/** Tanpa SMTP, BaseForge menaruh email di kotak keluar yang bisa dibaca admin. */
export async function emailLink(
  request: APIRequestContext,
  email: string,
  action: "verify-email" | "confirm-password-reset"
) {
  const api = "http://localhost:5121/api/admin"
  const admin = JSON.parse(fs.readFileSync(".baseforge-e2e/admin.json", "utf8"))
  const login = await request.post(`${api}/auth/login`, { data: admin })
  const { token } = await login.json()
  const response = await request.get(`${api}/settings/mail/outbox`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const mails = Object.values(await response.json()).flat() as unknown[]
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
