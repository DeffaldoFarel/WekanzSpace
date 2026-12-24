import { expect, test } from "vitest"
import { embedOf, knownEmbed, linkOf } from "./embeds"

test("alamat dari ketikan dan kode sematan", () => {
  expect(linkOf(" contoh.id/halaman ")).toBe("https://contoh.id/halaman")
  expect(linkOf("localhost:3000/a")).toBeUndefined()
  expect(linkOf("contoh.id:8080/a")).toBe("https://contoh.id:8080/a")
  expect(linkOf("http://localhost:3000")).toBe("http://localhost:3000/")
  expect(
    linkOf('<iframe width="600" src="https://peta.id/embed?x=1"></iframe>')
  ).toBe("https://peta.id/embed?x=1")
  for (const text of [
    "",
    "catatan",
    "dua kata.id",
    "javascript:alert(1)",
    "data:text/html,x",
    "mailto:a@b.id",
  ]) {
    expect(linkOf(text)).toBeUndefined()
  }
})

const src = (url: string) => knownEmbed(url)?.src

test("video", () => {
  const video = "https://www.youtube-nocookie.com/embed/abc-_123"
  expect(src("https://www.youtube.com/watch?v=abc-_123&t=1m30s")).toBe(
    `${video}?start=90`
  )
  expect(src("https://youtu.be/abc-_123?si=x&t=45")).toBe(`${video}?start=45`)
  expect(src("https://m.youtube.com/shorts/abc-_123")).toBe(video)
  expect(src("https://www.youtube.com/playlist?list=PL1")).toBe(
    "https://www.youtube-nocookie.com/embed/videoseries?list=PL1"
  )
  expect(src("https://www.youtube.com/@kanal")).toBeUndefined()
  expect(src("https://vimeo.com/123/abc")).toBe(
    "https://player.vimeo.com/video/123?h=abc"
  )
})

test("peta: tempat, titik, dan pencarian", () => {
  expect(
    src(
      "https://www.google.com/maps/place/Candi+Borobudur/@-7.6078,110.2037,17z/data=!3m1"
    )
  ).toBe(
    "https://www.google.com/maps?q=Candi+Borobudur&output=embed&ll=-7.6078%2C110.2037&z=17"
  )
  expect(src("https://www.google.co.id/maps/@-6.2,106.8,12z")).toBe(
    "https://www.google.com/maps?q=-6.2%2C106.8&output=embed&ll=-6.2%2C106.8&z=12"
  )
  expect(src("https://maps.google.com/maps?q=Monas")).toBe(
    "https://www.google.com/maps?q=Monas&output=embed"
  )
  expect(src("https://www.google.com/search?q=Monas")).toBeUndefined()
})

test("dokumen, musik, dan media sosial", () => {
  expect(src("https://docs.google.com/document/d/a1/edit?tab=t.0")).toBe(
    "https://docs.google.com/document/d/a1/preview"
  )
  expect(src("https://docs.google.com/forms/d/e/a1/viewform")).toBe(
    "https://docs.google.com/forms/d/e/a1/viewform?embedded=true"
  )
  expect(src("https://drive.google.com/file/d/a1/view")).toBe(
    "https://drive.google.com/file/d/a1/preview"
  )
  expect(src("https://open.spotify.com/intl-id/track/a1?si=x")).toBe(
    "https://open.spotify.com/embed/track/a1"
  )
  expect(src("https://x.com/nama/status/20?s=1")).toBe(
    "https://platform.twitter.com/embed/Tweet.html?id=20"
  )
  expect(src("https://www.instagram.com/nama/reel/a-1/")).toBe(
    "https://www.instagram.com/reel/a-1/embed"
  )
  expect(src("https://www.tiktok.com/@nama/video/12")).toBe(
    "https://www.tiktok.com/player/v1/12"
  )
  expect(src("https://www.figma.com/file/a1/Nama")).toBe(
    "https://embed.figma.com/design/a1?embed-host=share"
  )
})

test("situs lain disematkan apa adanya, kecuali yang tidak aman", () => {
  const own = "https://app.id"
  expect(embedOf("https://contoh.id/a", own)).toMatchObject({
    name: "contoh.id",
    src: "https://contoh.id/a",
  })
  // Nama yang mirip bukan layanan aslinya.
  expect(embedOf("https://youtube.com.jahat.id/watch?v=a", own)?.name).toBe(
    "youtube.com.jahat.id"
  )
  for (const url of [
    "http://contoh.id",
    "https://app.id/p/1",
    "javascript:alert(1)",
    "",
  ]) {
    expect(embedOf(url, own)).toBeUndefined()
  }
})
