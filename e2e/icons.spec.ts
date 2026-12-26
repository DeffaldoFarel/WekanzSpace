import { expect, type Page } from "@playwright/test"
import {
  PNG,
  createPage,
  expectSaved,
  sidebar,
  signIn,
  test,
  titleBox,
} from "./helpers"

const link = (page: Page, name: string) =>
  sidebar(page).getByRole("link", { name, exact: true })
const change = (page: Page) => page.getByRole("button", { name: /Change icon/ })

async function openPicker(page: Page) {
  await titleBox(page).hover()
  await page.getByRole("button", { name: "Add icon" }).click()
}

test("ikon garis: cari, warnai, dan ganti dengan emoji", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Tabungan")
  await openPicker(page)
  await page.getByRole("tab", { name: "Icons" }).click()
  await page.getByLabel("Search icons").fill("savings")
  await page.getByRole("button", { name: "piggy bank" }).click()
  await expect(
    link(page, "Tabungan").locator(".lucide-piggy-bank")
  ).toBeVisible()

  // Warnanya langsung terlihat, dan pilihannya tetap terbuka.
  await change(page).click()
  await expect(page.getByRole("tab", { name: "Icons" })).toHaveAttribute(
    "aria-selected",
    "true"
  )
  await expect(page.getByLabel("Search icons")).toBeFocused()
  await page.getByRole("button", { name: "Blue color" }).click()
  await expect(change(page).locator("svg")).toHaveClass(/text-blue/)
  await expect(page.getByLabel("Search icons")).toBeVisible()
  await page.keyboard.press("Escape")
  await expectSaved(page)
  await page.reload()
  await expect(change(page).locator("svg.lucide-piggy-bank")).toHaveClass(
    /text-blue/
  )

  await change(page).click()
  await page.getByRole("tab", { name: "Emoji" }).click()
  await page.getByRole("button", { name: "Food & drink" }).click()
  await expect(
    page.getByRole("button", { name: "Food & drink" })
  ).toHaveAttribute("aria-current", "true")
  await page.getByRole("button", { name: "Random emoji" }).click()
  await expect(change(page).locator("svg")).toHaveCount(0)
  await page.getByRole("button", { name: "Remove icon" }).click()
  await expect(change(page)).toHaveCount(0)
})

test("gambar unggahan menjadi ikon, dikecilkan, dan ikut disalin", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Logo")
  await openPicker(page)
  await page.getByRole("tab", { name: "Upload" }).click()
  const input = page.getByLabel("Icon image")
  await input.setInputFiles({
    name: "catatan.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("bukan gambar"),
  })
  await expect(page.getByText("Choose a PNG, JPG")).toBeVisible()
  await input.setInputFiles({
    name: "logo.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="500"><rect width="1000" height="500" fill="red"/></svg>'
    ),
  })
  const image = change(page).locator("img")
  await expect(image).toBeVisible()
  // SVG menjadi gambar biasa yang kecil.
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(192)
  await expect(link(page, "Logo").locator("img")).toBeVisible()
  await expectSaved(page)

  await page.getByRole("button", { name: "Page menu" }).click()
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await expect(titleBox(page)).toHaveValue("Logo (copy)")
  const icon = (title: string) =>
    link(page, title)
      .locator("img")
      .evaluate((img: HTMLImageElement) => img.src)
  await expect(link(page, "Logo (copy)").locator("img")).toBeVisible()
  // Filenya sendiri, karena file asli terhapus bersama halamannya.
  expect(await icon("Logo (copy)")).not.toBe(await icon("Logo"))
})

test("gambar yang ditempel menjadi ikon, bukan isi halaman", async ({
  page,
}) => {
  await signIn(page)
  await createPage(page, "Tempel")
  await openPicker(page)
  await page.getByRole("tab", { name: "Upload" }).click()
  await page.evaluate((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const data = new DataTransfer()
    data.items.add(new File([bytes], "tempel.png", { type: "image/png" }))
    document.activeElement!.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true })
    )
  }, PNG.toString("base64"))
  await expect(change(page).locator("img")).toBeVisible()
  await expect(page.locator(".bn-editor img")).toHaveCount(0)
})
