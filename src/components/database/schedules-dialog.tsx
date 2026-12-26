import { useState } from "react"
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { SchedulerStatus } from "@/components/scheduler-status"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import { isStepReady } from "@/lib/button-steps"
import { formatRange, thisMinute, today, weekdayOf } from "@/lib/calendar"
import { useMinute } from "@/lib/clock"
import { updateDatabase, useTables, type Database } from "@/lib/databases"
import { NOWHERE, describeSchedule, nextMoment } from "@/lib/schedule"
import { useScheduler } from "@/lib/scheduler"
import { changeSchedules, newId, type Schedule } from "@/lib/table"
import { cn } from "@/lib/utils"
import {
  StepSections,
  isUsable,
  keyed,
  newStep,
  type PageHome,
} from "./button-form"
import { Actions, Field, Heading } from "./dialog-parts"
import { FormDialog, useUnsaved } from "./form-dialog"
import { RunButton } from "./run-button"
import { MonthDayInput, WeekdayPicker, isMonthDay } from "./schedule-days"

/** Aksi yang dijalankan server menurut jadwal. */
export function SchedulesDialog({
  database,
  open,
  onOpenChange,
}: {
  database: Database
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  /** Yang sedang diatur; kosong bila sedang di daftarnya. */
  const [editing, setEditing] = useState<Schedule | null>(null)
  const back = () => setEditing(null)
  return (
    <FormDialog
      open={open}
      onClose={() => {
        back()
        onOpenChange(false)
      }}
      className="sm:max-w-xl"
    >
      {editing ? (
        <ScheduleForm database={database} schedule={editing} onClose={back} />
      ) : (
        <ScheduleList database={database} onEdit={setEditing} />
      )}
    </FormDialog>
  )
}

const change = (table: string, next: (schedules: Schedule[]) => Schedule[]) =>
  updateDatabase(table, changeSchedules(next))

const newSchedule = (): Schedule => ({
  id: newId(),
  name: "",
  every: "day",
  days: [],
  time: "07:00",
  steps: [],
  last: "",
})

function ScheduleList({
  database,
  onEdit,
}: {
  database: Database
  onEdit: (schedule: Schedule) => void
}) {
  const schedules = database.automations?.schedules ?? []
  return (
    <>
      <Heading title="Schedules">
        Actions that run on their own at set times, such as adding this month’s
        bills or marking late tasks.
      </Heading>
      <SchedulerStatus />
      {schedules.length > 0 && (
        <ul className="divide-y border" aria-label="Schedules">
          {schedules.map((schedule) => (
            <ScheduleItem
              key={schedule.id}
              table={database.id}
              schedule={schedule}
              onEdit={() => onEdit(schedule)}
            />
          ))}
        </ul>
      )}
      <Button
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => onEdit(newSchedule())}
      >
        <PlusIcon /> Add schedule
      </Button>
    </>
  )
}

function ScheduleItem({
  table,
  schedule,
  onEdit,
}: {
  table: string
  schedule: Schedule
  onEdit: () => void
}) {
  const now = useMinute()
  const running = useScheduler().data?.on === true
  const { id, name, off, result, steps } = schedule
  const next = !off && running && nextMoment(schedule, now)
  const patch = (next: Partial<Schedule>) =>
    change(table, (all) =>
      all.map((s) => (s.id === id ? { ...s, ...next } : s))
    )
  const remove = () => {
    change(table, (all) => all.filter((s) => s.id !== id))
    toast(`“${name}” was deleted.`, {
      action: {
        label: "Undo",
        onClick: () =>
          change(table, (all) =>
            all.some((s) => s.id === id) ? all : [...all, schedule]
          ),
      },
    })
  }
  return (
    <li className="flex flex-col gap-2 p-3 text-xs">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{name}</p>
          <p className="text-muted-foreground">{describeSchedule(schedule)}</p>
          {next && (
            <p className="text-muted-foreground">Next: {formatRange(next)}</p>
          )}
          {result && (
            <p
              className={cn(
                "wrap-anywhere",
                result.failed ? "text-destructive" : "text-muted-foreground"
              )}
            >
              {result.failed ? "Failed" : "Last run"} {formatRange(result.at)}:{" "}
              {result.message}
            </p>
          )}
        </div>
        <Switch
          aria-label={`${name} is on`}
          checked={!off}
          onCheckedChange={(on) =>
            // Yang terlewat selama mati tidak disusul.
            patch(on ? { off: undefined, last: thisMinute() } : { off: true })
          }
        />
      </div>
      <div className="flex gap-1">
        <RunButton
          id={id}
          place={() => NOWHERE}
          steps={steps}
          look={{ size: "small" }}
          label="Run now"
          aria-label={`Run ${name} now`}
          disabled={!steps.every((step) => isStepReady(step, true))}
        />
        <Button
          variant="ghost"
          size="xs"
          aria-label={`Edit ${name}`}
          onClick={onEdit}
        >
          <PencilIcon /> Edit
        </Button>
        <Button
          variant="ghost"
          size="xs"
          aria-label={`Delete ${name}`}
          onClick={remove}
        >
          <Trash2Icon /> Delete
        </Button>
      </div>
    </li>
  )
}

const EVERY: [Schedule["every"], string][] = [
  ["hour", "Every hour"],
  ["day", "Every day"],
  ["week", "Every week"],
  ["month", "Every month"],
]

function ScheduleForm({
  database,
  schedule,
  onClose,
}: {
  database: Database
  schedule: Schedule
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
  useUnsaved(written !== initial)

  const save = () => {
    change(database.id, (all) => {
      const known = all.find(({ id }) => id === schedule.id)
      // Jadwal yang baru disimpan berlaku mulai sekarang.
      const saved = { ...(known ?? schedule), ...result, last: thisMinute() }
      return known ? all.map((s) => (s === known ? saved : s)) : [...all, saved]
    })
    onClose()
  }
  return (
    <>
      <Heading title={schedule.name ? "Edit schedule" : "New schedule"} />
      <div className="-m-4 flex flex-col divide-y">
        <div className="flex flex-col gap-3 p-4">
          <Field label="Name">
            <Input
              autoFocus={schedule.name === ""}
              maxLength={100}
              placeholder="Monthly bills"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <div className="flex gap-3">
            <Field label="Repeats">
              <NativeSelect
                value={every}
                onChange={(event) =>
                  setEvery(event.target.value as Schedule["every"])
                }
              >
                {EVERY.map(([value, label]) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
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
