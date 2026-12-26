import { useState, type ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { Option, Select } from "@/components/select"
import { formatRange, thisMinute, today, weekdayOf } from "@/lib/calendar"
import { useMinute } from "@/lib/clock"
import { updateDatabase, useTables, type Database } from "@/lib/databases"
import { nextMoment } from "@/lib/schedule"
import { useScheduler } from "@/lib/scheduler"
import { changeSchedules, type Schedule } from "@/lib/table"
import { BackgroundStep } from "./background-step"
import {
  StepSections,
  isUsable,
  keyed,
  newStep,
  type PageHome,
} from "./button-form"
import { Actions, Field, Heading } from "./dialog-parts"
import { useUnsaved } from "./form-dialog"
import { MonthDayInput, WeekdayPicker, isMonthDay } from "./schedule-days"

const EVERY: [Schedule["every"], string][] = [
  ["hour", "Every hour"],
  ["day", "Every day"],
  ["week", "Every week"],
  ["month", "Every month"],
]

/** Aksi yang berjalan sendiri pada waktunya, di server. */
export function ScheduleForm({
  database,
  schedule,
  trigger,
  onClose,
}: {
  database: Database
  schedule: Schedule
  /** Pilihan pemicunya, untuk otomasi baru. */
  trigger?: ReactNode
  onClose: () => void
}) {
  const tables = useTables()
  const now = useMinute()
  const [home] = useState<PageHome>({
    page: "",
    controls: [],
    buttons: [],
    schedule: database.id,
  })
  const [name, setName] = useState(schedule.name)
  const [every, setEvery] = useState(schedule.every)
  const [time, setTime] = useState(schedule.time)
  const [weekdays, setWeekdays] = useState(
    schedule.every === "week" ? schedule.days : [weekdayOf(today())]
  )
  const [date, setDate] = useState(
    schedule.every === "month" ? schedule.days[0] : 1
  )
  const [steps, setSteps] = useState(() => {
    const stored = tables.currentSteps(schedule.steps)
    return keyed(stored.length > 0 ? stored : [newStep("add", home)])
  })
  const days = every === "week" ? weekdays : every === "month" ? [date] : []
  const when = { every, days, time }
  const timed =
    (every === "hour" || time !== "") &&
    (every !== "week" || weekdays.length > 0) &&
    (every !== "month" || isMonthDay(date))
  const next = timed ? nextMoment(when, now) : null
  const ready =
    name.trim() !== "" &&
    timed &&
    steps.every(({ step }) => isUsable(step, tables, home))

  const result = {
    name: name.trim(),
    ...when,
    steps: steps.map(({ step }) => step),
  }
  const written = JSON.stringify(result)
  const [initial] = useState(written)
  const needsBackground = useScheduler().data?.on === false
  const [saved, setSaved] = useState(false)
  useUnsaved(written !== initial && !saved)

  const save = () => {
    updateDatabase(
      database.id,
      changeSchedules((all) => {
        const known = all.find(({ id }) => id === schedule.id)
        // Jadwal yang baru disimpan berlaku mulai sekarang.
        const saved = { ...(known ?? schedule), ...result, last: thisMinute() }
        return known
          ? all.map((s) => (s === known ? saved : s))
          : [...all, saved]
      })
    )
    if (needsBackground) setSaved(true)
    else onClose()
  }
  if (saved) {
    return (
      <BackgroundStep onClose={onClose}>
        “{result.name}” is saved. To run on its own, WekanzSpace has to be
        allowed to work while you’re away. It asks for this only once.
      </BackgroundStep>
    )
  }
  return (
    <>
      <Heading title={schedule.name ? "Edit automation" : "New automation"} />
      <div className="-m-4 flex flex-col divide-y">
        <div className="flex flex-col gap-3 p-4">
          {trigger}
          <Field label="Name">
            <Input
              autoFocus={schedule.name === "" && !trigger}
              maxLength={100}
              placeholder="Monthly bills"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <div className="flex gap-3">
            <Field label="Repeats">
              <Select value={every} onChange={setEvery}>
                {EVERY.map(([value, label]) => (
                  <Option key={value} value={value}>
                    {label}
                  </Option>
                ))}
              </Select>
            </Field>
            {every !== "hour" && (
              <Field label="Time">
                <Input
                  type="time"
                  className="w-32"
                  value={time}
                  onChange={(event) => setTime(event.target.value)}
                />
              </Field>
            )}
          </div>
          {every === "week" && (
            <WeekdayPicker value={weekdays} onChange={setWeekdays} />
          )}
          {every === "month" && (
            <MonthDayInput value={date} onChange={setDate} />
          )}
        </div>
        <StepSections
          home={home}
          steps={steps}
          first="Do this"
          onChange={setSteps}
        />
      </div>
      <Actions
        onClose={onClose}
        note={next !== null && `Next: ${formatRange(next)}`}
        disabled={!ready}
        onClick={save}
      >
        Save
      </Actions>
    </>
  )
}
