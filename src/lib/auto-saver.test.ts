import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { AutoSaver, ConflictError } from "./auto-saver"

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/** Server tiruan dengan cek versi seperti BaseForge. */
function fakeServer() {
  const server = {
    value: "awal",
    version: 1,
    writes: [] as string[],
    fail: undefined as undefined | "before" | "after",
    save: async (value: string, version: string) => {
      await new Promise((r) => setTimeout(r, 100))
      if (server.fail === "before") throw new Error("offline")
      if (version !== String(server.version)) throw new ConflictError()
      server.value = value
      server.version++
      server.writes.push(value)
      if (server.fail === "after") throw new Error("jawaban hilang")
      return String(server.version)
    },
    load: async () => ({
      value: server.value,
      version: String(server.version),
    }),
  }
  const saver = new AutoSaver<string>({
    version: "1",
    save: server.save,
    load: server.load,
  })
  return { server, saver }
}

test("menunggu jeda mengetik lalu menyimpan nilai terakhir sekali", async () => {
  const { server, saver } = fakeServer()
  saver.change("a")
  await vi.advanceTimersByTimeAsync(500)
  saver.change("ab")
  await vi.advanceTimersByTimeAsync(500)
  expect(server.writes).toEqual([])
  await vi.advanceTimersByTimeAsync(500)
  expect(server.writes).toEqual(["ab"])
  expect(saver.status).toBe("saved")
})

test("ketikan selama proses simpan ikut tersimpan, tanpa konflik palsu", async () => {
  const { server, saver } = fakeServer()
  saver.change("a")
  const done = saver.flush()
  await vi.advanceTimersByTimeAsync(50)
  saver.change("ab")
  await vi.advanceTimersByTimeAsync(2000)
  await done
  expect(server.writes).toEqual(["a", "ab"])
  expect(saver.status).toBe("saved")
})

test("versi usang menjadi konflik dan tidak menimpa", async () => {
  const { server, saver } = fakeServer()
  server.value = "dari tab lain"
  server.version = 2
  saver.change("punyaku")
  await vi.advanceTimersByTimeAsync(60_000)
  expect(saver.status).toBe("conflict")
  expect(server.value).toBe("dari tab lain")
  expect(saver.draft).toBe("punyaku")

  saver.change("punyaku lagi")
  await vi.advanceTimersByTimeAsync(60_000)
  expect(server.value).toBe("dari tab lain")

  const done = saver.overwrite("2")
  await vi.advanceTimersByTimeAsync(1000)
  await done
  expect(server.value).toBe("punyaku lagi")
  expect(saver.status).toBe("saved")
})

test("mencoba lagi setelah jaringan putus", async () => {
  const { server, saver } = fakeServer()
  server.fail = "before"
  saver.change("a")
  await vi.advanceTimersByTimeAsync(1000)
  expect(saver.status).toBe("error")
  expect(saver.draft).toBe("a")
  server.fail = undefined
  await vi.advanceTimersByTimeAsync(6000)
  expect(server.value).toBe("a")
  expect(saver.draft).toBeUndefined()
})

test("jawaban yang hilang tidak dianggap konflik dengan tab lain", async () => {
  const { server, saver } = fakeServer()
  server.fail = "after"
  saver.change("a")
  await vi.advanceTimersByTimeAsync(1000)
  expect(saver.status).toBe("error")
  server.fail = undefined
  saver.change("ab")
  await vi.advanceTimersByTimeAsync(6000)
  expect(server.writes).toEqual(["a", "ab"])
  expect(saver.status).toBe("saved")
})

test("setelah dihentikan tidak mengirim apa pun lagi", async () => {
  const { server, saver } = fakeServer()
  saver.change("a")
  saver.dispose()
  saver.change("ab")
  await vi.advanceTimersByTimeAsync(60_000)
  expect(server.writes).toEqual([])
  expect(saver.draft).toBe("ab")
})
