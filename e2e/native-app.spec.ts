import { expect } from "@playwright/test"
import { createTable, addRow, openOption, signIn, test } from "./helpers"

test("aplikasi Android menerima file dan warna bilahnya", async ({ page }) => {
  await page.addInitScript(() => {
    const received: unknown[] = []
    Object.assign(window, {
      received,
      WekanzApp: {
        postMessage: (message: string | ArrayBuffer) =>
          received.push(
            typeof message === "string"
              ? JSON.parse(message)
              : new TextDecoder().decode(message)
          ),
      },
    })
  })
  const received = () =>
    page.evaluate(() => (window as unknown as { received: unknown[] }).received)

  await signIn(page)
  expect(await received()).toContainEqual({ type: "color", color: "#ffffff" })

  await createTable(page, "Belanja")
  await addRow(page, "Beras")
  await openOption(page, "Export view as CSV")
  await expect
    .poll(received)
    .toContainEqual(expect.objectContaining({ type: "file", open: false }))
  const messages = await received()
  const at = messages.findIndex(
    (message) => (message as { type?: string }).type === "file"
  )
  expect(messages[at]).toMatchObject({ name: "Belanja.csv" })
  expect(messages[at + 1]).toContain("Beras")
})
