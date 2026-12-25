import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { parseEnv } from "node:util"
import { serveStdio } from "@modelcontextprotocol/server/stdio"
import { connect } from "../src/lib/baseforge"
import { device } from "../src/lib/device"
import { createServer } from "./server"
import { ToolError } from "./workspace"

// Server untuk agen di komputer ini. Agennya yang menjalankan berkas ini, lalu
// berbicara lewat stdin dan stdout.

/** Stdout hanya untuk protokolnya; catatan lain ke stderr. */
console.log = console.info = console.debug = console.error
device.showError = (message) => console.error(message)

/** Ditulis `npm run mcp:key`. Isian dari lingkungannya didahulukan. */
const file = join(import.meta.dirname, "../.env.mcp.local")

const SETUP = "Ask the user to run “npm run mcp:key” in the WekanzSpace folder."

async function start() {
  const saved = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {}
  const setting = (name: string) => process.env[name] ?? saved[name]
  const baseUrl = setting("WEKANZSPACE_URL")
  const projectId = setting("WEKANZSPACE_PROJECT")
  const key = setting("WEKANZSPACE_KEY")
  if (!baseUrl || !projectId || !key) {
    throw new ToolError(`WekanzSpace isn’t connected yet. ${SETUP}`)
  }
  await connect({ baseUrl, projectId, key })
}

let started: Promise<void> | undefined
const reset = () => {
  started = undefined
}

serveStdio(() =>
  createServer({
    connect: () =>
      (started ??= start().catch((error: unknown) => {
        reset()
        throw error
      })),
    reset,
    help: `WekanzSpace no longer accepts this computer’s key. ${SETUP}`,
  })
)
