import { expect, it } from "vitest"
import { noticeTime, noticesBetween } from "./notice"

it("pengingat tanpa jam tiba jam sembilan pagi", () => {
  expect(noticeTime("2026-12-29")).toBe("2026-12-29T09:00")
  expect(noticeTime("2026-12-29T14:30")).toBe("2026-12-29T14:30")
})

it("tiap pengingat hanya terkirim sekali, urut waktunya", () => {
  const notice = (at: string) => ({
    at,
    key: at,
    title: "",
    text: "",
    path: "",
  })
  const notices = ["2026-12-29T09:02", "2026-12-29T09:01", "2026-12-29T09:00"]
  const between = (since: string, now: string) =>
    noticesBetween(notices.map(notice), since, now).map(({ at }) => at)
  expect(between("2026-12-29T09:00", "2026-12-29T09:02")).toEqual([
    "2026-12-29T09:01",
    "2026-12-29T09:02",
  ])
  expect(between("2026-12-29T09:02", "2026-12-29T09:03")).toEqual([])
})
