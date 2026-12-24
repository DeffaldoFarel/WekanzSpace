import { expect, test } from "vitest"
import { loadEmojis, searchEmojis } from "./emoji"

test("emoji bisa dicari dengan kata bahasa Inggris", async () => {
  const groups = await loadEmojis()
  const find = (query: string) =>
    searchEmojis(groups, query).map((e) => e.emoji)
  expect(find("house")).toContain("🏠")
  expect(find("hospital health")).toContain("🏥")
  expect(find("notebook")).toContain("📓")
  expect(find("tidakadaemojiini")).toEqual([])
})

test("emoji yang ada di dua kelompok hanya muncul sekali", async () => {
  const found = searchEmojis(await loadEmojis(), "")
  const plain = found.map((e) => e.emoji.replaceAll("\ufe0f", ""))
  expect(new Set(plain).size).toBe(plain.length)
})
