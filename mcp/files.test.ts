import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { cleanName, fromDisk, imageType } from "./files"

describe("nama file", () => {
  it("tidak bisa menunjuk ke folder lain, dan jenisnya dipertahankan", () => {
    expect(cleanName("../../etc/struk.png")).toBe("etc-struk.png")
    expect(cleanName('C:\\a\\"b".pdf')).toBe("C-a-b-.pdf")
    expect(cleanName("Struk Desember", "IMG_1.JPG")).toBe("Struk Desember.jpg")
    expect(cleanName("..")).toBe("file")
    expect(cleanName(`${"a".repeat(300)}.csv`)).toBe(`${"a".repeat(100)}.csv`)
  })

  it("jenis gambar dibaca dari isinya", () => {
    expect(imageType(Buffer.from("\x89PNG\r\n\x1a\n", "latin1"))).toBe(
      "image/png"
    )
    expect(imageType(Buffer.from("RIFF\n\x00\x00\x00WEBPVP8 ", "latin1"))).toBe(
      "image/webp"
    )
    expect(imageType(Buffer.from("<svg onload=alert(1)>"))).toBeUndefined()
  })
})

describe("file dari komputer", () => {
  let folder: string
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "wekanz-"))
    await mkdir(join(folder, ".rahasia"))
    for (const name of ["struk.txt", ".env", "kunci.pem", ".rahasia/a.txt"]) {
      await writeFile(join(folder, name), "isi")
    }
  })
  afterAll(() => rm(folder, { recursive: true }))

  it("hanya dokumen dan media, bukan pengaturan atau folder tersembunyi", async () => {
    expect((await fromDisk(join(folder, "struk.txt"))).name).toBe("struk.txt")
    for (const name of [".env", "kunci.pem", ".rahasia/a.txt"]) {
      await expect(fromDisk(join(folder, name)), name).rejects.toThrow(
        "Only documents"
      )
    }
    await expect(fromDisk(folder)).rejects.toThrow("There’s no file")
    await expect(fromDisk("struk.txt")).rejects.toThrow("full path")
    await expect(fromDisk("\\\\lain\\bagi\\a.txt")).rejects.toThrow("full path")
    await expect(fromDisk("//lain/bagi/a.txt")).rejects.toThrow("full path")
  })
})
