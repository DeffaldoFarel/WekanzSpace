import { useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { today } from "@/lib/calendar"
import {
  addRelation,
  cachedValues,
  updateDatabase,
  useDatabases,
  useStoredRows,
  useTables,
} from "@/lib/databases"
import {
  FUNCTIONS,
  FormulaError,
  columnLabels,
  columnReference,
  toEditable,
  toStored,
} from "@/lib/formula"
import { usePages } from "@/lib/pages"
import { calculationsFor, showCalculation } from "@/lib/summary"
import {
  addColumn,
  changeColumn,
  formatValue,
  linkTarget,
  newId,
  uniqueName,
  valueType,
  type Column,
} from "@/lib/table"
import { relatedColumns, tryColumn, type Tables } from "@/lib/tables"
import { AssignmentList } from "./assignment-list"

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
    <Dialog
      open={type !== null}
      onOpenChange={(open) => !open && props.onClose()}
    >
      <DialogContent className="flex max-h-[90svh] flex-col gap-4 overflow-y-auto sm:max-w-lg">
        {Form && <Form {...props} />}
      </DialogContent>
    </Dialog>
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

const Field = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <label className="flex flex-col gap-1.5 text-xs">
    <span className="text-muted-foreground">{label}</span>
    {children}
  </label>
)

const Actions = ({
  onClose,
  ...props
}: { onClose: () => void } & React.ComponentProps<typeof Button>) => (
  <DialogFooter>
    <Button variant="outline" onClick={onClose}>
      Cancel
    </Button>
    <Button {...props} />
  </DialogFooter>
)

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
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>New relation</DialogTitle>
        <DialogDescription>
          Connect rows in this table to rows in another, such as Tasks to
          Projects.
        </DialogDescription>
      </div>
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
        <div className="flex flex-col gap-1 pr-6">
          <DialogTitle>Rollup</DialogTitle>
          <DialogDescription>
            A rollup calculates from related rows, so this table needs a
            Relation column first.
          </DialogDescription>
        </div>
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
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Rollup</DialogTitle>
        <DialogDescription>
          Calculate from related rows, such as the share of tasks done in each
          project.
        </DialogDescription>
      </div>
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
  const tables = useTables()
  const columns = useOwnColumns(databaseId)
  const save = useSave(props)
  const input = useRef<HTMLTextAreaElement>(null)
  const labels = useMemo(
    () =>
      columnLabels(
        columns,
        tables.available().map((id) => ({
          id,
          name: tables.title(id),
          columns: configs?.find((d) => d.id === id)?.columns ?? [],
        }))
      ),
    [columns, tables, configs]
  )
  const [text, setText] = useState(() =>
    toEditable(column?.formula ?? "", labels)
  )
  const [other, setOther] = useState("")

  const result = useMemo((): {
    error?: string
    formula?: string
    column?: Column
    tables?: Tables
  } => {
    if (!text.trim()) return {}
    try {
      const formula = toStored(text, labels)
      const stored = columns.find((c) => c.id === column?.id)
      const draft: Column = {
        ...(stored ?? { id: "new", name: "Formula", type: "formula" }),
        formula,
      }
      const tried = tryColumn(configs ?? [], pages ?? [], databaseId, draft)
      if (tried.column.error) return { error: tried.column.error }
      return { formula, ...tried }
    } catch (error) {
      if (error instanceof FormulaError) return { error: error.message }
      throw error
    }
  }, [text, column, columns, labels, configs, pages, databaseId])

  // Contohnya menunggu isi tabel lain yang dibaca rumusnya.
  const stored = useStoredRows(result.tables?.needs(databaseId) ?? []).data
  const example = useMemo(() => {
    const first = result.tables?.rowPages(databaseId)[0]
    if (!first || !stored) return ""
    const row = result.tables!.evaluator(cachedValues, today())(
      databaseId,
      first
    )
    const value = row.values[result.column!.id]
    return ` For “${first.title || "Untitled"}”: ${formatValue(result.column!, value) || "empty"}`
  }, [result, stored, databaseId])

  /** Sisipkan di kursor; kursor berhenti `back` huruf sebelum akhirnya. */
  const insert = (part: string, back = 0) => {
    const element = input.current!
    const { selectionStart: start, selectionEnd: end } = element
    setText(text.slice(0, start) + part + text.slice(end))
    requestAnimationFrame(() => {
      const cursor = start + part.length - back
      element.focus()
      element.setSelectionRange(cursor, cursor)
    })
  }
  const submit = () => {
    if (result.formula) {
      save("Formula", { type: "formula", formula: result.formula })
    }
  }

  const chips = (list: Column[], prefix = "") =>
    list
      .filter((c) => c.type !== "button" && prefix + c.id !== column?.id)
      .map((c) => {
        const label = labels.get(prefix + c.id)
        return label === undefined ? null : (
          <Button
            key={c.id}
            variant="secondary"
            size="xs"
            onClick={() => insert(columnReference(label))}
          >
            {prefix ? c.name || "Untitled" : label}
          </Button>
        )
      })
  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Formula</DialogTitle>
        <DialogDescription>
          Calculate from other columns, such as [Price] * [Quantity], or from
          another table, such as sum([Orders.Total]). Use a dot for decimals and
          quotes around text. Percents count from 0 to 100, durations in
          minutes.
        </DialogDescription>
      </div>
      <div className="flex flex-col gap-1.5">
        <Textarea
          ref={input}
          autoFocus
          aria-label="Formula"
          aria-invalid={result.error !== undefined}
          spellCheck={false}
          autoCapitalize="off"
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              submit()
            }
          }}
          className="max-h-48 font-mono"
        />
        <p
          role="status"
          className={
            result.error
              ? "min-h-4 text-xs text-destructive"
              : "min-h-4 text-xs text-muted-foreground"
          }
        >
          {result.error ??
            (result.column && `Result: ${valueType(result.column)}.${example}`)}
        </p>
      </div>
      <div
        role="group"
        aria-label="Insert column"
        className="flex max-h-24 flex-wrap gap-1 overflow-y-auto"
      >
        {chips(columns)}
      </div>
      <div className="flex flex-col gap-1.5">
        <NativeSelect
          size="sm"
          aria-label="From another table"
          className="w-full"
          value={other}
          onChange={(event) => setOther(event.target.value)}
        >
          <NativeSelectOption value="">
            Columns from another table…
          </NativeSelectOption>
          {tables.available().map((id) => (
            <NativeSelectOption key={id} value={id}>
              {tables.title(id)}
              {id === databaseId && " (all rows of this table)"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {other && (
          <div
            role="group"
            aria-label="Insert column from another table"
            className="flex max-h-24 flex-wrap gap-1 overflow-y-auto"
          >
            {chips(
              configs?.find((d) => d.id === other)?.columns ?? [],
              `${other}/`
            )}
          </div>
        )}
      </div>
      <div
        role="group"
        aria-label="Insert function"
        className="max-h-44 overflow-y-auto border"
      >
        {FUNCTIONS.map(({ names: [name], usage, help }) => (
          <button
            key={name}
            type="button"
            className="flex w-full flex-wrap items-baseline gap-x-2 px-2 py-1 text-left text-xs outline-none hover:bg-muted focus-visible:bg-muted"
            onClick={() => insert(`${name}()`, usage ? 1 : 0)}
          >
            <code>
              {name}({usage})
            </code>
            <span className="text-muted-foreground">{help}</span>
          </button>
        ))}
        <p className="px-2 py-1 text-xs text-muted-foreground">
          Also: + - * / % ^, comparisons = != &lt; &gt;, and and, or, not, true,
          false, empty.
        </p>
      </div>
      <Actions onClose={onClose} disabled={!result.formula} onClick={submit}>
        Save
      </Actions>
    </>
  )
}

// ── Tombol ───────────────────────────────────────────────────────────────────

const buttonActions = {
  fill: "Fill columns in this row",
  add: "Add a row to a table",
  duplicate: "Duplicate this row",
  delete: "Move this row to Trash",
  open: "Open a link",
}

function ButtonForm(props: Props) {
  const { databaseId, column, onClose } = props
  const tables = useTables()
  const configs = useDatabases().data ?? []
  const columns = useOwnColumns(databaseId)
  const save = useSave(props)
  const saved = column?.action
  const [kind, setKind] = useState<keyof typeof buttonActions>(
    saved?.kind ?? "fill"
  )
  const [assignments, setAssignments] = useState(column?.button ?? [])
  const [added, setAdded] = useState(
    saved?.kind === "add"
      ? saved
      : { kind: "add" as const, table: "", values: [] }
  )
  const [opened, setOpened] = useState(
    saved?.kind === "open" ? saved : { kind: "open" as const }
  )

  const links = columns.filter((c) => c.type === "url")
  const relations = relatedColumns(columns).filter(
    (c) => c.relation?.table === added.table
  )
  const target = configs.find((d) => d.id === added.table)
  const settings: Pick<Column, "button" | "action"> =
    kind === "fill"
      ? { button: assignments, action: undefined }
      : {
          button: undefined,
          action: kind === "add" ? added : kind === "open" ? opened : { kind },
        }
  const ready =
    kind === "fill"
      ? assignments.length > 0
      : kind === "add"
        ? target !== undefined
        : kind === "open"
          ? Boolean(
              opened.column || (opened.url && linkTarget(opened.url.trim()))
            )
          : true
  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Button</DialogTitle>
        <DialogDescription>
          Every row gets its own button. The button label follows the column
          name.
        </DialogDescription>
      </div>
      <Field label="When pressed">
        <NativeSelect
          className="w-full"
          value={kind}
          onChange={(event) =>
            setKind(event.target.value as keyof typeof buttonActions)
          }
        >
          {Object.entries(buttonActions).map(([id, label]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {kind === "fill" && (
        <AssignmentList
          columns={columns}
          assignments={assignments}
          onChange={setAssignments}
        />
      )}
      {kind === "add" && (
        <>
          <Field label="Table">
            <NativeSelect
              className="w-full"
              value={added.table}
              onChange={(event) => {
                const table = event.target.value
                // Relasi di antara keduanya hampir selalu yang dimaksud. Di
                // tabel yang sama, baris barunya menjadi bagian baris ini.
                const between = relatedColumns(columns).filter(
                  (c) => c.relation?.table === table
                )
                const link = (
                  (table === databaseId &&
                    between.find((c) => c.relation?.column)) ||
                  between[0]
                )?.id
                setAdded({ kind: "add", table, values: [], link })
              }}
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
          {relations.length > 0 && (
            <Field label="Link the new row to this one">
              <NativeSelect
                className="w-full"
                value={added.link ?? ""}
                onChange={(event) =>
                  setAdded({ ...added, link: event.target.value || undefined })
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
          {target && (
            <AssignmentList
              columns={target.columns}
              assignments={added.values}
              onChange={(values) => setAdded({ ...added, values })}
            />
          )}
        </>
      )}
      {kind === "open" && (
        <>
          <Field label="Link">
            <NativeSelect
              className="w-full"
              value={opened.column ?? ""}
              onChange={(event) =>
                setOpened({
                  kind: "open",
                  url: opened.url,
                  column: event.target.value || undefined,
                })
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
          {!opened.column && (
            <Field label="Address">
              <Input
                inputMode="url"
                placeholder="example.com"
                maxLength={2000}
                value={opened.url ?? ""}
                onChange={(event) =>
                  setOpened({ kind: "open", url: event.target.value })
                }
              />
            </Field>
          )}
        </>
      )}
      <Actions
        onClose={onClose}
        disabled={!ready}
        onClick={() => save("Button", { type: "button", ...settings })}
      >
        Save
      </Actions>
    </>
  )
}

const FORMS: Record<ConfiguredType, React.ComponentType<Props>> = {
  relation: RelationForm,
  rollup: RollupForm,
  formula: FormulaForm,
  button: ButtonForm,
}
