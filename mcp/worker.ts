import { createMcpHandler } from "@modelcontextprotocol/server"
import { openAccount, type Settings } from "./account"
import { createServer } from "./server"

// Satu proses untuk satu aplikasi yang tersambung, dijalankan mcp/http.ts.
// Kode aplikasi menyimpan isi akun di memori, jadi akun tidak bisa tercampur.

/** Dari gerbang. Kuncinya tidak lewat argumen atau lingkungan proses. */
export type ToWorker =
  | { type: "open"; settings: Settings }
  | {
      type: "request"
      id: number
      headers: Record<string, string>
      body: string
    }
export type FromWorker =
  | { type: "rejected" }
  | {
      type: "response"
      id: number
      status: number
      headers: Record<string, string>
      body: string
    }

const answer = (message: FromWorker) => process.send!(message)

let settings: Settings
const account = openAccount({
  settings: () => settings,
  local: false,
  // claude.ai menerima sekitar 150.000 huruf per jawaban.
  mostImage: 140_000,
  help: "WekanzSpace is no longer connected. Ask the user to connect it again.",
  readOnly:
    "Nothing was changed: the user only allowed this app to read. They can connect WekanzSpace again and allow changes.",
  onRejected: () => answer({ type: "rejected" }),
})
const handler = createMcpHandler(() => createServer(account), {
  // Alatnya tidak pernah berubah, jadi tidak ada yang perlu ditunggu.
  maxSubscriptions: 0,
  onerror: console.error,
})

process.on("message", async (message: ToWorker) => {
  if (message.type === "open") {
    settings = message.settings
    return
  }
  const { id, headers, body } = message
  try {
    const response = await handler.fetch(
      new Request("http://worker/mcp", { method: "POST", headers, body })
    )
    answer({
      type: "response",
      id,
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    })
  } catch (error) {
    console.error(error)
    answer({ type: "response", id, status: 500, headers: {}, body: "" })
  }
})
/** Gerbangnya berhenti. */
process.on("disconnect", () => process.exit())
