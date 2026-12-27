import { afterEach, beforeEach, expect, it, vi } from "vitest"
import {
  addEditor,
  asOne,
  clearUndo,
  freshEdit,
  quietly,
  record,
  recordText,
  redo,
  startUndo,
  undo,
  undoEdit,
  undoIn,
} from "./undo"

let stop: () => void
const settle = vi.fn(async () => {})
beforeEach(() => {
  vi.useFakeTimers()
  settle.mockClear()
  stop = startUndo(settle)
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})
/** Tindakan berikutnya terpisah dari yang sebelumnya. */
const later = (ms = 5000) => vi.advanceTimersByTime(ms)

const values: Record<string, unknown> = {}
const set = (key: string, to: unknown, place?: string) => {
  const from = values[key]
  values[key] = to
  record({ from, to, place, apply: (_, next) => void (values[key] = next) })
}
/** Editor tiruan: yang diurungkan selalu yang terakhir miliknya. */
function editor() {
  const text: string[] = []
  const gone: string[] = []
  const key = {}
  const close = addEditor(key)
  const move = (from: string[], to: string[]) => {
    const last = from.pop()
    if (last) to.push(last)
    return last !== undefined
  }
  return {
    key,
    text,
    close,
    type: (word: string) => {
      text.push(word)
      recordText(key, {
        undo: () => move(text, gone),
        redo: () => move(gone, text),
      })
      later()
    },
  }
}

it("mengurungkan tulisan dan tabel menurut urutan waktunya", async () => {
  const page = editor()
  set("a", 0)
  clearUndo()
  page.type("satu")
  set("a", 1)
  later()
  page.type("dua")
  await undo()
  expect([page.text, values.a]).toEqual([["satu"], 1])
  await undo()
  expect([page.text, values.a]).toEqual([["satu"], 0])
  await undo()
  await undo()
  expect(page.text).toEqual([])
  await redo()
  await redo()
  expect([page.text, values.a]).toEqual([["satu"], 1])
  // Perubahan baru membuang yang masih bisa diulangi.
  set("a", 5)
  later()
  await redo()
  expect([page.text, values.a]).toEqual([["satu"], 5])
})

it("menyatukan yang berubah dalam satu tindakan", async () => {
  set("a", "x")
  set("b", "x")
  later()
  await asOne(async () => {
    set("a", "y")
    later()
    await Promise.resolve()
    set("b", "y")
  })
  expect(freshEdit()?.items).toHaveLength(2)
  later()
  await undo()
  expect([values.a, values.b]).toEqual(["x", "x"])
  await undo()
  expect([values.a, values.b]).toEqual([5, undefined])
})

it("menyatukan ketikan beruntun di tempat yang sama", async () => {
  set("nama", "")
  later()
  // Dua huruf pertama tiba hampir bersamaan.
  set("nama", "K", "nama")
  for (const text of ["Ko", "Kop", "Kopi"]) {
    set("nama", text, "nama")
    later(200)
  }
  later()
  set("nama", "Kopi susu", "nama")
  later()
  await undo()
  expect(values.nama).toBe("Kopi")
  await undo()
  expect(values.nama).toBe("")
  await redo()
  expect(values.nama).toBe("Kopi")
})

it("tidak mencatat yang diisi oleh aplikasinya sendiri", async () => {
  set("a", 1)
  later()
  quietly(() => set("a", 2))
  await undo()
  expect(values.a).not.toBe(2)
  stop()
  set("a", 3)
  await undo()
  expect(values.a).toBe(3)
})

it("mengurungkan satu langkah dari pemberitahuannya", async () => {
  set("a", 1)
  set("b", 1)
  later()
  set("a", 2)
  const edit = freshEdit()!
  edit.onUndone = vi.fn()
  later()
  expect(freshEdit()).toBeUndefined()
  set("b", 2)
  later()
  await undoEdit(edit)
  expect([values.a, values.b]).toEqual([1, 2])
  expect(edit.onUndone).toHaveBeenCalledOnce()
  // Menekannya lagi tidak mengubah apa pun.
  await undoEdit(edit)
  expect([values.a, values.b]).toEqual([1, 2])
  await undo()
  expect(values.b).toBe(1)
})

it("memakai cara lain bila tulisannya sudah diubah lagi", async () => {
  const page = editor()
  page.type("tombol")
  let edit = freshEdit()
  expect(edit).toBeUndefined()
  await asOne(async () => {
    page.type("kontrol")
  })
  edit = freshEdit()!
  later()
  page.type("ketikan")
  const instead = vi.fn()
  await undoEdit(edit, instead)
  expect(instead).toHaveBeenCalledOnce()
  expect(page.text).toEqual(["tombol", "kontrol", "ketikan"])
})

it("melupakan tulisan dari editor yang sudah ditutup", async () => {
  const page = editor()
  const panel = editor()
  page.type("halaman")
  panel.type("panel")
  panel.close()
  await undo()
  expect([page.text, panel.text]).toEqual([[], ["panel"]])
  expect(undoIn(panel.key)).toBe(false)
})

it("menyimpan banyak baris sedikit demi sedikit, satu langkah pada satu waktu", async () => {
  for (let i = 0; i < 45; i++) set(`baris${i}`, "lama")
  later()
  for (let i = 0; i < 45; i++) set(`baris${i}`, "baru")
  later()
  const first = undo()
  const second = undo()
  await first
  expect(settle).toHaveBeenCalledTimes(2)
  expect(values.baris0).toBe("lama")
  await second
  expect(values.baris44).toBeUndefined()
})

it("undo menunggu kumpulan yang masih disimpan", async () => {
  set("a", "lama")
  later()
  let saved = () => {}
  const work = asOne(async () => {
    set("a", "baru")
    await new Promise<void>((resolve) => (saved = resolve))
  })
  const undone = undo()
  saved()
  await Promise.all([work, undone])
  expect(values.a).toBe("lama")
})
