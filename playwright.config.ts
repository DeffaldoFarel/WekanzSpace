import { defineConfig, devices } from "@playwright/test"
import { WEB } from "./e2e/server"

// Memakai server `npm run dev` yang sedang menyala, atau menyalakannya dulu.
// Akun uji dihapus lagi setelah selesai.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  globalTeardown: "./e2e/clean-up.ts",
  workers: 6,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL: WEB,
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
    command: "npm run dev",
    url: WEB,
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
