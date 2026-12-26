import { expect } from "@playwright/test"
import {
  PNG,
  createPage,
  editor,
  emailLink,
  expectSaved,
  register,
  saveStatus,
  sidebar,
  titleBox,
  signIn,
  test,
  withoutLive,
} from "./helpers"

test("menulis, memuat ulang, keluar, lalu masuk lagi", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const { email, password } = await signIn(page)
  await createPage(page, "Meeting notes", "Anggaran disetujui")

  await page.reload()
  await expect(titleBox(page)).toHaveValue("Meeting notes")
  await expect(editor(page)).toContainText("Anggaran disetujui")

  await page.getByRole("button", { name: "Account menu" }).click()
  await page.getByRole("menuitem", { name: "Log out" }).click()
  await expect(page).toHaveURL(/\/login$/)

  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill("salah-sekali")
  await page.getByRole("button", { name: "Log in" }).click()
  await expect(page.getByRole("alert")).toHaveText(
    "Incorrect email or password."
  )
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Log in" }).click()
  await expect(editor(page)).toContainText("Anggaran disetujui")
  expect(errors).toEqual([])
})

test("membuka halaman saja tidak menyimpan apa pun", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Diam", "isi")
  const writes: string[] = []
  page.on("request", (request) => {
    if (["PATCH", "POST"].includes(request.method())) writes.push(request.url())
  })
  await page.reload()
  await expect(editor(page)).toContainText("isi")
  await page.waitForTimeout(1500)
  expect(writes.filter((url) => url.includes("/collections/"))).toEqual([])
})

test("halaman bertingkat, seret, dan urutan bertahan", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Proyek")
  await createPage(page, "Ide")
  await createPage(page, "Arsip")
  const link = (name: string) =>
    sidebar(page).getByRole("link", { name, exact: true })

  await link("Proyek").hover()
  await page.getByRole("button", { name: "Add sub-page to Proyek" }).click()
  await titleBox(page).fill("Rencana")
  await expectSaved(page)
  await expect(sidebar(page).getByRole("link")).toHaveText([
    "Proyek",
    "Rencana",
    "Ide",
    "Arsip",
  ])

  const drag = async (name: string, target: string, ratio: number) => {
    const from = (await link(name).boundingBox())!
    const to = (await link(target).boundingBox())!
    const saved = page.waitForResponse(
      (r) => r.request().method() === "PATCH" && r.ok()
    )
    await page.mouse.move(from.x + 30, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + 40, from.y + from.height / 2 + 10)
    await page.mouse.move(to.x + 40, to.y + to.height * ratio, { steps: 8 })
    await page.mouse.up()
    await saved
  }
  await drag("Arsip", "Proyek", 0.5)
  await drag("Ide", "Proyek", 0.1)
  const expected = ["Ide", "Proyek", "Rencana", "Arsip"]
  await expect(sidebar(page).getByRole("link")).toHaveText(expected)
  await page.reload()
  await expect(sidebar(page).getByRole("link")).toHaveText(expected)
})

test("mencari judul dan isi, tanpa halaman di sampah", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Resep", "Nasi goreng kampung pedas")
  await createPage(page, "Belanja", "Beli kecap")
  await page.keyboard.press("Control+k")
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("combobox").fill("kampung")
  await expect(dialog.getByRole("option")).toHaveCount(1)
  await expect(dialog.getByRole("option")).toContainText("Nasi goreng kampung")
  await page.keyboard.press("Enter")
  await expect(titleBox(page)).toHaveValue("Resep")

  await sidebar(page).getByRole("link", { name: "Resep" }).hover()
  await page.getByRole("button", { name: "Resep menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await expect(titleBox(page)).toHaveValue("Belanja")
  await page.keyboard.press("Control+k")
  await dialog.getByRole("combobox").fill("kampung")
  await expect(dialog).toContainText("No matching pages.")
})

test("sampah: pulihkan dan hapus permanen beserta isinya", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Induk")
  await sidebar(page).getByRole("link", { name: "Induk" }).hover()
  await page.getByRole("button", { name: "Add sub-page to Induk" }).click()
  await titleBox(page).fill("Anak")
  await expectSaved(page)

  const trash = async () => {
    await sidebar(page).getByRole("link", { name: "Induk" }).hover()
    await page.getByRole("button", { name: "Induk menu" }).click()
    await page.getByRole("menuitem", { name: "Move to Trash" }).click()
    await expect(page.getByText("No pages yet")).toBeVisible()
    await page.getByRole("link", { name: "Trash" }).click()
  }
  await trash()
  await page.getByRole("button", { name: "Restore" }).click()
  await expect(page.getByText("Trash is empty.")).toBeVisible()
  await expect(sidebar(page).getByRole("link")).toHaveText(["Induk", "Anak"])

  await sidebar(page).getByRole("link", { name: "Induk" }).click()
  await trash()
  await page.getByRole("button", { name: "Delete permanently" }).click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("1 sub-page")
  await dialog.getByRole("button", { name: "Delete permanently" }).click()
  await expect(page.getByText("Trash is empty.")).toBeVisible()
  await page.reload()
  await expect(page.getByText("Trash is empty.")).toBeVisible()
})

test("gambar tampil lagi setelah dimuat ulang dan tidak bisa dibuka tanpa login", async ({
  page,
  request,
}) => {
  await signIn(page)
  await createPage(page, "Album")
  await titleBox(page).press("Enter")
  await page.keyboard.type("/image")
  await page.getByRole("option", { name: /^Image/ }).click()
  const uploaded = page.waitForResponse(
    (r) => r.url().includes("/page_files/") && r.request().method() === "POST"
  )
  await page.locator('input[type="file"]').setInputFiles({
    name: "foto liburan.png",
    mimeType: "image/png",
    buffer: PNG,
  })
  expect((await uploaded).ok()).toBe(true)
  const image = editor(page).locator("img")
  const width = () => image.evaluate((el: HTMLImageElement) => el.naturalWidth)
  await expect.poll(width).toBe(2)
  await expectSaved(page)

  const served = page.waitForResponse((r) => r.url().includes("/api/files/"))
  await page.reload()
  const url = (await served).url()
  await expect.poll(width).toBe(2)
  expect((await request.get(url)).status()).toBe(404)
})

test("dua tab: perubahan yang lebih baru tidak pernah tertimpa diam-diam", async ({
  page,
  context,
}) => {
  await withoutLive(context)
  await signIn(page)
  const url = await createPage(page, "Bersama", "awal")
  const other = await context.newPage()
  await other.goto(url)
  await editor(other).getByText("awal").click()
  await other.keyboard.press("End")
  await other.keyboard.type(" dari tab dua")
  await expectSaved(other)

  // Tab pertama belum tahu ada versi baru saat mulai mengetik.
  await editor(page).getByText("awal").click()
  await page.keyboard.press("End")
  await page.keyboard.type(" dari tab satu")
  await expect(page.getByRole("alert")).toContainText("was also changed")
  await other.reload()
  await expect(editor(other)).toContainText("awal dari tab dua")

  await page.getByRole("button", { name: "Save mine as a copy" }).click()
  await expect(titleBox(page)).toHaveValue("Bersama (copy)")
  await expect(editor(page)).toContainText("awal dari tab satu")
  await page.goto(url)
  await expect(editor(page)).toContainText("awal dari tab dua")
})

test("server terputus: tulisan bertahan walau tab dimuat ulang", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Kereta", "sebelum")
  await page.route("**/api/p/**", (route) => route.abort())
  await editor(page).getByText("sebelum").click()
  await page.keyboard.press("End")
  await page.keyboard.type(" terowongan")
  await expect(saveStatus(page)).toContainText("Not saved")

  page.on("dialog", (dialog) => void dialog.accept())
  await page.unroute("**/api/p/**")
  await page.reload()
  await expect(editor(page)).toContainText("sebelum terowongan")
  await expectSaved(page)
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("ws-draft")) throw new Error("cadangan tertinggal")
    }
  })
})

test("pengguna lain tidak bisa membuka halaman", async ({ page, browser }) => {
  await signIn(page)
  const url = await createPage(page, "Rahasia", "isi rahasia")
  const context = await browser.newContext()
  const stranger = await context.newPage()
  await register(stranger, "Budi")
  await stranger.goto(url)
  await expect(stranger.getByText("This page wasn’t found.")).toBeVisible()
  await expect(sidebar(stranger).getByRole("link")).toHaveCount(0)
  await context.close()
})

test("sesi yang kedaluwarsa diperpanjang bersamaan di dua tab", async ({
  page,
  context,
}) => {
  await signIn(page)
  const url = await createPage(page, "Sesi", "isi")
  const other = await context.newPage()
  await other.goto(url)
  await expect(editor(other)).toContainText("isi")
  // Rusak access token saja, seperti setelah 15 menit.
  await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem("wekanzspace_auth")!)
    auth.token = "kedaluwarsa"
    localStorage.setItem("wekanzspace_auth", JSON.stringify(auth))
  })
  await Promise.all([page.reload(), other.reload()])
  for (const tab of [page, other]) {
    await expect(editor(tab)).toContainText("isi")
    await expect(tab).toHaveURL(url)
  }
})

test("lupa kata sandi lewat tautan email", async ({ page }) => {
  const email = await register(page)
  await page.getByRole("button", { name: "Account menu" }).click()
  await page.getByRole("menuitem", { name: "Log out" }).click()
  await page.getByRole("link", { name: "Forgot password" }).click()
  await page.getByLabel("Email").fill(email)
  await page.getByRole("button", { name: "Send link" }).click()
  await expect(page.getByText("Check your email")).toBeVisible()

  await page.goto(await emailLink(email, "confirm-password-reset"))
  await expect(page).toHaveURL(/\/reset-password/)
  await page.getByLabel("Password", { exact: true }).fill("sandi-baru-456")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill("sandi-baru-456")
  await page.getByRole("button", { name: "Log in" }).click()
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible()
})

test("verifikasi email", async ({ page }) => {
  const email = await register(page)
  const menu = page.getByRole("button", { name: "Account menu" })
  const verify = page.getByRole("menuitem", { name: "Verify email" })
  await menu.click()
  await verify.click()
  await expect(page.getByText("A verification link was sent")).toBeVisible()
  await page.goto(await emailLink(email, "verify-email"))
  await expect(page.getByText("No pages yet")).toBeVisible()
  await menu.click()
  await expect(page.getByRole("menuitem", { name: "Log out" })).toBeVisible()
  await expect(verify).toHaveCount(0)
})

test("kembali ke tab lama memuat perubahan dari tab lain", async ({
  page,
  context,
}) => {
  await signIn(page)
  const url = await createPage(page, "Segar", "awal")
  const other = await context.newPage()
  await other.goto(url)
  await editor(other).getByText("awal").click()
  await other.keyboard.press("End")
  await other.keyboard.type(" lalu baru")
  await expectSaved(other)
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(editor(page)).toContainText("awal lalu baru")

  // Versi yang baru dimuat bisa langsung disunting tanpa konflik.
  await editor(page).getByText("awal lalu baru").click()
  await page.keyboard.press("End")
  await page.keyboard.type(" sekali")
  await expectSaved(page)
  await expect(page.getByRole("alert")).toHaveCount(0)
})

const LONG =
  "Resep rendang nenek yang tidak boleh sampai hilang dari catatan ini"

test("riwayat: isi yang terhapus bisa dilihat dan dipulihkan", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Rendang", LONG)
  const history = page.getByRole("button", { name: "Page history" })
  const dialog = page.getByRole("dialog")
  await history.click()
  await expect(dialog).toContainText("No earlier versions")
  // Selama kosong, dialognya tidak setinggi layar.
  await expect
    .poll(async () => (await dialog.boundingBox())!.height)
    .toBeLessThan(250)
  await page.keyboard.press("Escape")

  const recorded = () =>
    page.waitForResponse(
      (r) =>
        r.url().includes("/page_versions/") &&
        r.request().method() === "POST" &&
        r.ok()
    )
  const cleared = recorded()
  await editor(page).getByText(LONG).click()
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type("baru")
  await cleared
  await expectSaved(page)

  await history.click()
  await expect(dialog.locator(".bn-editor")).toContainText(LONG)
  await dialog.getByRole("button", { name: "Restore this version" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(editor(page)).toContainText(LONG)
  await page.reload()
  await expect(editor(page)).toContainText(LONG)

  // Isi sebelum pemulihan juga tidak hilang.
  await history.click()
  const versions = dialog.getByRole("list", { name: "Version" })
  await expect(versions.getByRole("button")).toHaveCount(2)
  await expect(dialog.locator(".bn-editor")).toContainText("baru")
})

test("riwayat: versi tab lain yang ditimpa tetap tersimpan", async ({
  page,
  context,
}) => {
  await withoutLive(context)
  await signIn(page)
  const url = await createPage(page, "Timpa", "awal")
  const other = await context.newPage()
  await other.goto(url)
  await editor(other).getByText("awal").click()
  await other.keyboard.press("End")
  await other.keyboard.type(" dari tab dua")
  await expectSaved(other)
  await editor(page).getByText("awal").click()
  await page.keyboard.press("End")
  await page.keyboard.type(" dari tab satu")
  await page.getByRole("button", { name: "Overwrite with mine" }).click()
  await expectSaved(page)
  await page.reload()
  await expect(editor(page)).toContainText("awal dari tab satu")
  await page.getByRole("button", { name: "Page history" }).click()
  await expect(page.getByRole("dialog").locator(".bn-editor")).toContainText(
    "awal dari tab dua"
  )
})
