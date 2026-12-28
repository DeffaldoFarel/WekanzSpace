import { timeOf } from "../../src/lib/calendar"

/** Satu pemberitahuan pengingat di ponsel. */
export type Notice = {
  key: string
  /** Jam dinding pemiliknya, "2026-12-29T09:00". */
  at: string
  title: string
  text: string
  /** Halaman yang dibuka bila ditekan. */
  path: string
}

/** Pengingat tanpa jam jatuh pada jam sembilan pagi, bukan tengah malam. */
export const noticeTime = (from: string) =>
  timeOf(from) ? from : `${from}T09:00`

/** Yang tiba setelah `since` sampai `now`, yang paling awal lebih dulu. */
export const noticesBetween = (notices: Notice[], since: string, now: string) =>
  notices
    .filter(({ at }) => at > since && at <= now)
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
