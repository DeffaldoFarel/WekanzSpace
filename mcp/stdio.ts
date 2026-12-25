import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { setTimeout } from "node:timers/promises"
import { parseEnv } from "node:util"
import { serveStdio } from "@modelcontextprotocol/server/stdio"
import { connect } from "../src/lib/baseforge"
import { createServer } from "./server"
import { ToolError } from "./workspace"

// Server untuk agen di komputer ini. Agennya yang menjalankan berkas ini, lalu
// berbicara lewat stdin dan stdout.

/** Stdout hanya untuk protokolnya; catatan lain ke stderr. */
console.log = console.info = console.debug = console.error

/**
 * BaseForge menerima 300 permintaan semenit dari satu kunci. Yang kelebihan
 * ditolak sebelum dikerjakan, jadi aman ditunggu lalu dikirim lagi.
 */
const LIMIT_MS = 70_000
const send = globalThis.fetch
globalThis.fetch = async (...request) => {
  const end = Date.now() + LIMIT_MS
  for (;;) {
    const response = await send(...request)
    if (response.status !== 429 || Date.now() > end) return response
    await setTimeout(2000)
  }
}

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
    readOnly: `Nothing was changed: this computer’s key can only read. ${SETUP} It asks whether agents may also make changes.`,
  })
)
