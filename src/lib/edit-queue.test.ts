import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { ConflictError } from "./auto-saver"
import { EditQueue } from "./edit-queue"

type Cells = Record<string, string>
const offline = new Error("offline")

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function setup() {
  const server = {
    value: { a: "1" } as Cells,
    version: 1,
    writes: 0,
    fail: undefined as undefined | "offline" | "lost" | "denied",
  }
  const shown: Cells[] = []
  const rejected = vi.fn()
  const queue = new EditQueue<Cells>({
    value: server.value,
    version: "1",
    save: async (value, version) => {
      await new Promise((r) => setTimeout(r, 100))
      if (server.fail === "offline") throw offline
      if (server.fail === "denied") throw new Error("ditolak")
      if (version !== String(server.version)) throw new ConflictError()
      server.value = value
      server.version++
      server.writes++
      if (server.fail === "lost") throw offline
      return String(server.version)
    },
    load: async () => ({
      value: server.value,
      version: String(server.version),
    }),
    onChange: ({ value }) => shown.push(value),
    onRejected: rejected,
    isTemporary: (error) => error === offline,
  })
  const set = (key: string, value: string) =>
    queue.edit((cells) => ({ ...cells, [key]: value }))
  return { server, queue, shown, rejected, set }
}

test("langsung tampil, dan perubahan beruntun digabung", async () => {
  const { server, queue, shown, set } = setup()
  set("b", "x")
  expect(shown.at(-1)).toEqual({ a: "1", b: "x" })
  set("b", "xy")
  set("b", "xyz")
  expect(queue.unsaved).toBe(true)
  await vi.advanceTimersByTimeAsync(500)
  expect(server.value).toEqual({ a: "1", b: "xyz" })
  expect(server.writes).toBe(2)
  expect(queue.status).toBe("saved")
})

test("perubahan dari tab lain pada sel berbeda ikut dipertahankan", async () => {
  const { server, queue, set } = setup()
  server.value = { a: "dari tab lain" }
  server.version = 5
  set("b", "punyaku")
  await vi.advanceTimersByTimeAsync(500)
  expect(server.value).toEqual({ a: "dari tab lain", b: "punyaku" })
  expect(queue.value).toEqual(server.value)
  expect(queue.unsaved).toBe(false)
})

test("saat jaringan putus nilai tetap tampil dan dicoba lagi", async () => {
  const { server, queue, set } = setup()
  server.fail = "offline"
  set("a", "2")
  await vi.advanceTimersByTimeAsync(500)
  expect(queue.status).toBe("error")
  expect(queue.value).toEqual({ a: "2" })
  server.fail = undefined
  await vi.advanceTimersByTimeAsync(6000)
  expect(server.value).toEqual({ a: "2" })
  expect(queue.status).toBe("saved")
})

test("jawaban server yang hilang tidak merusak apa pun", async () => {
  const { server, queue, set } = setup()
  server.fail = "lost"
  set("a", "2")
  await vi.advanceTimersByTimeAsync(500)
  server.fail = undefined
  await vi.advanceTimersByTimeAsync(6000)
  expect(server.value).toEqual({ a: "2" })
  expect(queue.status).toBe("saved")
})

test("perubahan yang ditolak dikembalikan", async () => {
  const { server, queue, shown, rejected, set } = setup()
  server.fail = "denied"
  set("a", "2")
  await vi.advanceTimersByTimeAsync(500)
  expect(rejected).toHaveBeenCalledOnce()
  expect(shown.at(-1)).toEqual({ a: "1" })
  expect(queue.unsaved).toBe(false)
})
