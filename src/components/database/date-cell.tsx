import { useRef, useState } from "react"
import { BellIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { REMINDER_DAYS } from "@/lib/automation"
import { dayOf, joinRange, parseRange, timeOf } from "@/lib/calendar"
import type { Value } from "@/lib/table"

type Draft = {
  day: string
  time: string
  endDay: string
  endTime: string
  withTime: boolean
  withEnd: boolean
  remind: string
}

function toDraft(value: Value, remind = ""): Draft {
  const range = parseRange(value)
  const start = range?.start ?? ""
  const end = range?.end ?? ""
  return {
    day: dayOf(start),
    time: timeOf(start),
    endDay: dayOf(end),
    endTime: timeOf(end),
    withTime: timeOf(start) !== "" || timeOf(end) !== "",
    withEnd: end !== "",
    remind,
  }
}

function fromDraft(draft: Draft): string | null {
  const { day, time, endDay, endTime, withTime, withEnd } = draft
  if (!day) return null
  const moment = (day: string, time: string) =>
    withTime && time ? `${day}T${time}` : day
  return joinRange({
    start: moment(day, time),
    end: withEnd && endDay ? moment(endDay, endTime) : null,
  })
}

/** Sel tanggal. Isiannya disimpan saat ditutup, kecuali lewat Escape. */
export function DateCell({
  name,
  text,
  value,
  remind,
  icon,
  className,
  textClass = "truncate",
  onChange,
}: {
  name: string
  text: string
  value: Value
  /** Hanya untuk tanggal di tulisan, yang mengatur pengingatnya sendiri. */
  remind?: string
  icon?: React.ReactNode
  className: string
  textClass?: string
  onChange: (value: Value, remind: string) => void
}) {
  const ownReminder = remind !== undefined
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(() => toDraft(value, remind))
  const form = useRef<HTMLFormElement>(null)
  const patch = (change: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...change }))

  const save = () => {
    // Tanggal yang baru terisi sebagian terbaca kosong oleh browser.
    if (form.current?.querySelector("input:invalid")) {
      toast.error("The date is incomplete, so it wasn’t saved.")
      return
    }
    const next = fromDraft(draft)
    if (next !== value || (ownReminder && draft.remind !== remind)) {
      onChange(next, draft.remind)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next, { reason }) => {
        if (next) setDraft(toDraft(value, remind))
        else if (reason !== "escape-key") save()
        setOpen(next)
      }}
    >
      <PopoverTrigger
        data-cell
        aria-label={`${name}: ${text || "empty"}`}
        title={text}
        className={className}
      >
        {icon}
        <span className={textClass}>{text}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <form
          ref={form}
          noValidate
          className="flex flex-col gap-2 dark:scheme-dark"
          onSubmit={(event) => {
            event.preventDefault()
            save()
            setOpen(false)
          }}
        >
          <div className="flex gap-1.5">
            <Input
              type="date"
              aria-label={name}
              max="9999-12-31"
              value={draft.day}
              onChange={(event) => patch({ day: event.target.value })}
            />
            {draft.withTime && (
              <Input
                type="time"
                aria-label="Start time"
                className="w-24 shrink-0"
                value={draft.time}
                onChange={(event) => patch({ time: event.target.value })}
              />
            )}
          </div>
          {draft.withEnd && (
            <div className="flex gap-1.5">
              <Input
                type="date"
                aria-label="End date"
                max="9999-12-31"
                value={draft.endDay}
                onChange={(event) => patch({ endDay: event.target.value })}
              />
              {draft.withTime && (
                <Input
                  type="time"
                  aria-label="End time"
                  className="w-24 shrink-0"
                  value={draft.endTime}
                  onChange={(event) => patch({ endTime: event.target.value })}
                />
              )}
            </div>
          )}
          <label className="flex items-center gap-2">
            <Checkbox
              checked={draft.withEnd}
              onCheckedChange={(withEnd) =>
                patch({
                  withEnd,
                  endDay: draft.endDay || draft.day,
                  endTime: draft.endTime || draft.time,
                })
              }
            />
            End date
          </label>
          <label className="flex items-center gap-2">
            <Checkbox
              checked={draft.withTime}
              onCheckedChange={(withTime) =>
                patch({
                  withTime,
                  time: draft.time || "09:00",
                  endTime: draft.endTime || "10:00",
                })
              }
            />
            Include time
          </label>
          {ownReminder && (
            <label className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <BellIcon className="size-3.5" /> Remind
              </span>
              <NativeSelect
                size="sm"
                aria-label="Remind"
                className="w-36"
                value={draft.remind}
                onChange={(event) => patch({ remind: event.target.value })}
              >
                <NativeSelectOption value="">Never</NativeSelectOption>
                {REMINDER_DAYS.map(([days, label]) => (
                  <NativeSelectOption key={days} value={String(days)}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          )}
          <div className="flex justify-between">
            {!ownReminder && (
              <Button
                variant="ghost"
                size="sm"
                disabled={value === null}
                onClick={() => {
                  setOpen(false)
                  onChange(null, "")
                }}
              >
                Clear
              </Button>
            )}
            <Button type="submit" size="sm" className="ml-auto">
              Save
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}
