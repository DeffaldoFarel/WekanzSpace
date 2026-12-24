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
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { today } from "@/lib/calendar"
import {
  addRelation,
  cachedValues,
  updateDatabase,
  useDatabases,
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
  newId,
  uniqueName,
  valueType,
  type Column,
} from "@/lib/table"
import { relatedColumns, tryColumn } from "@/lib/tables"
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
      Batal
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
      ? { name: "Induk", reverseName: "Bagian" }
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
        <DialogTitle>Relasi baru</DialogTitle>
        <DialogDescription>
          Hubungkan baris di tabel ini dengan baris di tabel lain, misalnya
          Tugas ke Proyek.
        </DialogDescription>
      </div>
      <Field label="Hubungkan ke tabel">
        <NativeSelect
          className="w-full"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        >
          <NativeSelectOption value="">Pilih tabel…</NativeSelectOption>
          {tables.available().map((id) => (
            <NativeSelectOption key={id} value={id}>
              {tables.title(id)}
              {id === databaseId && " (tabel ini)"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <label className="flex items-center gap-2 text-xs">
        <Checkbox checked={both} onCheckedChange={setBoth} />
        {itself || !target
          ? "Tampilkan juga sisi baliknya"
          : `Tampilkan juga di tabel “${tables.title(target)}”`}
      </label>
      <Actions onClose={onClose} disabled={!target} onClick={save}>
        Buat relasi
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
          <DialogTitle>Ringkasan</DialogTitle>
          <DialogDescription>
            Ringkasan menghitung isi baris yang terhubung, jadi tabel ini
            membutuhkan kolom Relasi lebih dulu.
          </DialogDescription>
        </div>
        <Actions onClose={onClose} onClick={onClose}>
          Mengerti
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
    id: column?.id ?? "baru",
    name: column?.name ?? "Ringkasan",
    type: "rollup",
    rollup,
  }).column

  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Ringkasan</DialogTitle>
        <DialogDescription>
          Hitung isi baris yang terhubung, misalnya persentase tugas yang sudah
          selesai di tiap proyek.
        </DialogDescription>
      </div>
      <Field label="Dari relasi">
        <NativeSelect
          className="w-full"
          value={relation.id}
          onChange={(event) =>
            setChosen({ ...rollup, relation: event.target.value })
          }
        >
          {relations.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.name || "Tanpa nama"} ({tables.title(c.relation!.table)})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Kolom yang dihitung">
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
              {c.name || "Tanpa nama"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Hitungan">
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
        onClick={() => save("Ringkasan", { type: "rollup", rollup })}
      >
        Simpan
      </Actions>
    </>
  )
}

// ── Rumus ────────────────────────────────────────────────────────────────────

const RESULT_NAMES: Record<string, string> = {
  number: "angka",
  date: "tanggal",
  checkbox: "centang",
  text: "teks",
}

function FormulaForm(props: Props) {
  const { databaseId, column, onClose } = props
  const configs = useDatabases().data
  const pages = usePages().data
  const columns = useOwnColumns(databaseId)
  const save = useSave(props)
  const input = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState(() =>
    toEditable(column?.formula ?? "", columns)
  )

  const result = useMemo(() => {
    if (!text.trim()) return {}
    try {
      const formula = toStored(text, columns)
      const stored = columns.find((c) => c.id === column?.id)
      const draft: Column = {
        ...(stored ?? { id: "baru", name: "Rumus", type: "formula" }),
        formula,
      }
      const tried = tryColumn(configs ?? [], pages ?? [], databaseId, draft)
      if (tried.column.error) return { error: tried.column.error }
      const [first] = tried.tables.rowPages(databaseId)
      const value =
        first &&
        tried.tables.evaluator(cachedValues, today())(databaseId, first).values[
          draft.id
        ]
      return {
        formula,
        kind: RESULT_NAMES[valueType(tried.column)],
        example: first && {
          name: first.title || "Tanpa judul",
          text: formatValue(tried.column, value) || "kosong",
        },
      }
    } catch (error) {
      if (error instanceof FormulaError) return { error: error.message }
      throw error
    }
  }, [text, column, columns, configs, pages, databaseId])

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
      save("Rumus", { type: "formula", formula: result.formula })
    }
  }

  const labels = columnLabels(columns)
  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Rumus</DialogTitle>
        <DialogDescription>
          Hitung dari kolom lain, misalnya [Harga] * [Jumlah]. Desimal memakai
          titik, dan tulisan memakai tanda kutip.
        </DialogDescription>
      </div>
      <div className="flex flex-col gap-1.5">
        <Textarea
          ref={input}
          autoFocus
          aria-label="Rumus"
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
            (result.kind &&
              `Hasilnya ${result.kind}.${
                result.example
                  ? ` Di “${result.example.name}”: ${result.example.text}`
                  : ""
              }`)}
        </p>
      </div>
      <div
        role="group"
        aria-label="Sisipkan kolom"
        className="flex max-h-24 flex-wrap gap-1 overflow-y-auto"
      >
        {columns
          .filter((c) => c.id !== column?.id && c.type !== "button")
          .map((c) => (
            <Button
              key={c.id}
              variant="secondary"
              size="xs"
              onClick={() => insert(columnReference(labels.get(c.id)!))}
            >
              {labels.get(c.id)}
            </Button>
          ))}
      </div>
      <div
        role="group"
        aria-label="Sisipkan fungsi"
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
          Juga: + - * / % ^, perbandingan = != &lt; &gt;, serta dan, atau,
          bukan, benar, salah, kosong.
        </p>
      </div>
      <Actions onClose={onClose} disabled={!result.formula} onClick={submit}>
        Simpan
      </Actions>
    </>
  )
}

// ── Tombol ───────────────────────────────────────────────────────────────────

function ButtonForm(props: Props) {
  const { databaseId, column, onClose } = props
  const columns = useOwnColumns(databaseId)
  const save = useSave(props)
  const [assignments, setAssignments] = useState(column?.button ?? [])
  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Tombol</DialogTitle>
        <DialogDescription>
          Saat ditekan, tombol mengisi kolom lain di barisnya. Tulisan di
          tombolnya mengikuti nama kolomnya.
        </DialogDescription>
      </div>
      <AssignmentList
        columns={columns}
        assignments={assignments}
        onChange={setAssignments}
      />
      <Actions
        onClose={onClose}
        disabled={assignments.length === 0}
        onClick={() => save("Tombol", { type: "button", button: assignments })}
      >
        Simpan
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
