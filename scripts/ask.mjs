// Bertanya di terminal. Yang rahasia tidak terlihat saat diketik.

import { createInterface } from "node:readline/promises"
import { Writable } from "node:stream"

if (!process.stdin.isTTY) {
  console.error("Jalankan perintah ini di terminal, karena ada yang diketik.")
  process.exit(1)
}

let hidden = false
const output = new Writable({
  write(chunk, _, done) {
    if (!hidden) process.stdout.write(chunk)
    done()
  },
})
const terminal = createInterface({
  input: process.stdin,
  output,
  terminal: true,
})
terminal.on("SIGINT", () => {
  console.log("\nDibatalkan.")
  process.exit(130)
})

export const ask = async (question, usual = "") =>
  (await terminal.question(`${question}${usual && ` (${usual})`}: `)).trim() ||
  usual

export async function askHidden(question) {
  process.stdout.write(`${question}: `)
  hidden = true
  const answer = await terminal.question("")
  hidden = false
  process.stdout.write("\n")
  return answer
}

export const finish = () => terminal.close()
