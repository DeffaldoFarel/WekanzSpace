import { PlusIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { newAssignment } from "@/lib/automation"
import {
  assignableColumns,
  isChoice,
  type Assignment,
  type Column,
} from "@/lib/table"

/** Daftar "isi kolom ini dengan …", untuk tombol dan aturan. */
export function AssignmentList({
  columns,
  trigger,
  assignments,
  onChange,
}: {
  columns: Column[]
  /** Kolom pemicu aturannya, yang jarang perlu diisi lagi. */
  trigger?: string
  assignments: Assignment[]
  onChange: (assignments: Assignment[]) => void
}) {
  const available = assignableColumns(columns)
  const unused = available.filter(
    (column) => !assignments.some((a) => a.column === column.id)
  )
  const replace = (index: number, next: Assignment) =>
    onChange(assignments.map((a, i) => (i === index ? next : a)))
  return (
    <div className="flex flex-col gap-1.5">
      {assignments.map((assignment, index) => {
        const column = available.find((c) => c.id === assignment.column)
        if (!column) return null
        return (
          <div
            key={column.id}
            role="group"
            aria-label={`${column.name} value`}
            className="flex flex-wrap items-center gap-1.5"
          >
            <NativeSelect
              size="sm"
              aria-label="Column to fill"
              className="w-36"
              value={column.id}
              onChange={(event) =>
                replace(
                  index,
                  newAssignment(
                    available.find((c) => c.id === event.target.value)!
                  )
                )
              }
            >
              {[column, ...unused].map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {c.name || "Untitled"}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <AssignmentValue
              column={column}
              assignment={assignment}
              onChange={(change) =>
                replace(index, { ...assignment, ...change })
              }
            />
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove ${column.name} value`}
              className="ml-auto"
              onClick={() =>
                onChange(assignments.filter((_, i) => i !== index))
              }
            >
              <XIcon />
            </Button>
          </div>
        )
      })}
      {available.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          This table has no columns that can be filled yet.
        </p>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={unused.length === 0}
          onClick={() => {
            const next = unused.find((c) => c.id !== trigger) ?? unused[0]
            onChange([...assignments, newAssignment(next)])
          }}
        >
          <PlusIcon /> Fill a column
        </Button>
      )}
    </div>
  )
}

export function AssignmentValue({
  column,
  assignment: { kind, value },
  additive = true,
  onChange,
}: {
  column: Column
  assignment: Pick<Assignment, "kind" | "value">
  /** Angka boleh ditambahkan ke isi yang sudah ada. */
  additive?: boolean
  onChange: (change: Partial<Pick<Assignment, "kind" | "value">>) => void
}) {
  const number = (text: string) => (text === "" ? null : Number(text))
  if (column.type === "checkbox" || isChoice(column.type)) {
    const checkbox = column.type === "checkbox"
    const choices = checkbox
      ? [
          ["true", "checked"],
          ["false", "unchecked"],
        ]
      : [["", "(clear)"], ...(column.options ?? []).map((o) => [o.id, o.name])]
    const current = Array.isArray(value) ? value[0] : value
    return (
      <NativeSelect
        size="sm"
        aria-label="Value"
        className="min-w-0 flex-1"
        value={current === null ? "" : String(current)}
        onChange={(event) => {
          const next = event.target.value
          onChange({
            value: checkbox
              ? next === "true"
              : next === ""
                ? null
                : column.type === "multi"
                  ? [next]
                  : next,
          })
        }}
      >
        {choices.map(([id, label]) => (
          <NativeSelectOption key={id} value={id}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    )
  }
  if (column.type === "date") {
    const mode = kind === "today" ? "today" : value === null ? "clear" : "date"
    return (
      <>
        <NativeSelect
          size="sm"
          aria-label="Value"
          value={mode}
          onChange={(event) => {
            const next = event.target.value
            onChange(
              next === "today"
                ? { kind: "today", value: 0 }
                : { kind: "set", value: next === "clear" ? null : "" }
            )
          }}
        >
          <NativeSelectOption value="today">today</NativeSelectOption>
          <NativeSelectOption value="date">a specific date</NativeSelectOption>
          <NativeSelectOption value="clear">(clear)</NativeSelectOption>
        </NativeSelect>
        {mode === "today" && (
          <label className="flex items-center gap-1 text-xs text-muted-foreground">
            +
            <Input
              type="number"
              aria-label="Add days"
              className="h-7 w-16"
              value={String(value ?? 0)}
              onChange={(event) =>
                onChange({ value: number(event.target.value) ?? 0 })
              }
            />
            days
          </label>
        )}
        {mode === "date" && (
          <Input
            type="date"
            aria-label="Date value"
            className="h-7 w-36 dark:scheme-dark"
            value={String(value)}
            onChange={(event) => onChange({ value: event.target.value })}
          />
        )}
      </>
    )
  }
  return (
    <>
      {column.type === "number" && additive && (
        <NativeSelect
          size="sm"
          aria-label="How to fill"
          value={kind}
          onChange={(event) =>
            onChange({ kind: event.target.value as Assignment["kind"] })
          }
        >
          <NativeSelectOption value="set">set to</NativeSelectOption>
          <NativeSelectOption value="add">add</NativeSelectOption>
        </NativeSelect>
      )}
      <Input
        // Isian angka dan teks tidak boleh saling meneruskan ketikan.
        key={column.id}
        type={column.type === "number" ? "number" : "text"}
        step="any"
        maxLength={500}
        aria-label="Value"
        placeholder={
          column.format?.style === "duration"
            ? "minutes"
            : kind === "set"
              ? "(clear)"
              : "0"
        }
        className="h-7 min-w-0 flex-1"
        defaultValue={value === null ? "" : String(value)}
        onChange={(event) =>
          onChange({
            value:
              column.type === "number"
                ? number(event.target.value)
                : event.target.value || null,
          })
        }
      />
    </>
  )
}
