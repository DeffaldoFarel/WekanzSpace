import { expect } from "@playwright/test"
import { editor, sidebar, signIn, test, titleBox } from "./helpers"

test("halaman baru yang dibuat sebelum daftarnya termuat tetap terbuka", async ({
  page,
}) => {
  await signIn(page)
  // Pemuatan pertama lambat, seperti di koneksi ponsel.
  let first = true
  await page.route("**/collections/pages/records?*", async (route) => {
    if (first) {
      first = false
      await new Promise((resolve) => setTimeout(resolve, 4000))
    }
    await route.fallback().catch(() => {})
  })
  await page.reload()
  await page.getByRole("button", { name: "New page" }).click()
  await titleBox(page).fill("Tergesa")
  await expect(editor(page)).toBeVisible()
  await expect(sidebar(page).getByText("Tergesa")).toBeVisible()
})
