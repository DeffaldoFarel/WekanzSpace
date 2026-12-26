import { useState } from "react"
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { BackgroundStatus } from "@/components/background-status"
import { Button } from "@/components/ui/button"
import { Option, Select } from "@/components/select"
import { Switch } from "@/components/ui/switch"
import { newRule } from "@/lib/automation"
import { isStepReady } from "@/lib/button-steps"
import { formatRange, thisMinute } from "@/lib/calendar"
import { useMinute } from "@/lib/clock"
import { updateDatabase, type Database } from "@/lib/databases"
import { describeFilter, nameOfColumn } from "@/lib/filter-text"
import { NOWHERE, describeSchedule, nextMoment } from "@/lib/schedule"
import { useScheduler } from "@/lib/scheduler"
import {
  assignableColumns,
  changeRules,
  changeSchedules,
  newId,
  type Column,
  type Rule,
  type Schedule,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { Field, Heading } from "./dialog-parts"
import { FormDialog } from "./form-dialog"
import { RuleForm } from "./rule-form"
import { RunButton } from "./run-button"
import { ScheduleForm } from "./schedule-form"

/** Yang berjalan sendiri: saat baris berubah, atau pada waktunya. */
export const AutomationsDialog = ({
  database,
  open,
  onOpenChange,
}: {
  database: Database
  open: boolean
  onOpenChange: (open: boolean) => void
}) => (
  <FormDialog
    open={open}
    onClose={() => onOpenChange(false)}
    className="sm:max-w-xl"
  >
    <Automations database={database} />
  </FormDialog>
)

type Editing = { isNew: boolean } & ({ rule: Rule } | { schedule: Schedule })

const newSchedule = (): Schedule => ({
  id: newId(),
  name: "",
  every: "day",
  days: [],
  time: "07:00",
  steps: [],
  last: "",
})

function Automations({ database }: { database: Database }) {
  /** Yang sedang diatur; kosong bila sedang di daftarnya. */
  const [editing, setEditing] = useState<Editing | null>(null)
  const back = () => setEditing(null)
  const triggers = assignableColumns(database.columns)
  const create = (kind: "row" | "time") =>
    setEditing(
      kind === "row"
        ? { isNew: true, rule: newRule(newId(), triggers[0]) }
        : { isNew: true, schedule: newSchedule() }
    )
  if (editing) {
    const picker = editing.isNew && (
      <Field label="Runs">
        <Select
          className="w-full"
          value={"rule" in editing ? "row" : "time"}
          onChange={create}
        >
          {triggers.length > 0 && (
            <Option value="row">When a row changes</Option>
          )}
          <Option value="time">At set times</Option>
        </Select>
      </Field>
    )
    return "rule" in editing ? (
      <RuleForm
        database={database}
        rule={editing.rule}
        trigger={picker}
        onClose={back}
      />
    ) : (
      <ScheduleForm
        database={database}
        schedule={editing.schedule}
        trigger={picker}
        onClose={back}
      />
    )
  }

  const { rules = [], schedules = [] } = database.automations ?? {}
  return (
    <>
      <Heading title="Automations">
        Actions that run on their own, when a row changes or at set times.
      </Heading>
      {schedules.length > 0 && <BackgroundStatus />}
      {rules.length + schedules.length > 0 && (
        <ul className="divide-y border" aria-label="Automations">
          {rules.map((rule) => (
            <RuleItem
              key={rule.id}
              table={database.id}
              columns={database.columns}
              rule={rule}
              onEdit={() => setEditing({ isNew: false, rule })}
            />
          ))}
          {schedules.map((schedule) => (
            <ScheduleItem
              key={schedule.id}
              table={database.id}
              schedule={schedule}
              onEdit={() => setEditing({ isNew: false, schedule })}
            />
          ))}
        </ul>
      )}
      <Button
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => create(triggers.length > 0 ? "row" : "time")}
      >
        <PlusIcon /> Add automation
      </Button>
    </>
  )
}

/** Buang dari daftarnya; mengurungkannya mengembalikan ke tempat semula. */
function removeWithUndo<T extends { id: string }>(
  item: T,
  name: string,
  update: (change: (all: T[]) => T[]) => void
) {
  let index = 0
  update((all) => {
    index = all.findIndex(({ id }) => id === item.id)
    return all.filter(({ id }) => id !== item.id)
  })
  toast(`${name} was deleted.`, {
    action: {
      label: "Undo",
      onClick: () =>
        update((all) =>
          all.some(({ id }) => id === item.id)
            ? all
            : all.toSpliced(index, 0, item)
        ),
    },
  })
}

function RuleItem({
  table,
  columns,
  rule,
  onEdit,
}: {
  table: string
  columns: Column[]
  rule: Rule
  onEdit: () => void
}) {
  const condition = describeFilter(rule.when, columns)
  if (!condition) return null
  const name = `When ${condition}`
  const filled = rule.then.flatMap(({ column }) => {
    const found = columns.find((c) => c.id === column)
    return found ? [nameOfColumn(found)] : []
  })
  return (
    <li className="flex flex-col gap-2 p-3 text-xs">
      <div>
        <p className="font-medium wrap-anywhere">{name}</p>
        <p className="wrap-anywhere text-muted-foreground">
          Fills in {filled.join(", ")}
        </p>
      </div>
      <div className="flex gap-1">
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
          onClick={() =>
            removeWithUndo(rule, "The automation", (next) =>
              updateDatabase(table, changeRules(next))
            )
          }
        >
          <Trash2Icon /> Delete
        </Button>
      </div>
    </li>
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
    updateDatabase(
      table,
      changeSchedules((all) =>
        all.map((s) => (s.id === id ? { ...s, ...next } : s))
      )
    )
  const remove = () =>
    removeWithUndo(schedule, `“${name}”`, (next) =>
      updateDatabase(table, changeSchedules(next))
    )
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
