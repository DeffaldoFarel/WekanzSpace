import { Jimp } from "jimp"
import { describe, expect, it } from "vitest"
import { imageType } from "./files"
import { shrinker } from "./shrink"

describe("mengecilkan gambar dari internet", () => {
  it("menjadi JPEG yang muat, dan bagian tembus pandangnya putih", async () => {
    const clear = new Jimp({ width: 800, height: 400, color: 0x00000000 })
    const shrink = await shrinker(
      await clear.getBuffer("image/png"),
      "image/png"
    )
    for (const size of [200, 100]) {
      const small = await shrink!(size)
      expect(imageType(small)).toBe("image/jpeg")
      const { width, height, bitmap } = await Jimp.read(small)
      expect([width, height]).toEqual([size, size / 2])
      expect(bitmap.data[0]).toBeGreaterThan(250)
    }
  })

  it("yang rusak, tidak dikenal, atau terlalu besar tidak dibuka", async () => {
    const png = await new Jimp({ width: 2, height: 2 }).getBuffer("image/png")
    // Mengaku berukuran 100.000 × 100.000 titik.
    const bomb = Buffer.from(png)
    bomb.writeUInt32BE(100_000, 16)
    bomb.writeUInt32BE(100_000, 20)
    expect(await shrinker(bomb, "image/png")).toBeUndefined()
    const jpeg = await new Jimp({ width: 8, height: 8 }).getBuffer("image/jpeg")
    const place = jpeg.indexOf(Buffer.from([0xff, 0xc0]))
    jpeg.writeUInt16BE(60_000, place + 5)
    jpeg.writeUInt16BE(60_000, place + 7)
    expect(await shrinker(jpeg, "image/jpeg")).toBeUndefined()
    const webp = Buffer.from("RIFF\n\0\0\0WEBPVP8 ", "latin1")
    expect(await shrinker(webp, "image/webp")).toBeUndefined()
  })
})
