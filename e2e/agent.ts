import { Client } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"
import { expect } from "@playwright/test"
import { addColumn, type Column } from "../src/lib/table"
import type { makeKey } from "./helpers"

// Server MCP dijalankan seperti oleh Claude Code.

const clients: Client[] = []
export const closeAgents = () =>
  Promise.all(clients.splice(0).map((client) => client.close()))

export type Key = Awaited<ReturnType<typeof makeKey>>

export async function agent({ baseUrl, projectId, key }: Key) {
  const client = new Client(
    { name: "uji", version: "1" },
    { versionNegotiation: { mode: "auto" } }
  )
  clients.push(client)
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["dist-mcp/stdio.js"],
      env: {
        ...(process.env as Record<string, string>),
        WEKANZSPACE_URL: baseUrl,
        WEKANZSPACE_PROJECT: projectId,
        WEKANZSPACE_KEY: key,
      },
    })
  )
  return { client, ...toolsOf(client) }
}

export function toolsOf(client: Client) {
  const call = async (name: string, input: object = {}) => {
    const result = await client.callTool({
      name,
      arguments: input as Record<string, unknown>,
    })
    const [first] = result.content as { text: string }[]
    return { text: first.text, failed: result.isError === true }
  }
  return {
    call,
    ask: async (name: string, input: object = {}) => {
      const { text, failed } = await call(name, input)
      if (failed) throw new Error(`${name}: ${text}`)
      return text
    },
    refused: async (name: string, input: object = {}) => {
      const { text, failed } = await call(name, input)
      expect(failed, text).toBe(true)
      return text
    },
  }
}

/** Gambar di jawaban `read_file`, beserta keterangannya. */
export async function imageOf(client: Client, file: string) {
  const result = await client.callTool({
    name: "read_file",
    arguments: { file },
  })
  const [about, image] = result.content as [
    { text: string },
    { type: string; data: string; mimeType: string } | undefined,
  ]
  expect(image?.type, about.text).toBe("image")
  return { text: about.text, ...image! }
}

export const column = (
  id: string,
  name: string,
  type: Column["type"],
  more: Partial<Column> = {}
) => addColumn({ id, name, type, ...more })
