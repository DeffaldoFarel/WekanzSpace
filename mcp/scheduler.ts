import { errorMessage } from "../src/lib/baseforge"
import { pressButton } from "../src/lib/buttons"
import { thisMinute } from "../src/lib/calendar"
import { cachedDatabases, updateDatabase } from "../src/lib/databases"
import { isInTrash } from "../src/lib/page-tree"
import { cachedPages } from "../src/lib/pages"
import { NOWHERE, dueJobs, type Job } from "../src/lib/schedule"
import { changeSchedules, type Schedule } from "../src/lib/table"
import { createDueRows } from "../src/lib/templates"
import { openAccount, type Settings } from "./account"
import { writes } from "./changes"
import { Workspace } from "./workspace"

// Satu proses untuk sekali menjalankan jadwal yang sudah waktunya di satu akun,
// dinyalakan mcp/gateway/schedules.ts dengan zona waktu pemiliknya.

export type ToScheduler = { settings: Settings; since: string }
export type FromScheduler = "done"

const MAX_MESSAGE = 300

let settings: Settings
const NOT_USED = "Schedules can’t reach this account."
const account = openAccount({
  settings: () => settings,
  local: false,
  mostImage: 0,
  help: NOT_USED,
  readOnly: NOT_USED,
})

const change = ({ table, schedule }: Job, patch: Partial<Schedule>) =>
  updateDatabase(
    table,
    changeSchedules((all) =>
      all.map((s) => (s.id === schedule.id ? { ...s, ...patch } : s))
    )
  )

async function repeatRows() {
  const { changed } = await writes("Recurring rows", async (change) => {
    await Workspace.open()
    const tables = await createDueRows()
    if (tables.length === 0) return ""
    change.changed = true
    return `Recurring rows added to ${[...new Set(tables)].join(", ")}.`
  })
  if (changed) await account.log("Recurring rows", changed)
}

async function run(job: Job) {
  const { schedule, moment } = job
  // Ditandai dulu: lebih baik terlewat sekali daripada berjalan dua kali.
  const marked = await writes(schedule.name, async () => {
    change(job, { last: moment })
    return ""
  })
  if (marked.failed) throw new Error(marked.text)

  let message: string
  let failed = false
  try {
    const answer = await writes(schedule.name, async (change) => {
      const { id, steps } = schedule
      const result = await pressButton(NOWHERE, { id, steps })
      if (result.undo) change.undoWith(result.undo)
      if (result.error !== undefined) throw result.error
      return result.message || "Done."
    })
    // Tanpa petunjuk undo, yang hanya untuk agen.
    message = answer.changed || answer.text
    failed = answer.failed === true
  } catch (error) {
    message = errorMessage(error)
    failed = true
  }
  message = message.slice(0, MAX_MESSAGE)
  await writes(schedule.name, async () => {
    change(job, { result: { at: moment, message, ...(failed && { failed }) } })
    return ""
  })
  await account.log(schedule.name, message)
}

async function start({ since }: ToScheduler) {
  await account.connect()
  await repeatRows()
  const tried = new Set<string>()
  for (;;) {
    // Dibaca lagi setiap kali: jadwal sebelumnya bisa mengubah atau membuangnya.
    await Workspace.open()
    const pages = cachedPages()
    const job = dueJobs(cachedDatabases(), thisMinute(), since).find(
      ({ table, schedule }) =>
        !tried.has(schedule.id) &&
        pages.some(({ id }) => id === table) &&
        !isInTrash(pages, table)
    )
    if (!job) return
    tried.add(job.schedule.id)
    await run(job)
  }
}

process.on("message", async (message: ToScheduler) => {
  settings = message.settings
  try {
    await start(message)
    const done: FromScheduler = "done"
    process.send!(done, () => process.exit())
  } catch (error) {
    console.error(error)
    process.exit(1)
  }
})
/** Gerbangnya berhenti. */
process.on("disconnect", () => process.exit())
