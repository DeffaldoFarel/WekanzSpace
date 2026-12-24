import { defineConfig, devices } from "@playwright/test"

const webPort = "5174"

// Memakai server dan data sendiri, terpisah dari `npm run dev`.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: "retain-on-failure",
  },
  // Memakai Edge/Chrome yang terpasang, jadi tidak perlu mengunduh browser.
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.PW_CHANNEL ?? "chrome",
      },
    },
  ],
  webServer: {
    command: "node scripts/dev.mjs",
    url: `http://localhost:${webPort}`,
    env: {
      WS_API_PORT: "5121",
      WS_WEB_PORT: webPort,
      WS_DATA_DIR: ".baseforge-e2e",
      WS_PREVIEW: "1",
      TRUST_PROXY: "true",
    },
    timeout: 60_000,
  },
})
