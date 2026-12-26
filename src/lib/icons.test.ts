import { expect, test } from "vitest"
import { FILE_SCHEME } from "./file-ref"
import { ICON_GROUPS, ICONS } from "./icon-set"
import { iconKey, iconLabel, iconText, parseIcon, searchIcons } from "./icons"

test("ikon halaman bisa emoji, ikon garis, atau gambar", () => {
  expect(parseIcon("🏠")).toEqual({ kind: "emoji", emoji: "🏠" })
  expect(parseIcon(iconKey("piggy-bank", "blue"))).toEqual({
    kind: "icon",
    name: "piggy-bank",
    color: "blue",
  })
  expect(iconKey("house", "default")).toBe("icon:house")
  expect(parseIcon("icon:house")).toMatchObject({ color: "default" })
  // Warna yang tidak dikenal tidak merusak tampilannya.
  expect(parseIcon("icon:house:toString")).toMatchObject({ color: "default" })
  const url = `${FILE_SCHEME}abc/logo.png`
  expect(parseIcon(url)).toEqual({ kind: "image", url })
})

test("tempat yang hanya menampilkan teks tidak memuat kode ikonnya", () => {
  expect(iconText("🏠")).toBe("🏠")
  expect(iconText("icon:house:red")).toBe("")
  expect(iconText(`${FILE_SCHEME}abc/logo.png`)).toBe("")
  expect(iconText(null)).toBe("")
  expect(iconLabel("icon:piggy-bank:red")).toBe("piggy bank")
})

test("ikon garis punya nama unik dan bisa dicari dengan kata lain", () => {
  const all = ICON_GROUPS.flatMap((group) => group.icons)
  expect(ICONS.size).toBe(all.length)
  const find = (query: string) =>
    searchIcons(ICON_GROUPS, query).map(([name]) => name)
  expect(find("savings")).toEqual(["piggy-bank"])
  expect(find("money bank")).toContain("landmark")
  expect(find("tidakadaikonini")).toEqual([])
})
