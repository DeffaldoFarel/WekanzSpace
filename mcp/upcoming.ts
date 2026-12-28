import { formatRange, shiftRange, thisMinute } from "../src/lib/calendar"
import { nameOf } from "../src/lib/page-tree"
import { openAccount, type Settings } from "./account"
import { noticeTime, type Notice } from "./gateway/notice"
import { openReminders } from "./reminders-due"
import { Workspace } from "./workspace"

// Satu proses untuk sekali menghitung pengingat yang akan tiba di satu akun,
// dinyalakan mcp/gateway/reminders.ts dengan zona waktu pemiliknya.

export type ToUpcoming = { settings: Settings }
/** Pengingat sampai `until`, termasuk yang sudah tiba. */
export type FromUpcoming = { until: string; notices: Notice[] }

let settings: Settings
const NOT_USED = "Reminders only read this account."
const account = openAccount({
  settings: () => settings,
  local: false,
  mostImage: 0,
  help: NOT_USED,
  readOnly: NOT_USED,
})

async function upcoming(): Promise<FromUpcoming> {
  await account.connect()
  const until = shiftRange(thisMinute(), 1)
  const remindersAt = await openReminders(await Workspace.open())
  const notices = remindersAt(until)
    .map(({ key, page, value, from, source }): Notice => ({
      key,
      at: noticeTime(from),
      title: nameOf(page),
      // Isi halamannya tidak ikut, karena lewat server Google.
      text: formatRange(value),
      path:
        source.kind === "text"
          ? `/p/${page.id}#${source.reminder.block}`
          : `/p/${page.id}`,
    }))
    .filter(({ at }) => at <= until)
  return { until, notices }
}

process.on("message", async (message: ToUpcoming) => {
  settings = message.settings
  try {
    process.send!(await upcoming(), () => process.exit())
  } catch (error) {
    console.error(error)
    process.exit(1)
  }
})
/** Gerbangnya berhenti. */
process.on("disconnect", () => process.exit())
