import { expect, type Page } from "@playwright/test"
import {
  createPage,
  editor,
  expectSaved,
  signIn,
  test,
  titleBox,
  withoutLive,
  pickOption,
} from "./helpers"

const synced = (page: Page) =>
  page.getByRole("region", { name: "Synced block" })
const inside = (page: Page) => synced(page).locator(".bn-editor")

async function writingPage(page: Page, title: string) {
  const url = await createPage(page, title)
  await titleBox(page).press("Enter")
  return url
}

async function insertSynced(page: Page) {
  await page.keyboard.type("/synced")
  await page
    .getByRole("option", { name: /^Synced block/ })
    .first()
    .click()
  await expect(inside(page)).toBeFocused()
}

/** Salin synced block yang ada di layar, lalu tempel di halaman baru. */
async function pasteOnNewPage(page: Page, title: string) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await synced(page).hover()
  await synced(page).getByRole("button", { name: "Copy synced block" }).click()
  await expect(page.getByText(/^Copied\. Paste it/)).toBeVisible()
  const url = await writingPage(page, title)
  await page.keyboard.press("ControlOrMeta+v")
  await expect(synced(page)).toHaveCount(1)
  return url
}

test("synced block: tulis sekali, tampil dan berubah di dua halaman", async ({
  page,
}) => {
  await signIn(page)
  const first = await writingPage(page, "Asal")
  await insertSynced(page)
  await page.keyboard.type("Alamat kantor lama")
  await expectSaved(page)

  await pasteOnNewPage(page, "Tujuan")
  await expect(inside(page)).toHaveText("Alamat kantor lama")
  await inside(page).click()
  await page.keyboard.press("End")
  await page.keyboard.type(" di Bandung")
  await expectSaved(page)

  await synced(page)
    .getByRole("button", { name: "Synced", exact: true })
    .click()
  await expect(page.getByText(/^Shown on 2 pages/)).toBeVisible()
  await page.getByRole("dialog").getByRole("link", { name: "Asal" }).click()
  await expect(page).toHaveURL(first)
  await expect(inside(page)).toHaveText("Alamat kantor lama di Bandung")
  // Tempat isinya bukan halaman.
  await expect(
    page.getByRole("navigation", { name: "Pages" }).getByRole("link")
  ).toHaveCount(2)
})

test("dua tempat di satu halaman mengikuti ketikan seketika", async ({
  page,
}) => {
  await signIn(page)
  await writingPage(page, "Kembar")
  await insertSynced(page)
  await page.keyboard.type("Satu")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.type("Di luar")
  await expect(inside(page)).toHaveText("Satu")

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await synced(page).hover()
  await synced(page).getByRole("button", { name: "Copy synced block" }).click()
  await page.getByText("Di luar").click()
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await page.keyboard.press("ControlOrMeta+v")
  await expect(synced(page)).toHaveCount(2)

  await inside(page).nth(1).click()
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Dua")
  await expect(inside(page).first()).toHaveText("SatuDua")
  await inside(page).first().getByText("Satu").click()
  await page.keyboard.press("End")
  await page.keyboard.type("!")
  await expect(inside(page).nth(1)).toHaveText("Satu!Dua")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(inside(page).nth(1)).toHaveText("SatuDua")
  await expectSaved(page)
  await page.reload()
  await expect(inside(page)).toHaveText(["SatuDua", "SatuDua"])
})

test("jadikan synced block, lalu lepaskan lagi", async ({ page }) => {
  await signIn(page)
  await writingPage(page, "Ubah")
  await page.keyboard.type("Catatan bersama")
  await editor(page).getByText("Catatan bersama").hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: "Turn into" }).hover()
  await page.getByRole("menuitem", { name: "Synced block" }).click()
  await expect(inside(page)).toHaveText("Catatan bersama")
  await expectSaved(page)

  await synced(page).hover()
  await synced(page).getByRole("button", { name: "Unsync" }).click()
  await expect(synced(page)).toHaveCount(0)
  await expect(editor(page)).toContainText("Catatan bersama")
  await expectSaved(page)
  await page.reload()
  await expect(editor(page)).toContainText("Catatan bersama")
})

test("isi synced block ikut di pencarian dan ekspor", async ({ page }) => {
  await signIn(page)
  await writingPage(page, "Rumah")
  await insertSynced(page)
  await page.keyboard.type("Kelelawar menggantung")
  await expectSaved(page)

  await page.keyboard.press("ControlOrMeta+k")
  await page.keyboard.type("kelelawar")
  await expect(page.getByRole("option", { name: /Rumah/ })).toContainText(
    "Kelelawar menggantung"
  )
  await page.keyboard.press("Escape")

  const waiting = page.waitForEvent("download")
  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Export" }).click()
  const parts: Buffer[] = []
  for await (const part of await (await waiting).createReadStream()) {
    parts.push(part as Buffer)
  }
  expect(Buffer.concat(parts).toString("utf8")).toBe(
    "# Rumah\n\nKelelawar menggantung\n"
  )
})

test("halaman terkunci tidak bisa mengubah synced block, dan Backspace tidak menghapusnya", async ({
  page,
}) => {
  await signIn(page)
  await writingPage(page, "Kunci")
  await insertSynced(page)
  await page.keyboard.type("Tetap")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Backspace")
  await expect(synced(page)).toHaveCount(1)
  await expectSaved(page)

  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Lock page" }).click()
  await expect(inside(page)).toHaveAttribute("contenteditable", "false")
  await expect(
    synced(page).getByRole("button", { name: "Unsync" })
  ).toHaveCount(0)
})

test("blok bisa diseret masuk dan keluar, dan synced block dihapus lewat menunya", async ({
  page,
}) => {
  await signIn(page)
  await writingPage(page, "Seret")
  await insertSynced(page)
  await page.keyboard.type("Dalam")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.type("Luar")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Akhir")

  const drag = async (text: string, target: string) => {
    await editor(page).getByText(text, { exact: true }).hover()
    const handle = page.locator(".bn-side-menu [draggable=true]")
    // Gagang blok sebelumnya bisa masih tampil sesaat.
    await expect(handle).toHaveCount(1)
    const from = (await handle.boundingBox())!
    const to = (await editor(page)
      .getByText(target, { exact: true })
      .boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + 20, to.y + to.height - 6, { steps: 8 })
    await page.mouse.move(to.x + 21, to.y + to.height - 3, { steps: 2 })
    await page.waitForTimeout(150)
    await page.mouse.up()
  }
  await drag("Luar", "Dalam")
  await expect(inside(page)).toHaveText(/^(DalamLuar|LuarDalam)$/)
  await expect(page.getByText("Luar", { exact: true })).toHaveCount(1)
  // Tidak bisa masuk ke dalam dirinya sendiri.
  await drag("Synced", "Dalam")
  await expect(synced(page)).toHaveCount(1)
  await expect(inside(page)).toHaveText(/^(DalamLuar|LuarDalam)$/)
  await drag("Dalam", "Akhir")
  await expect(inside(page)).toHaveText("Luar")
  await expect(page.getByText("Dalam", { exact: true })).toHaveCount(1)
  await expectSaved(page)

  await synced(page)
    .getByRole("button", { name: "Synced", exact: true })
    .hover()
  await page.getByRole("button", { name: "Open block menu" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(synced(page)).toHaveCount(0)
  await expect(editor(page)).toHaveText(/^(AkhirDalam|DalamAkhir)$/)
})

test("diubah di dua tab: pilih versi yang dipakai", async ({
  page,
  context,
}) => {
  await withoutLive(context)
  await signIn(page)
  const url = await writingPage(page, "Bentrok")
  await insertSynced(page)
  await page.keyboard.type("Awal")
  await expectSaved(page)
  const other = await context.newPage()
  await other.goto(url)
  await expect(inside(other)).toHaveText("Awal")

  const write = async (tab: Page, text: string) => {
    await inside(tab).click()
    await tab.keyboard.press("End")
    await tab.keyboard.type(text)
  }
  await write(other, " kiri")
  await expectSaved(other)
  await write(page, " kanan")
  await expect(synced(page).getByRole("alert")).toBeVisible()
  await synced(page).getByRole("button", { name: "Use the other" }).click()
  await expect(inside(page)).toHaveText("Awal kiri")
  await expect(synced(page).getByRole("alert")).toHaveCount(0)

  await write(page, " lagi")
  await expectSaved(page)
  await write(other, " milikku")
  await synced(other).getByRole("button", { name: "Keep mine" }).click()
  await expect(synced(other).getByRole("alert")).toHaveCount(0)
  await expectSaved(other)
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(inside(page)).toHaveText("Awal kiri milikku")
})

test("pengingat di synced block membuka halaman yang menampilkannya", async ({
  page,
}) => {
  await signIn(page)
  // Tanggal setempat, dalam bentuk 2026-12-24.
  const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString("sv")
  await writingPage(page, "Papan")
  await insertSynced(page)
  await page.keyboard.type("Bayar listrik @tom")
  await page
    .getByRole("option", { name: /^Tomorrow/ })
    .first()
    .click()
  await inside(page).getByRole("button", { name: "Date: Tomorrow" }).click()
  await page.getByRole("textbox", { name: "Date", exact: true }).fill(yesterday)
  await pickOption(page.getByLabel("Remind"), "On the day")
  await page.getByRole("button", { name: "Save" }).click()
  await expectSaved(page)
  const bell = page.getByRole("button", { name: /^Reminders/ })
  await expect(bell).toContainText("1")
  await createPage(page, "Lain")
  await bell.click()
  const item = page.getByRole("dialog").getByRole("link", { name: /Papan/ })
  await expect(item).toContainText("Bayar listrik")
  await item.click()
  await expect(inside(page)).toContainText("Bayar listrik")
})

test("isi yang tidak lagi ditampilkan ikut terhapus bersama halamannya", async ({
  page,
}) => {
  await signIn(page)
  const url = await writingPage(page, "Sementara")
  await insertSynced(page)
  await page.keyboard.type("Sekali pakai")
  await expectSaved(page)
  await page.getByRole("link", { name: "Sementara" }).hover()
  await page.getByRole("button", { name: "Sementara menu" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await expect(page.getByRole("link", { name: "Sementara" })).toHaveCount(0)

  // Yang baru dibuat hari ini tidak pernah dihapus.
  await page.clock.setSystemTime(Date.now() + 2 * 24 * 60 * 60 * 1000)
  await page.goto("/trash")
  await page.getByRole("button", { name: "Delete permanently" }).click()
  const hidden = page.waitForRequest(
    (request) =>
      request.method() === "DELETE" &&
      request.url().includes("/collections/pages/records/") &&
      !request.url().endsWith(url.split("/p/")[1])
  )
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete permanently" })
    .click()
  expect((await (await hidden).response())?.ok()).toBe(true)
})
