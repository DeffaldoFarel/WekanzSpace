import { expect, test, type Page } from "@playwright/test"
import {
  createPage,
  editor,
  expectSaved,
  PNG,
  register,
  sidebar,
  titleBox,
} from "./helpers"
import { API } from "./server"

const ARTICLE = "https://berita.example/kopi"
const PREVIEW = "**/functions/link_preview/execute"

type Reply = { frame?: boolean; title?: string } | null

/** Situs luar diganti tiruannya, supaya uji tidak bergantung pada internet. */
async function fakeSites(page: Page, replies: Record<string, Reply> = {}) {
  const asked: string[] = []
  await page.route(PREVIEW, async (route) => {
    const { url } = route.request().postDataJSON().body
    asked.push(url)
    const reply = replies[url]
    await route.fulfill({
      json: {
        result: reply && {
          title: "Sejarah kopi",
          description: "Dari Ethiopia ke Nusantara",
          image: "/foto.png",
          icon: "",
          frame: false,
          ...reply,
        },
        logs: [],
      },
    })
  })
  await page.route(/\.example\/.*(png|ico)$/, (route) =>
    route.fulfill({ contentType: "image/png", body: PNG })
  )
  await page.route(/youtube-nocookie\.com|bingkai\.example/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Isi sematan</p>" })
  )
  return asked
}

async function paste(page: Page, text: string) {
  await page.evaluate((value) => navigator.clipboard.writeText(value), text)
  await page.keyboard.press("Control+V")
}

const choices = (page: Page) =>
  page.getByRole("listbox", { name: "Tampilkan tautan sebagai" })
const card = (page: Page) =>
  editor(page).getByRole("link", { name: /Sejarah kopi/ })
const frame = (page: Page) => editor(page).locator("iframe")

async function linkMenu(page: Page, item: string) {
  await editor(page).locator(".link-block").hover()
  await page.getByRole("button", { name: "Atur tautan" }).click()
  await page.getByRole("menuitem", { name: item }).click()
}

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
})

test("tautan yang ditempel menjadi kartu, dan tersimpan", async ({ page }) => {
  const asked = await fakeSites(page, { [ARTICLE]: {} })
  await register(page)
  await createPage(page, "Bacaan", "Pembuka")
  await page.keyboard.press("Enter")
  await paste(page, ARTICLE)
  await expect(choices(page).getByRole("option")).toHaveText([
    "Biarkan tautan",
    "Kartu pratinjau",
    "Sematkan isinya",
  ])
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(choices(page)).toHaveCount(0)
  await expect(card(page)).toContainText("Dari Ethiopia ke Nusantara")
  await expect(card(page)).toHaveAttribute("href", ARTICLE)
  await expect(
    card(page).locator('img[src="https://berita.example/foto.png"]')
  ).toBeVisible()
  // Kursor sudah siap di bawahnya.
  await page.keyboard.type("Penutup")
  await expect(editor(page)).toContainText("Penutup")
  await expectSaved(page)
  await page.reload()
  await expect(card(page)).toBeVisible()
  expect(asked).toEqual([ARTICLE])

  // Judulnya ikut dicari.
  await page.keyboard.press("Control+k")
  await page.getByRole("combobox").fill("sejarah kopi")
  await expect(page.getByRole("option", { name: /Bacaan/ })).toBeVisible()
  await page.keyboard.press("Escape")

  const opened = page.waitForEvent("popup")
  await page
    .context()
    .route(ARTICLE, (route) =>
      route.fulfill({ contentType: "text/html", body: "Artikel" })
    )
  await card(page).click()
  await (await opened).close()
  expect(page.context().pages()).toHaveLength(1)

  await linkMenu(page, "Jadikan tautan biasa")
  await expect(editor(page).locator("p a")).toHaveText("Sejarah kopi")
})

test("mengetik terus setelah menempel membiarkan tautannya", async ({
  page,
}) => {
  const asked = await fakeSites(page)
  await register(page)
  await createPage(page, "Catatan", "Lihat ")
  await paste(page, ARTICLE)
  await page.waitForTimeout(300)
  await expect(choices(page)).toHaveCount(0)

  await page.keyboard.press("Enter")
  await paste(page, ARTICLE)
  await expect(choices(page)).toBeVisible()
  await page.keyboard.press("Enter")
  await page.keyboard.type("Lanjut")
  await expect(choices(page)).toHaveCount(0)
  await expect(editor(page).locator("p", { hasText: "Lanjut" })).toHaveText(
    "Lanjut"
  )
  await expect(editor(page).locator("p a")).toHaveCount(2)
  expect(asked).toEqual([])
})

test("video disematkan, diatur tingginya, dan diganti alamatnya", async ({
  page,
}) => {
  await fakeSites(page, { "https://youtu.be/abc": {} })
  await register(page)
  await createPage(page, "Tontonan", "/youtube")
  await page.getByRole("option", { name: /^Sematan/ }).click()
  const address = page.getByLabel("Alamat untuk disematkan")
  await expect(address).toBeFocused()
  await address.fill("bukan alamat")
  await address.press("Enter")
  await expect(page.getByRole("alert")).toContainText("tidak dikenali")
  await address.fill("youtu.be/abc?t=30")
  await address.press("Enter")
  await expect(frame(page)).toHaveAttribute(
    "src",
    "https://www.youtube-nocookie.com/embed/abc?start=30"
  )
  await expect(
    page.frameLocator("iframe").getByText("Isi sematan")
  ).toBeVisible()
  const height = async () => (await frame(page).boundingBox())!.height
  const before = await height()

  const handle = page.getByRole("separator", { name: "Atur tinggi sematan" })
  await handle.hover()
  const grip = (await handle.boundingBox())!
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 8)
  await page.mouse.down()
  await page.mouse.move(grip.x + grip.width / 2, grip.y - 92, { steps: 8 })
  await page.mouse.up()
  await expect.poll(height).toBeCloseTo(before - 100, -1)
  await expectSaved(page)
  await page.reload()
  await expect.poll(height).toBeCloseTo(before - 100, -1)
  await handle.dblclick()
  await expect.poll(height).toBeCloseTo(before, -1)

  await linkMenu(page, "Ganti alamat")
  await address.fill("https://youtu.be/xyz")
  await address.press("Enter")
  await expect(frame(page)).toHaveAttribute("src", /embed\/xyz$/)
  await linkMenu(page, "Tampilkan sebagai kartu")
  await expect(frame(page)).toHaveCount(0)
  await expect(editor(page).locator(".link-block a")).toHaveAttribute(
    "href",
    "https://youtu.be/xyz"
  )
})

test("situs yang melarang disematkan menjadi kartu", async ({ page }) => {
  await fakeSites(page, {
    [ARTICLE]: { frame: false },
    "https://bingkai.example/a": { frame: true },
  })
  await register(page)
  await createPage(page, "Sumber", "Awal")
  await page.keyboard.press("Enter")
  await paste(page, ARTICLE)
  await page.getByRole("option", { name: "Sematkan isinya" }).click()
  await expect(page.getByText("tidak mengizinkan")).toBeVisible()
  await expect(card(page)).toBeVisible()

  await paste(page, "https://bingkai.example/a")
  await page.getByRole("option", { name: "Sematkan isinya" }).click()
  await expect(frame(page)).toHaveAttribute("src", "https://bingkai.example/a")
  // Isinya tidak boleh memindahkan halaman aplikasi.
  await expect(frame(page)).not.toHaveAttribute("sandbox", /top-navigation/)
})

test("alamat halaman sendiri menjadi tautan berjudul", async ({ page }) => {
  await fakeSites(page)
  await register(page)
  const url = await createPage(page, "Rencana")
  await createPage(page, "Indeks", "Awal")
  await page.keyboard.press("Enter")
  await paste(page, url)
  await page.getByRole("option", { name: "Tampilkan judul halaman" }).click()
  await editor(page).getByRole("link", { name: "Rencana" }).click()
  await expect(titleBox(page)).toHaveValue("Rencana")
})

test("halaman terkunci menampilkan kartu tanpa mengubahnya", async ({
  page,
}) => {
  const asked = await fakeSites(page, { [ARTICLE]: {} })
  await register(page)
  await createPage(page, "Kunci", ARTICLE)
  await page.keyboard.press("Space")
  await editor(page).locator(".bn-block-outer").first().hover()
  await page.getByRole("button", { name: "Buka menu blok" }).click()
  await page.getByRole("menuitem", { name: "Ubah menjadi" }).click()
  await page.getByRole("menuitem", { name: "Kartu tautan" }).click()
  await expect(card(page)).toBeVisible()
  await expectSaved(page)
  await page.getByRole("button", { name: "Menu halaman" }).click()
  await page.getByRole("menuitem", { name: "Kunci halaman" }).click()
  await expect(card(page)).toBeVisible()
  await expect(page.getByRole("button", { name: "Atur tautan" })).toHaveCount(0)
  await sidebar(page).getByRole("link", { name: "Kunci" }).click()
  expect(asked).toHaveLength(1)
})

test("server menolak alamat internal dan yang belum masuk", async ({
  page,
}) => {
  await register(page)
  const [request] = await Promise.all([
    page.waitForRequest(/\/api\/p\/[^/]+\/collections\//),
    page.reload(),
  ])
  const base = request.url().match(/^.*\/api\/p\/[^/]+/)![0]
  const ask = (url: string, headers: Record<string, string> = {}) =>
    page.request.post(`${base}/functions/link_preview/execute`, {
      data: { body: { url } },
      headers,
    })
  const authorization = (await request.allHeaders()).authorization
  for (const url of [`${API}/api/health`, "http://127.0.0.1"]) {
    const response = await ask(url, { authorization })
    expect(response.ok()).toBe(true)
    expect((await response.json()).result).toBeNull()
  }
  expect((await ask("https://contoh.id")).status()).toBe(400)
})
