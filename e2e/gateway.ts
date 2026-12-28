import { spawn, type ChildProcess } from "node:child_process"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import {
  Client,
  StreamableHTTPClientTransport,
  type OAuthClientInformationMixed,
  type OAuthTokens,
} from "@modelcontextprotocol/client"
import { expect, type Page } from "@playwright/test"
import { toolsOf } from "./agent"
import { PASSWORD } from "./helpers"
import { API, project } from "./server"

// Gerbang MCP dijalankan seperti di server, dan aplikasinya menyambung lewat
// login di browser, seperti Claude.

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })

export async function startGateway(
  folder: string,
  settings: Record<string, string> = {}
) {
  const port = await freePort()
  const url = `http://localhost:${port}`
  const { id } = await project()
  let child: ChildProcess
  const start = async () => {
    child = spawn(process.execPath, ["--no-warnings", "dist-mcp/http.js"], {
      env: {
        ...process.env,
        PORT: String(port),
        PUBLIC_URL: url,
        BASEFORGE_URL: API,
        BASEFORGE_PROJECT: id,
        DATA_DIR: folder,
        ...settings,
      },
      stdio: ["ignore", "ignore", "inherit"],
    })
    await expect
      .poll(() =>
        fetch(`${url}/oauth/health`).then(
          ({ ok }) => ok,
          () => false
        )
      )
      .toBe(true)
  }
  const stop = () =>
    new Promise<void>((resolve) => {
      child.once("exit", () => resolve())
      child.kill()
    })
  await start()
  return {
    url,
    stop,
    restart: async () => {
      await stop()
      await start()
    },
  }
}
export type Gateway = Awaited<ReturnType<typeof startGateway>>

const listeners: Server[] = []
export const closeApps = () =>
  listeners.splice(0).forEach((server) => server.close())

/** Aplikasi yang mendaftar sendiri dan menerima kodenya di komputer ini. */
export async function connectApp(gateway: Gateway, name = "Agen uji") {
  let arrived: (answer: URLSearchParams) => void = () => {}
  const back = createServer((request, response) => {
    const { searchParams } = new URL(request.url!, "http://localhost")
    if (searchParams.size > 0) arrived(searchParams)
    response.end("Kembali ke aplikasi")
  }).listen(0, "127.0.0.1")
  listeners.push(back)
  await new Promise((resolve) => back.once("listening", resolve))
  const { port } = back.address() as AddressInfo
  const redirectUrl = `http://127.0.0.1:${port}/callback`

  const saved: {
    client?: OAuthClientInformationMixed
    tokens?: OAuthTokens
    verifier?: string
    login?: URL
  } = {}
  const authProvider = {
    redirectUrl,
    clientMetadata: { client_name: name, redirect_uris: [redirectUrl] },
    sdkLogger: {},
    state: () => "keadaan",
    clientInformation: () => saved.client,
    saveClientInformation: (client: OAuthClientInformationMixed) => {
      saved.client = client
    },
    tokens: () => saved.tokens,
    saveTokens: (tokens: OAuthTokens) => {
      saved.tokens = tokens
    },
    redirectToAuthorization: (url: URL) => {
      saved.login = url
    },
    saveCodeVerifier: (verifier: string) => {
      saved.verifier = verifier
    },
    codeVerifier: () => saved.verifier!,
  }
  const open = async () => {
    const client = new Client(
      { name: "uji", version: "1" },
      { versionNegotiation: { mode: "auto" } }
    )
    const transport = new StreamableHTTPClientTransport(
      new URL(`${gateway.url}/mcp`),
      { authProvider }
    )
    return { client, transport }
  }
  return {
    saved,
    open,
    /** Alamat login yang dibuka aplikasinya di browser. */
    async askLogin() {
      saved.tokens = undefined
      const { client, transport } = await open()
      await expect(client.connect(transport)).rejects.toThrow()
      return saved.login!.href
    },
    /** Selesaikan di browser, lalu tukar kodenya. */
    async finish(act: () => Promise<void>) {
      const params = new Promise<URLSearchParams>((resolve) => {
        arrived = resolve
      })
      await act()
      const answer = await params
      expect(answer.get("state")).toBe("keadaan")
      expect(answer.get("iss")).toBe(gateway.url)
      return answer
    },
    async use(answer?: URLSearchParams) {
      if (answer) await (await open()).transport.finishAuth(answer)
      const { client, transport } = await open()
      await client.connect(transport)
      return { client, ...toolsOf(client) }
    },
  }
}

export async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Continue" }).click()
}
