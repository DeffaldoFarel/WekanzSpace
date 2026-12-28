import { readFileSync } from "node:fs"
import { expect, type Page } from "@playwright/test"
import { createPage, editor, expectSaved, signIn, test } from "./helpers"

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as {
  version: string
}

/** Server menjawab bahwa versi ini yang terpasang. */
const install = (page: Page, installed: string) =>
  page.route("**/version.json", (route) =>
    route.fulfill({ json: { version: installed } })
  )
const comeBack = async (page: Page) => {
  const answered = page.waitForResponse("**/version.json")
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange"))
  )
  await answered
}

test("versinya tampil di Settings, dan versi baru ditawarkan sekali", async ({
  page,
}) => {
  const notice = page.getByText("A new version is available.")
  await signIn(page)
  await page.goto("/settings")
  await expect(page.getByText(`WekanzSpace ${version}`)).toBeVisible()

  await install(page, version)
  await comeBack(page)
  await install(page, "99.0.0")
  await comeBack(page)
  await comeBack(page)
  await expect(notice).toHaveCount(1)

  await install(page, version)
  await comeBack(page)
  await expect(notice).toHaveCount(0)
})

test("memuat ulang menyimpan tulisan terakhir lebih dulu", async ({ page }) => {
  await signIn(page)
  await createPage(page, "Versi", "awal")
  await install(page, "99.0.0")
  await comeBack(page)
  await page.keyboard.type(" dan akhir")

  // Selama server tidak terjangkau, tulisannya tidak boleh ditinggalkan.
  await page.route("**/api/**", (route) => route.abort())
  const reload = page.getByRole("button", { name: "Reload" })
  await reload.click()
  await expect(page.getByText("Some changes aren’t saved yet")).toBeVisible()
  await expect(reload).toBeVisible()

  await page.unroute("**/api/**")
  const loaded = page.waitForEvent("load")
  await reload.click()
  await loaded
  await expect(editor(page)).toContainText("awal dan akhir")
  await expectSaved(page)
})

test("What’s new ditandai sampai dibuka, lewat menu akun atau Settings", async ({
  page,
}) => {
  await signIn(page)
  const account = page.getByRole("button", { name: "Account menu" })
  const dot = account.locator('[data-tip^="New version"]')
  await expect(dot).toBeVisible()
  await account.click()
  await page.getByRole("menuitem", { name: "What’s new" }).click()
  await expect(
    page.getByRole("heading", { name: "What’s new", exact: true })
  ).toBeVisible()
  const newest = page.getByRole("region", { name: /^Version / }).first()
  await expect(newest.locator("time")).toHaveText(/\d{4}$/)
  await expect(dot).toHaveCount(0)
  await page.reload()
  await expect(newest).toBeVisible()
  await expect(dot).toHaveCount(0)

  await page.goto("/settings")
  await page.getByRole("link", { name: /^WekanzSpace \d/ }).click()
  await expect(page).toHaveURL(/\/whats-new$/)
})
