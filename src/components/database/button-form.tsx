import { useState } from "react"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { fillableColumns } from "@/lib/automation"
import { isStepReady } from "@/lib/buttons"
import { useTables } from "@/lib/databases"
import {
  allFilters,
  dataColumns,
  isComplete,
  type Column,
  type Step,
} from "@/lib/table"
import { relatedColumns } from "@/lib/tables"
import { AssignmentList } from "./assignment-list"
import { Actions, Field } from "./dialog-parts"
import type { FormulaPlace } from "./formula-dialog"
import { FilterList } from "./view-controls"

const stepKinds: Record<Step["kind"], string> = {
  fill: "Fill columns in this row",
  add: "Add a row to a table",
  change: "Change rows in a table",
  duplicate: "Duplicate this row",
  delete: "Move this row to Trash",
  open: "Open a link",
}

const newStep = (kind: Step["kind"]): Step => {
  switch (kind) {
    case "fill":
      return { kind, values: [] }
    case "add":
      return { kind, table: "", values: [] }
    case "change":
      return { kind, table: "", filters: [], values: [] }
    default:
      return { kind }
  }
}

/** Lebih dari ini tombolnya sulit dimengerti. */
const MAX_STEPS = 10

type StepOf<K extends Step["kind"]> = Extract<Step, { kind: K }>
type StepProps<K extends Step["kind"]> = {
  /** Tabel tombolnya, dan kolom-kolomnya. */
  databaseId: string
  columns: Column[]
  step: StepOf<K>
  onChange: (step: StepOf<K>) => void
}

export function ButtonForm({
  databaseId,
  column,
  onClose,
  onSave,
}: {
  databaseId: string
  /** Tombol yang diubah; tanpa ini, tombol baru dibuat. */
  column?: Column
  onClose: () => void
  /** `label` menjadi nama kolomnya; kosong untuk tombol baru. */
  onSave: (steps: Step[], label?: string) => void
}) {
  const tables = useTables()
  const columns = tables.columns(databaseId)
  const [label, setLabel] = useState(column?.name)
  const [steps, setSteps] = useState(() =>
    (column?.steps?.length ? column.steps : [newStep("fill")]).map((step) => ({
      key: crypto.randomUUID(),
      step,
    }))
  )
  const replace = (key: string, step: Step) =>
    setSteps((all) => all.map((s) => (s.key === key ? { key, step } : s)))
  const ready = steps.every(({ step }) => {
    if (!isStepReady(step)) return false
    if (step.kind !== "add" && step.kind !== "change") return true
    if (!tables.available().includes(step.table)) return false
    // Syarat yang belum lengkap akan membuat tombolnya menolak bekerja.
    return (
      step.kind === "add" ||
      allFilters(step.filters).every((filter) =>
        isComplete(filter, tables.columns(step.table))
      )
    )
  })
  const several = steps.length > 1

  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Button</DialogTitle>
        <DialogDescription>
          Every row gets its own button. The button label follows the column
          name.
        </DialogDescription>
      </div>
      {label !== undefined && (
        <Field label="Label">
          <Input
            maxLength={100}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
        </Field>
      )}
      {steps.map(({ key, step }, index) => (
        <section
          key={key}
          aria-label={`Action ${index + 1}`}
          className={
            several ? "flex flex-col gap-3 border p-3" : "flex flex-col gap-3"
          }
        >
          <div className="flex items-end gap-1.5">
            <div className="min-w-0 flex-1">
              <Field label={index === 0 ? "When pressed" : "Then"}>
                <NativeSelect
                  className="w-full"
                  value={step.kind}
                  onChange={(event) =>
                    replace(key, newStep(event.target.value as Step["kind"]))
                  }
                >
                  {Object.entries(stepKinds).map(([id, label]) => (
                    <NativeSelectOption key={id} value={id}>
                      {label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            {several && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove action ${index + 1}`}
                onClick={() =>
                  setSteps((all) => all.filter((s) => s.key !== key))
                }
              >
                <Trash2Icon />
              </Button>
            )}
          </div>
          <StepSettings
            databaseId={databaseId}
            columns={columns}
            step={step}
            onChange={(next) => replace(key, next)}
          />
        </section>
      ))}
      {steps.length < MAX_STEPS && (
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() =>
            setSteps((all) => [
              ...all,
              { key: crypto.randomUUID(), step: newStep("fill") },
            ])
          }
        >
          <PlusIcon /> Add another action
        </Button>
      )}
      <Actions
        onClose={onClose}
        disabled={!ready}
        onClick={() =>
          onSave(
            steps.map(({ step }) => step),
            label?.trim() || column?.name
          )
        }
      >
        Save
      </Actions>
    </>
  )
}

function StepSettings({
  step,
  ...props
}: Omit<StepProps<Step["kind"]>, "step" | "onChange"> & {
  step: Step
  onChange: (step: Step) => void
}) {
  switch (step.kind) {
    case "fill":
      return (
        <AssignmentList
          place={pressedRow(props.databaseId)}
          columns={fillableColumns(props.columns)}
          assignments={step.values}
          onChange={(values) => props.onChange({ ...step, values })}
        />
      )
    case "add":
      return <AddStep step={step} {...props} />
    case "change":
      return <ChangeStep step={step} {...props} />
    case "open":
      return <OpenStep step={step} {...props} />
    default:
      return null
  }
}

const pressedRow = (table: string): FormulaPlace => ({
  table,
  hint: "Calculated from the row whose button is pressed, such as [Price] * [Quantity].",
})

function TableSelect({
  databaseId,
  value,
  onChange,
}: {
  databaseId: string
  value: string
  onChange: (table: string) => void
}) {
  const tables = useTables()
  return (
    <Field label="Table">
      <NativeSelect
        className="w-full"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <NativeSelectOption value="">Select a table…</NativeSelectOption>
        {tables.available().map((id) => (
          <NativeSelectOption key={id} value={id}>
            {tables.title(id)}
            {id === databaseId && " (this table)"}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  )
}

function AddStep({ databaseId, columns, step, onChange }: StepProps<"add">) {
  const tables = useTables()
  const between = (table: string) =>
    relatedColumns(columns).filter((c) => c.relation?.table === table)
  const relations = between(step.table)
  return (
    <>
      <TableSelect
        databaseId={databaseId}
        value={step.table}
        onChange={(table) => {
          // Relasi di antara keduanya hampir selalu yang dimaksud. Di tabel
          // yang sama, baris barunya menjadi bagian baris ini.
          const found = between(table)
          const link = (
            (table === databaseId && found.find((c) => c.relation?.column)) ||
            found[0]
          )?.id
          onChange({ kind: "add", table, values: [], link })
        }}
      />
      {relations.length > 0 && (
        <Field label="Link the new row to this one">
          <NativeSelect
            className="w-full"
            value={step.link ?? ""}
            onChange={(event) =>
              onChange({ ...step, link: event.target.value || undefined })
            }
          >
            <NativeSelectOption value="">Don’t link</NativeSelectOption>
            {relations.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                In “{c.name || "Untitled"}”
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}
      {step.table && (
        <AssignmentList
          place={pressedRow(databaseId)}
          columns={fillableColumns(tables.columns(step.table))}
          assignments={step.values}
          onChange={(values) => onChange({ ...step, values })}
        />
      )}
    </>
  )
}

function ChangeStep({ databaseId, step, onChange }: StepProps<"change">) {
  const tables = useTables()
  const { table, filters, match = "all", values } = step
  const columns = tables.columns(table)
  const place: FormulaPlace = {
    table,
    button: databaseId,
    hint: "[Name] is the row being changed. [Button row.Name] is the row whose button is pressed.",
  }
  return (
    <>
      <TableSelect
        databaseId={databaseId}
        value={table}
        onChange={(next) =>
          onChange({ kind: "change", table: next, filters: [], values: [] })
        }
      />
      {table && (
        <>
          <div
            role="group"
            aria-label="Rows to change"
            className="flex flex-col gap-2 text-xs"
          >
            <p className="text-muted-foreground">
              {filters.length === 0
                ? "Every row in the table is changed. Add a filter to pick some."
                : "Only rows that match are changed."}
            </p>
            <FilterList
              label="Change rows that match"
              place={place}
              columns={dataColumns(columns)}
              filters={filters}
              match={match}
              onMatch={(next) => onChange({ ...step, match: next })}
              onChange={(change) =>
                onChange({ ...step, filters: change(filters) })
              }
            />
          </div>
          <AssignmentList
            place={place}
            columns={fillableColumns(columns)}
            assignments={values}
            onChange={(next) => onChange({ ...step, values: next })}
          />
        </>
      )}
    </>
  )
}

function OpenStep({ columns, step, onChange }: StepProps<"open">) {
  const links = columns.filter((c) => c.type === "url")
  return (
    <>
      <Field label="Link">
        <NativeSelect
          className="w-full"
          value={step.column ?? ""}
          onChange={(event) =>
            onChange({ ...step, column: event.target.value || undefined })
          }
        >
          <NativeSelectOption value="">Always the same</NativeSelectOption>
          {links.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              From “{c.name || "Untitled"}”
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {!step.column && (
        <Field label="Address">
          <Input
            inputMode="url"
            placeholder="example.com"
            maxLength={2000}
            value={step.url ?? ""}
            onChange={(event) => onChange({ ...step, url: event.target.value })}
          />
        </Field>
      )}
    </>
  )
}
