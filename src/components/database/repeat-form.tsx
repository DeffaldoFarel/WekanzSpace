import { useState } from "react"
import { Input } from "@/components/ui/input"
import { Option, Select } from "@/components/select"
import { MAX_INTERVAL, nextDay, startOfRepeat } from "@/lib/automation"
import { formatRange, isDay, shiftDay, today, weekdayOf } from "@/lib/calendar"
import { updateDatabase, type Database } from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import { createPage } from "@/lib/pages"
import { useScheduler } from "@/lib/scheduler"
import { changeRepeats, type Repeat } from "@/lib/table"
import { BackgroundStep } from "./background-step"
import { Actions, Field, Heading } from "./dialog-parts"
import { useUnsaved } from "./form-dialog"
import { WeekdayPicker } from "./schedule-days"

/** Pernah memilih untuk tidak berjalan di latar belakang. */
const SKIPPED = "wekanzspace_background:skipped"

type Every = Repeat["every"]
const EVERY: [every: Every, label: string, one: string, many: string][] = [
  ["day", "Daily", "day", "days"],
  ["week", "Weekly", "week", "weeks"],
  ["month", "Monthly", "month", "months"],
  ["year", "Yearly", "year", "years"],
]

/**
 * Jadwal membuat baris dari sebuah template. Tanpa `template`, templatenya
 * dibuat sekalian dari namanya, atau dipilih dari `unused`.
 */
export function RepeatForm({
  database,
  template,
  unused = [],
  onClose,
}: {
  database: Database
  template: Page | null
  /** Template yang belum berulang. */
  unused?: Page[]
  onClose: () => void
}) {
  const now = today()
  const saved = database.automations?.repeats?.find(
    (r) => r.template === template?.id
  )
  const dates = database.columns.filter((c) => c.type === "date")
  const [name, setName] = useState("")
  const [picked, setPicked] = useState("")
  const [every, setEvery] = useState<Every | "">(
    saved?.every ?? (template ? "" : "week")
  )
  const [interval, setInterval] = useState(saved?.interval ?? 1)
  const [start, setStart] = useState(saved ? startOfRepeat(saved, now) : now)
  const [weekdays, setWeekdays] = useState(
    saved?.every === "week" ? saved.days : [weekdayOf(now)]
  )
  const [column, setColumn] = useState(
    saved ? (saved.column ?? "") : (dates[0]?.id ?? "")
  )
  const [saving, setSaving] = useState(false)
  const background = useScheduler().data?.on
  const [asking, setAsking] = useState(false)

  const written = JSON.stringify([
    name.trim(),
    picked,
    every,
    interval,
    start,
    weekdays,
    column,
  ])
  const [initial] = useState(written)
  useUnsaved(written !== initial && !saving)

  const timed =
    isDay(start) &&
    Number.isInteger(interval) &&
    interval >= 1 &&
    interval <= MAX_INTERVAL &&
    (every !== "week" || weekdays.length > 0)
  const yesterday = shiftDay(now, -1)
  const schedule: Omit<Repeat, "template"> | null =
    every && timed
      ? {
          every,
          days:
            every === "week"
              ? weekdays
              : every === "month"
                ? [Number(start.slice(8))]
                : [],
          ...(interval > 1 && { interval }),
          from: start,
          ...(column && { column }),
          // Jadwal baru berlaku mulai hari ini, tanpa menyusul yang lalu.
          last: saved && saved.last > yesterday ? saved.last : yesterday,
        }
      : null
  const next = schedule && nextDay(schedule, now)
  const unit = EVERY.find(([value]) => value === every)
  const ready =
    (every === "" || timed) &&
    (template !== null || picked !== "" || name.trim() !== "")

  const save = async () => {
    setSaving(true)
    const id =
      template?.id ??
      (picked ||
        (await createPage(database.id, name.trim(), { template: true }))?.id)
    if (!id) return setSaving(false)
    updateDatabase(
      database.id,
      changeRepeats((all) => [
        ...all.filter((r) => r.template !== id),
        ...(schedule ? [{ template: id, ...schedule }] : []),
      ])
    )
    // Barisnya tetap dibuat saat aplikasinya dibuka, jadi cukup ditanya sekali.
    if (schedule && background === false && !localStorage.getItem(SKIPPED)) {
      setAsking(true)
    } else onClose()
  }
  if (asking) {
    return (
      <BackgroundStep
        onClose={() => {
          localStorage.setItem(SKIPPED, "1")
          onClose()
        }}
      >
        Rows are added when you open WekanzSpace. Allow this to also add them
        while it’s closed.
      </BackgroundStep>
    )
  }

  return (
    <>
      <Heading
        title={
          template
            ? `Repeat “${template.title || "Untitled"}”`
            : "New repeating row"
        }
      >
        {background
          ? "Rows are also added while WekanzSpace is closed."
          : "Rows are added when you open WekanzSpace."}
      </Heading>
      {!template && unused.length > 0 && (
        <Field label="Start from">
          <Select className="w-full" value={picked} onChange={setPicked}>
            <Option value="">A new row</Option>
            {unused.map((page) => (
              <Option key={page.id} value={page.id}>
                {`Template: ${page.title || "Untitled"}`}
              </Option>
            ))}
          </Select>
        </Field>
      )}
      {!template && picked === "" && (
        <Field label="Name of the row">
          <Input
            autoFocus
            maxLength={200}
            placeholder="Pay the electricity bill"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      )}
      <Field label="Repeats">
        <Select className="w-full" value={every} onChange={setEvery}>
          {template && <Option value="">Doesn’t repeat</Option>}
          {EVERY.map(([value, label]) => (
            <Option key={value} value={value}>
              {label}
            </Option>
          ))}
        </Select>
      </Field>
      {unit && (
        <div className="flex flex-wrap gap-3">
          <Field label={`Every how many ${unit[3]}`}>
            <span className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={MAX_INTERVAL}
                className="w-20"
                value={Number.isNaN(interval) ? "" : interval}
                onChange={(event) => setInterval(event.target.valueAsNumber)}
              />
              {interval === 1 ? unit[2] : unit[3]}
            </span>
          </Field>
          <Field label="Starting">
            <Input
              type="date"
              className="w-40"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </Field>
        </div>
      )}
      {every === "week" && (
        <WeekdayPicker value={weekdays} onChange={setWeekdays} />
      )}
      {(every === "month" || every === "year") &&
        Number(start.slice(8)) > 28 && (
          <p className="text-xs text-muted-foreground">
            Months without day {Number(start.slice(8))} use their last day.
          </p>
        )}
      {every &&
        (dates.length > 0 ? (
          <Field label="Put the date in">
            <Select className="w-full" value={column} onChange={setColumn}>
              {dates.map((c) => (
                <Option key={c.id} value={c.id}>
                  {c.name || "Untitled"}
                </Option>
              ))}
              <Option value="">Don’t fill</Option>
            </Select>
          </Field>
        ) : (
          <p className="text-xs text-muted-foreground">
            Add a date column to this table to have the day filled in.
          </p>
        ))}
      <Actions
        onClose={onClose}
        note={
          next !== null && `Next: ${next === now ? "today" : formatRange(next)}`
        }
        disabled={!ready || saving}
        onClick={() => void save()}
      >
        Save
      </Actions>
    </>
  )
}
