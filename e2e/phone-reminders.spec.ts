import { generateKeyPairSync } from "node:crypto"
import { mkdirSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"
import { expect } from "@playwright/test"
import { startGateway } from "./gateway"
import { PASSWORD, createPage, makeKey, register, test } from "./helpers"

type Sent = { fid: string; data: Record<string, string> }

/** Pengganti server Google: memberi token, lalu mencatat yang dikirim. */
async function startGoogle(folder: string) {
  const sent: Sent[] = []
  const server = createServer(async (request, response) => {
    let body = ""
    for await (const part of request) body += part
    response.setHeader("Content-Type", "application/json")
    if (request.url === "/token") {
      response.end(JSON.stringify({ access_token: "izin", expires_in: 3600 }))
    } else if (
      request.url === "/v1/projects/uji/messages:send" &&
      request.headers.authorization === "Bearer izin"
    ) {
      sent.push(JSON.parse(body).message)
      response.end("{}")
    } else response.writeHead(400).end("{}")
  }).listen(0, "127.0.0.1")
  await new Promise((resolve) => server.once("listening", resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
  mkdirSync(folder, { recursive: true })
  const keyFile = join(folder, "fcm-key.json")
  writeFileSync(
    keyFile,
    JSON.stringify({
      project_id: "uji",
      client_email: "uji@example.com",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      token_uri: `${url}/token`,
    })
  )
  return { sent, keyFile, url, stop: () => server.close() }
}

test.use({ userAgent: "Mozilla/5.0 (Linux; Android 15) WekanzSpace/1.1.0" })

test("pengingat dikirim ke ponsel saat aplikasinya tertutup", async ({
  page,
}, info) => {
  test.setTimeout(240_000)
  const google = await startGoogle(info.outputPath("google"))
  const gateway = await startGateway(info.outputPath("gateway"), {
    FCM_KEY: google.keyFile,
    FCM_URL: google.url,
  })
  try {
    await page.route("**/oauth/**", async (route) => {
      const { pathname } = new URL(route.request().url())
      await route.fulfill({
        response: await route.fetch({ url: gateway.url + pathname }),
      })
    })
    // Jawaban MainActivity.kt: izinnya diberikan, dan ini alamat ponselnya.
    await page.addInitScript(() => {
      const app = new EventTarget()
      Object.assign(window, {
        WekanzApp: Object.assign(app, {
          postMessage: (message: unknown) => {
            if (message !== '{"type":"notify"}') return
            const data = '{"type":"notify","device":"ponsel-uji-1"}'
            setTimeout(() =>
              app.dispatchEvent(new MessageEvent("message", { data }))
            )
          },
        }),
      })
    })

    const email = await register(page)
    await createPage(page, "Bayar listrik", "Jangan sampai telat")
    const id = page.url().match(/\/p\/([\w-]+)/)![1]

    await page.goto("/settings")
    const section = page.getByRole("region", {
      name: "Reminders on this phone",
    })
    await section.getByRole("button", { name: "Turn on", exact: true }).click()
    await expect(section).toContainText("9:00 AM")
    await section.getByRole("button", { name: "Run in the background" }).click()
    await section.getByLabel("Your password").fill(PASSWORD)
    await section.getByRole("button", { name: "Turn on", exact: true }).click()
    await expect(section.getByLabel("Your password")).toHaveCount(0)

    await section.getByRole("button", { name: "Send a test" }).click()
    await expect(page.getByText("Sent. It arrives in a moment.")).toBeVisible()
    expect(google.sent).toHaveLength(1)
    expect(google.sent[0]).toMatchObject({
      fid: "ponsel-uji-1",
      data: { title: "Reminders work on this phone" },
    })

    // Aplikasinya ditutup, dan pengingatnya baru dibuat dari perangkat lain.
    await page.goto("about:blank")
    const zone = await page.evaluate(
      () => Intl.DateTimeFormat().resolvedOptions().timeZone
    )
    const wallTime = (time: number) =>
      new Intl.DateTimeFormat("sv-SE", {
        timeZone: zone,
        dateStyle: "short",
        timeStyle: "short",
      })
        .format(time)
        .replace(" ", "T")
    const at = wallTime(Date.now() + 75_000)
    const reminder = { block: "blok-1", days: 0, text: "Rahasia di halaman" }
    const { baseUrl, projectId, key } = await makeKey(email, "write")
    const response = await fetch(
      `${baseUrl}/api/p/${projectId}/collections/pages/records/${id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          reminders: [
            { ...reminder, date: at },
            // Yang sudah lewat, dan yang belum waktunya.
            {
              ...reminder,
              block: "blok-2",
              date: wallTime(Date.now() - 3_600_000),
            },
            {
              ...reminder,
              block: "blok-3",
              date: wallTime(Date.now() + 7_200_000),
            },
          ],
        }),
      }
    )
    expect(response.status).toBe(200)

    await expect
      .poll(() => google.sent.length, {
        timeout: 150_000,
        intervals: [1000],
      })
      .toBe(2)
    expect(wallTime(Date.now()) >= at).toBe(true)
    const { fid, data } = google.sent[1]
    expect(fid).toBe("ponsel-uji-1")
    expect(data).toMatchObject({
      title: "Bayar listrik",
      path: `/p/${id}#blok-1`,
    })
    // Isi halamannya tidak ikut lewat server Google.
    expect(JSON.stringify(data)).not.toContain("Rahasia")
    // Menit berikutnya tidak mengirimnya lagi.
    await page.waitForTimeout(62_000)
    expect(google.sent).toHaveLength(2)

    await page.goto("/settings")
    await section.getByRole("button", { name: "Turn off reminders" }).click()
    await expect(
      section.getByRole("button", { name: "Turn on", exact: true })
    ).toBeVisible()

    // Pemberitahuan yang ditekan membuka halamannya.
    const handled = await page.evaluate(
      (detail) =>
        !dispatchEvent(
          new CustomEvent("appopen", { cancelable: true, detail })
        ),
      `/p/${id}`
    )
    expect(handled).toBe(true)
    await expect(page).toHaveURL(new RegExp(`/p/${id}`))
  } finally {
    await gateway.stop()
    google.stop()
  }
})
