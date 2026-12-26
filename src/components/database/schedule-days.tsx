import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { WEEKDAYS } from "@/lib/automation"
import { Field } from "./dialog-parts"

/** Senin lebih dulu. */
const WEEK = [1, 2, 3, 4, 5, 6, 0]

export const WeekdayPicker = ({
  value,
  onChange,
}: {
  value: number[]
  onChange: (days: number[]) => void
}) => (
  <div role="group" aria-label="Day" className="flex flex-wrap gap-1">
    {WEEK.map((day) => {
      const chosen = value.includes(day)
      return (
        <Button
          key={day}
          size="sm"
          variant={chosen ? "default" : "outline"}
          aria-pressed={chosen}
          onClick={() =>
            onChange(chosen ? value.filter((d) => d !== day) : [...value, day])
          }
        >
          {WEEKDAYS[day]}
        </Button>
      )
    })}
  </div>
)

export const MonthDayInput = ({
  value,
  onChange,
}: {
  /** NaN selama kosong. */
  value: number
  onChange: (date: number) => void
}) => (
  <Field label="Day of month (shorter months use their last day)">
    <Input
      type="number"
      min={1}
      max={31}
      value={Number.isNaN(value) ? "" : value}
      onChange={(event) => onChange(event.target.valueAsNumber)}
    />
  </Field>
)

export const isMonthDay = (date: number) =>
  Number.isInteger(date) && date >= 1 && date <= 31
