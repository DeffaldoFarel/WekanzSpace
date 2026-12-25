import { useMemo, useState } from "react"
import { Checkbox } from "@/components/ui/checkbox"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { today } from "@/lib/calendar"
import {
  addRelation,
  cachedValues,
  updateDatabase,
  useDatabases,
  useStoredRows,
  useTables,
} from "@/lib/databases"
import { usePages } from "@/lib/pages"
import { calculationsFor, showCalculation } from "@/lib/summary"
import {
  addColumn,
  changeColumn,
  formatValue,
  newId,
  uniqueName,
  valueType,
  type Column,
} from "@/lib/table"
import { relatedColumns, tryColumn } from "@/lib/tables"
import { ButtonForm } from "./button-form"
import { Actions, Field, Heading } from "./dialog-parts"
import { FormDialog, useUnsaved } from "./form-dialog"
import { FormulaEditor } from "./formula-editor"
import { useFormulaDraft } from "./use-formula-draft"
import { nameOf } from "@/lib/page-tree"

/** Jenis kolom yang harus diatur dulu sebelum ada gunanya. */
export type ConfiguredType = "relation" | "rollup" | "formula" | "button"

type Props = {
  databaseId: string
  /** Kolom yang diubah; tanpa ini, kolom baru dibuat. */
  column?: Column
  onClose: () => void
  onSaved?: (id: string) => void
}

export function ColumnDialog({
  type,
  ...props
}: Props & { type: ConfiguredType | null }) {
  const Form = type && FORMS[type]
  return (
    <FormDialog
      open={type !== null}
      onClose={props.onClose}
      className={type ? WIDTHS[type] : ""}
    >
      {Form && <Form {...props} />}
    </FormDialog>
  )
}

const useOwnColumns = (databaseId: string) =>
  useDatabases().data?.find((d) => d.id === databaseId)?.columns ?? []

/** Simpan pengaturan kolom, atau tambahkan kolomnya bila baru. */
function useSave({ databaseId, column, onClose, onSaved }: Props) {
  const columns = useOwnColumns(databaseId)
  return (name: string, settings: Pick<Column, "type"> & Partial<Column>) => {
    onClose()
    if (column) {
      updateDatabase(
        databaseId,
        changeColumn(column.id, () => settings)
      )
      return
    }
    const id = newId()
    updateDatabase(
      databaseId,
      addColumn({ id, name: uniqueName(name, columns), ...settings })
    )
    onSaved?.(id)
  }
}

// ── Relasi ───────────────────────────────────────────────────────────────────

function RelationForm({ databaseId, onClose, onSaved }: Props) {
  const tables = useTables()
  const [target, setTarget] = useState("")
  const [both, setBoth] = useState(true)
  const itself = target === databaseId
  const save = () => {
    const names = itself
      ? { name: "Parent", reverseName: "Parts" }
      : {
          name: tables.title(target).slice(0, 90),
          reverseName: tables.title(databaseId).slice(0, 90),
        }
    onClose()
    onSaved?.(
      addRelation(databaseId, target, {
        name: names.name,
        reverseName: both ? names.reverseName : undefined,
      })
    )
  }
  return (
    <>
      <Heading title="New relation">
        Connect rows in this table to rows in another, such as Tasks to
        Projects.
      </Heading>
      <Field label="Relate to">
        <NativeSelect
          className="w-full"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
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
      <label className="flex items-center gap-2 text-xs">
        <Checkbox checked={both} onCheckedChange={setBoth} />
        {itself || !target
          ? "Show on the other side too"
          : `Also show in the “${tables.title(target)}” table`}
      </label>
      <Actions onClose={onClose} disabled={!target} onClick={save}>
        Create relation
      </Actions>
    </>
  )
}

// ── Ringkasan ────────────────────────────────────────────────────────────────

function RollupForm(props: Props) {
  const { databaseId, column, onClose } = props
  const tables = useTables()
  const configs = useDatabases().data ?? []
  const pages = usePages().data ?? []
  const save = useSave(props)
  const relations = relatedColumns(tables.columns(databaseId)).filter(
    (c) => !c.error
  )
  const [chosen, setChosen] = useState(
    column?.rollup ?? { relation: "", column: "title", calculation: "count" }
  )

  const relation =
    relations.find((c) => c.id === chosen.relation) ?? relations[0]
  if (!relation) {
    return (
      <>
        <Heading title="Rollup">
          A rollup calculates from related rows, so this table needs a Relation
          column first.
        </Heading>
        <Actions onClose={onClose} onClick={onClose}>
          Got it
        </Actions>
      </>
    )
  }
  const target = relation.relation!.table
  const sources = tables
    .columns(target)
    .filter(
      (c) =>
        !c.error &&
        c.type !== "button" &&
        !(target === databaseId && c.id === column?.id)
    )
  const source = sources.find((c) => c.id === chosen.column) ?? sources[0]
  const calculations = [...calculationsFor(source), showCalculation]
  const calculation = calculations.some(([id]) => id === chosen.calculation)
    ? chosen.calculation
    : calculations[0][0]
  const rollup = { relation: relation.id, column: source.id, calculation }
  const { error } = tryColumn(configs, pages, databaseId, {
    id: column?.id ?? "new",
    name: column?.name ?? "Rollup",
    type: "rollup",
    rollup,
  }).column

  return (
    <>
      <Heading title="Rollup">
        Calculate from related rows, such as the share of tasks done in each
        project.
      </Heading>
      <Field label="Relation">
        <NativeSelect
          className="w-full"
          value={relation.id}
          onChange={(event) =>
            setChosen({ ...rollup, relation: event.target.value })
          }
        >
          {relations.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.name || "Untitled"} ({tables.title(c.relation!.table)})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Column to calculate">
        <NativeSelect
          className="w-full"
          value={source.id}
          onChange={(event) => {
            const next = sources.find((c) => c.id === event.target.value)!
            setChosen({
              ...rollup,
              column: next.id,
              calculation: valueType(next) === "number" ? "sum" : "count",
            })
          }}
        >
          {sources.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.name || "Untitled"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Calculate">
        <NativeSelect
          className="w-full"
          value={calculation}
          onChange={(event) =>
            setChosen({ ...rollup, calculation: event.target.value })
          }
        >
          {calculations.map(([id, label]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <Actions
        onClose={onClose}
        disabled={error !== undefined}
        onClick={() => save("Rollup", { type: "rollup", rollup })}
      >
        Save
      </Actions>
    </>
  )
}

// ── Rumus ────────────────────────────────────────────────────────────────────

function FormulaForm(props: Props) {
  const { databaseId, column, onClose } = props
  const configs = useDatabases().data
  const pages = usePages().data
  const columns = useOwnColumns(databaseId)
  const save = useSave(props)
  const draft = useFormulaDraft(columns, column?.formula)
  const { formula } = draft
  useUnsaved(draft.changed)

  const tried = useMemo(() => {
    if (!formula) return undefined
    const stored = columns.find((c) => c.id === column?.id)
    return tryColumn(configs ?? [], pages ?? [], databaseId, {
      ...(stored ?? { id: "new", name: "Formula", type: "formula" }),
      formula,
    })
  }, [formula, column, columns, configs, pages, databaseId])
  const error = draft.error ?? tried?.column.error

  // Contohnya menunggu isi tabel lain yang dibaca rumusnya.
  const stored = useStoredRows(tried?.tables.needs(databaseId) ?? []).data
  const example = useMemo(() => {
    const first = tried?.tables.rowPages(databaseId)[0]
    if (!first || !stored) return ""
    const row = tried!.tables.evaluator(cachedValues, today())(
      databaseId,
      first
    )
    const value = row.values[tried!.column.id]
    return ` For “${nameOf(first)}”: ${formatValue(tried!.column, value) || "empty"}`
  }, [tried, stored, databaseId])

  const submit = () => {
    if (formula && !error) save("Formula", { type: "formula", formula })
  }
  return (
    <>
      <Heading title="Formula">
        Calculated for every row, such as [Price] * [Quantity].
      </Heading>
      <FormulaEditor
        draft={draft}
        self={column?.id}
        error={error}
        status={tried && `Result: ${valueType(tried.column)}.${example}`}
        onSubmit={submit}
      />
      <Actions
        onClose={onClose}
        disabled={!formula || error !== undefined}
        onClick={submit}
      >
        Save
      </Actions>
    </>
  )
}

// ── Tombol ───────────────────────────────────────────────────────────────────

function ButtonColumnForm(props: Props) {
  const save = useSave(props)
  return (
    <ButtonForm
      home={{ table: props.databaseId, column: props.column?.id }}
      button={{
        label: props.column?.name,
        steps: props.column?.steps ?? [],
        look: props.column?.look ?? {},
      }}
      onClose={props.onClose}
      onSave={({ label, steps, look }) =>
        save("Button", {
          type: "button",
          steps,
          look: Object.keys(look).length > 0 ? look : undefined,
          ...(label && { name: label }),
        })
      }
    />
  )
}

const WIDTHS: Record<ConfiguredType, string> = {
  relation: "sm:max-w-md",
  rollup: "sm:max-w-md",
  formula: "sm:max-w-2xl",
  button: "sm:max-w-xl",
}

const FORMS: Record<ConfiguredType, React.ComponentType<Props>> = {
  relation: RelationForm,
  rollup: RollupForm,
  formula: FormulaForm,
  button: ButtonColumnForm,
}
