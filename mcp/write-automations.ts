import {
  MAX_INTERVAL,
  WEEKDAYS,
  describeRepeat,
  nextDay,
  startOfRepeat,
} from "../src/lib/automation"
import {
  formatRange,
  isDay,
  shiftDay,
  thisMinute,
  today,
  weekdayOf,
} from "../src/lib/calendar"
import { loadTables, updateDatabase } from "../src/lib/databases"
import { createPage, trashPage, updatePage } from "../src/lib/pages"
import { describeSchedule, nextMoment } from "../src/lib/schedule"
import {
  changeRepeats,
  changeSchedules,
  newId,
  type Repeat,
  type Schedule,
} from "../src/lib/table"
import type { Change } from "./changes"
import { settle } from "./changes"
import { Describer } from "./describe"
import { readPageIcon } from "./look"
import { Plan, refuseLockedSetup } from "./plan"
import { lines, titleOf } from "./read"
import type { RepeatInput, StepInput, Weekday } from "./shapes"
import { StepBuilder } from "./steps"
import { findRowTemplate, rowTemplates } from "./templates"
import { readInputs, type Inputs } from "./values"
import { ToolError, Workspace } from "./workspace"
import {
  fromMarkdown,
  refuseLocked,
  refuseLockedRows,
  saveBlocks,
} from "./write-pages"
import { changeRow, linkedTables, refuseLockedLinks } from "./write-rows"

// Yang berjalan sendiri: baris berulang dari templatenya, dan otomasi pada
// waktunya.

const MAX_SCHEDULES = 50
const MAX_NAME = 200

const lower = (text: string) => text.trim().toLowerCase()
const daysOf = (names: Weekday[]) => [
  ...new Set(names.map((name) => WEEKDAYS.map(lower).indexOf(name))),
]

// ── Template baris ───────────────────────────────────────────────────────────

/** Jadwal templatenya setelah diubah; undefined berarti tidak berulang. */
function readRepeat(
  space: Workspace,
  table: string,
  given: RepeatInput,
  before?: Repeat
): Omit<Repeat, "template"> {
  const now = today()
  const every = given.every ?? before?.every
  if (!every) {
    throw new ToolError("“repeat” needs every: day, week, month, or year.")
  }
  const from =
    given.from ??
    (before && before.every === every ? startOfRepeat(before, now) : now)
  if (!isDay(from)) {
    throw new ToolError("“from” needs a date like 2027-01-05.")
  }
  if (given.on && every !== "week") {
    throw new ToolError(
      "“on” is only for every: week. For a month or year, the day comes from “from”."
    )
  }
  const interval = given.interval ?? before?.interval ?? 1
  const dates = space
    .config(table)
    .columns.filter((column) => column.type === "date")
  let column = before ? before.column : dates[0]?.id
  if (given.date_column !== undefined) {
    const wanted = given.date_column.trim()
    column = wanted ? space.column(table, wanted).id : undefined
    if (column && !dates.some(({ id }) => id === column)) {
      throw new ToolError(`[${wanted}] is not a date column.`)
    }
  }
  const yesterday = shiftDay(now, -1)
  return {
    every,
    days:
      every === "week"
        ? given.on
          ? daysOf(given.on)
          : before?.every === "week"
            ? before.days
            : [weekdayOf(from)]
        : every === "month"
          ? [Number(from.slice(8))]
          : [],
    ...(interval > 1 && { interval: Math.min(interval, MAX_INTERVAL) }),
    from,
    ...(column && { column }),
    // Berlaku mulai hari ini, tanpa menyusul yang lalu.
    last: before && before.last > yesterday ? before.last : yesterday,
  }
}

export async function setRowTemplate(
  {
    table: reference,
    template: wanted,
    name: givenName,
    icon: givenIcon,
    values,
    markdown,
    repeat: givenRepeat,
  }: {
    table: string
    template?: string
    name?: string
    icon?: string
    values?: Inputs
    markdown?: string
    repeat?: RepeatInput | null
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const { id: table } = space.table(reference)
  refuseLockedRows(space, table)
  if (givenRepeat !== undefined) refuseLockedSetup(space, table)
  const known =
    wanted === undefined ? undefined : findRowTemplate(space, table, wanted)
  const name = givenName?.trim().slice(0, MAX_NAME)
  if (known) refuseLocked(space, known)
  else if (!name) {
    throw new ToolError(
      "A new template needs a name. To change one, give template."
    )
  }
  if (givenName !== undefined && !name) {
    throw new ToolError("The name can’t be empty.")
  }
  const twin = rowTemplates(space, table).find(
    (page) =>
      page.id !== known?.id && name && lower(titleOf(page)) === lower(name)
  )
  if (twin) {
    throw new ToolError(
      `“${titleOf(twin)}” is already a template of this table. To change it, give template: ${twin.id}.`
    )
  }
  if (known && markdown !== undefined) {
    throw new ToolError(
      `The text of a template that exists is changed with edit_page, page ${known.id}.`
    )
  }

  // Semuanya dibaca dulu, supaya yang salah ditulis tidak tersimpan separuh.
  const icon =
    givenIcon === undefined ? undefined : await readPageIcon(givenIcon)
  await space.reader([
    ...space.tables.needs(table),
    ...linkedTables(space.tables.columns(table)),
  ])
  if (known && givenRepeat && space.hidesInside(known.id)) {
    throw new ToolError(
      `“${titleOf(known)}” contains pages this app has no access to, so it can’t be repeated.`
    )
  }
  const cells = readInputs(space, table, values ?? {})
  refuseLockedLinks(space, cells)
  const repeats = space.config(table).automations?.repeats ?? []
  const before = known && repeats.find((r) => r.template === known.id)
  const repeat = givenRepeat && readRepeat(space, table, givenRepeat, before)
  const blocks = markdown?.trim()
    ? await fromMarkdown(space, [], markdown)
    : null

  let page = known
  if (page) {
    const patch = {
      ...(name && { title: name }),
      ...(icon !== undefined && { icon }),
    }
    if (Object.keys(patch).length > 0) {
      const { title, icon: old } = page
      if (!(await updatePage(page.id, patch))) return ""
      change.undoWith(() => updatePage(known!.id, { title, icon: old ?? null }))
    }
  } else {
    const made = await createPage(table, name, {
      template: true,
      ...(icon && { icon }),
    })
    if (!made) throw new ToolError("The template wasn’t created.")
    page = made
    change.undoWith(() => trashPage(made.id))
    if (blocks) {
      await saveBlocks(
        space,
        page,
        { value: [], version: "", created: "" },
        blocks
      )
    }
  }
  const { id } = page
  if (cells.length > 0) {
    await loadTables([table])
    changeRow(table, page, cells, change)
    await settle()
  }
  if (givenRepeat !== undefined) {
    const put = (next: Repeat | undefined) =>
      updateDatabase(
        table,
        changeRepeats((all) => [
          ...all.filter((r) => r.template !== id),
          ...(next ? [next] : []),
        ])
      )
    put(repeat ? { template: id, ...repeat } : undefined)
    // Waktu terakhirnya bisa sudah maju, jadi dikembalikan menurut templatenya.
    change.undoWith(() => put(before))
  }
  const now = repeat ?? (givenRepeat === null ? undefined : before)
  const next = now && nextDay(now, today())
  return lines(
    `${known ? "Changed" : "Added"} the template “${name ?? titleOf(page)}” (${id}) of “${space.title(table)}”.`,
    now
      ? `It repeats: ${describeRepeat(now)}${next ? `, next on ${formatRange(next)}` : ""}. Rows are added when the user opens WekanzSpace, and also while it’s closed if Settings → Run in the background is on.`
      : givenRepeat === null && "It no longer repeats."
  )
}

// ── Otomasi pada waktunya ────────────────────────────────────────────────────

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/

function findSchedule(schedules: Schedule[], wanted: string) {
  const found = schedules.filter(
    ({ id, name }) => id === wanted.trim() || lower(name) === lower(wanted)
  )
  if (found.length === 1) return found[0]
  const list = schedules.map(({ id, name }) => `${name} (${id})`)
  throw new ToolError(
    `${found.length > 1 ? `${found.length} schedules are called` : "There’s no schedule"} “${wanted}”. Schedules: ${list.join(", ") || "none"}`
  )
}

export async function setSchedule(
  {
    table: reference,
    schedule: wanted,
    name: givenName,
    every: givenEvery,
    on,
    day,
    time: givenTime,
    steps,
    off,
    remove = false,
  }: {
    table: string
    schedule?: string
    name?: string
    every?: Schedule["every"]
    on?: Weekday[]
    day?: number
    time?: string
    steps?: StepInput[]
    off?: boolean
    remove?: boolean
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const { id: table } = space.table(reference)
  refuseLockedSetup(space, table)
  const schedules = space.config(table).automations?.schedules ?? []
  const known =
    wanted === undefined ? undefined : findSchedule(schedules, wanted)
  const title = `“${space.title(table)}” (${table})`
  const plan = new Plan(space)
  if (remove) {
    if (!known) throw new ToolError("Say which schedule to remove.")
    plan.change(
      table,
      changeSchedules((all) => all.filter(({ id }) => id !== known.id))
    )
    await plan.save(change)
    return `Removed the schedule “${known.name}” of ${title}.`
  }

  const name = (givenName ?? known?.name ?? "").trim().slice(0, MAX_NAME)
  const every = givenEvery ?? known?.every
  if (!name || !every || (!known && !steps)) {
    throw new ToolError(
      "A new schedule needs name, every, and steps. To change one, give schedule."
    )
  }
  if (
    schedules.some((s) => s.id !== known?.id && lower(s.name) === lower(name))
  ) {
    throw new ToolError(
      `There’s already a schedule “${name}”. To change it, give schedule: ${name}.`
    )
  }
  if (!known && schedules.length >= MAX_SCHEDULES) {
    throw new ToolError(`A table has at most ${MAX_SCHEDULES} schedules.`)
  }
  if (on && every !== "week") throw new ToolError("“on” is for every: week.")
  if (day && every !== "month")
    throw new ToolError("“day” is for every: month.")
  if (givenTime && every === "hour") {
    throw new ToolError("“time” can’t be used with every: hour.")
  }
  const [, hour, minute] =
    (givenTime ?? known?.time ?? "07:00").match(TIME) ?? []
  if (!hour) throw new ToolError("“time” needs a time like 07:00.")
  const kept = known?.every === every ? known.days : undefined
  const days =
    every === "week"
      ? on
        ? daysOf(on)
        : kept
      : every === "month"
        ? day
          ? [day]
          : kept
        : []
  if (!days) {
    throw new ToolError(
      every === "week"
        ? 'every: week needs on, such as ["monday"].'
        : "every: month needs day, from 1 to 31."
    )
  }
  const builder = new StepBuilder(() => plan.now, { at: "schedule", table })
  const timing = { every, days, time: `${hour.padStart(2, "0")}:${minute}` }
  const isRetimed = !known || givenEvery || on || day || givenTime
  const isResumed = known?.off && off === false
  const next: Schedule = {
    id: newId(),
    ...known,
    name,
    ...timing,
    steps: steps ? await builder.steps(steps) : known!.steps,
    ...(off !== undefined && { off: off || undefined }),
    // Waktu yang sudah lewat tidak disusul.
    last: isRetimed || isResumed ? thisMinute() : known.last,
  }
  plan.change(
    table,
    changeSchedules((all) =>
      known ? all.map((s) => (s.id === known.id ? next : s)) : [...all, next]
    )
  )
  plan.check()
  await plan.save(change)
  const moment = next.off ? null : nextMoment(timing, thisMinute())
  return lines(
    `${known ? "Changed" : "Added"} a schedule of ${title}:`,
    [new Describer(plan.now, table).schedule(next)],
    `${describeSchedule(timing)}${moment ? `, next on ${formatRange(moment)}` : ""}.`,
    "It runs on the server, only while the user has turned on Settings → Run in the background. If you don’t know that it’s on, tell them."
  )
}
