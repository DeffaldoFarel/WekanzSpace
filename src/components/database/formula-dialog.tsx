import { useMemo, useState } from "react"
import { SquareFunctionIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { acceptsResult, resultValue } from "@/lib/automation"
import {
  formulaTester,
  useDatabases,
  useReader,
  useTables,
} from "@/lib/databases"
import { toEditable } from "@/lib/formula"
import { BUTTON_ROW, formatValue, valueType, type Column } from "@/lib/table"
import type { Reader, Tables } from "@/lib/tables"
import { cn } from "@/lib/utils"
import { FormulaEditor } from "./formula-editor"
import { useFormulaDraft } from "./use-formula-draft"

/** Baris tempat sebuah rumus berdiri. */
export type FormulaPlace = {
  table: string
  /** Tabel tombolnya, bila rumusnya berdiri di baris yang diubah tombol. */
  button?: string
  /** Kapan dihitung dan apa yang bisa dibaca, untuk penulisnya. */
  hint: string
}

/** Yang diharapkan dari hasilnya: benar atau salah, atau isi sebuah kolom. */
type Expected = "condition" | Column

const NO_COLUMNS: Column[] = []

/** Kolom yang bisa disebut tanpa nama tabel. */
function usePlaceColumns({ table, button }: FormulaPlace): Column[] {
  const configs = useDatabases().data
  return useMemo(() => {
    const columnsOf = (id?: string) =>
      configs?.find((d) => d.id === id)?.columns ?? NO_COLUMNS
    const own = columnsOf(table)
    if (button === undefined) return own
    return [
      ...own,
      ...columnsOf(button).map((c) => ({
        ...c,
        id: BUTTON_ROW + c.id,
        name: `Button row.${c.name || "Untitled"}`,
      })),
    ]
  }, [configs, table, button])
}

const KINDS = {
  number: "a number",
  text: "text",
  date: "a date",
  checkbox: "true or false",
}

/** Rumus yang sudah disimpan masih bisa dihitung dan cocok jenisnya? */
export function formulaProblem(
  tables: Tables,
  { table, button }: FormulaPlace,
  expected: Expected,
  source: string
): string | undefined {
  const { formula, error } = tables.expression(table, source, button)
  if (!formula) return error
  const { type } = formula
  if (expected === "condition") {
    return type === "checkbox"
      ? undefined
      : `A condition needs to be true or false, such as [Price] > 10. This is ${KINDS[type]}.`
  }
  if (acceptsResult(expected, type)) return undefined
  const wanted = valueType(expected)
  return `“${expected.name || "Untitled"}” needs ${
    wanted in KINDS ? KINDS[wanted as keyof typeof KINDS] : "text"
  }. This is ${KINDS[type]}.`
}

/** Contoh hasilnya di baris pertama, atau banyaknya baris yang cocok. */
function preview(
  tables: Tables,
  reader: Reader,
  { table, button }: FormulaPlace,
  expected: Expected,
  source: string
): string {
  const { formula } = tables.expression(table, source, button)
  const pages = tables.rowPages(table)
  const [first] = pages
  const pressed = button === undefined ? undefined : tables.rowPages(button)[0]
  if (!formula || !first || (button !== undefined && !pressed)) return ""
  const place = pressed && { table: button!, page: pressed }
  if (expected === "condition") {
    const test = formulaTester(tables, reader, table, place)(source)!
    const matching = pages.filter((page) => test({ page, values: {} })).length
    const when = pressed ? ` when pressed in “${title(pressed)}”` : ""
    return `Matches ${matching} of ${pages.length} rows${when}.`
  }
  const value = reader.evaluate({ table, page: first }, formula, place)
  const result = resultValue(expected, value, formula.type, formula.format)
  if (result === undefined) {
    return `For “${title(first)}”: no option is called “${formatValue(
      { id: "", name: "", type: formula.type, format: formula.format },
      value
    )}”.`
  }
  const text =
    typeof result === "boolean"
      ? result
        ? "checked"
        : "unchecked"
      : formatValue(expected, result)
  return `For “${title(first)}”: ${text || "empty"}`
}

const title = (page: { title: string | null }) => page.title || "Untitled"

export function FormulaDialog({
  open,
  onClose,
  ...props
}: FormProps & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[90svh] flex-col gap-4 overflow-y-auto sm:max-w-lg">
        {open && <FormulaForm onClose={onClose} {...props} />}
      </DialogContent>
    </Dialog>
  )
}

type FormProps = {
  place: FormulaPlace
  expected: Expected
  source?: string
  onClose: () => void
  onSave: (source: string) => void
}

function FormulaForm({ place, expected, source, onClose, onSave }: FormProps) {
  const tables = useTables()
  const columns = usePlaceColumns(place)
  const draft = useFormulaDraft(columns, source)
  const { formula } = draft
  const { needs } = tables.expression(place.table, formula ?? "", place.button)
  const { reader } = useReader(tables, needs)
  const error =
    draft.error ??
    (formula ? formulaProblem(tables, place, expected, formula) : undefined)
  const status =
    formula && !error && reader
      ? preview(tables, reader, place, expected, formula)
      : undefined
  const submit = () => {
    if (!formula || error) return
    onSave(formula)
    onClose()
  }
  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>
          {expected === "condition"
            ? "Formula condition"
            : `Formula for ${expected.name || "Untitled"}`}
        </DialogTitle>
        <DialogDescription>{place.hint}</DialogDescription>
      </div>
      <FormulaEditor
        draft={draft}
        columns={columns}
        databaseId={place.table}
        error={error}
        status={status}
        onSubmit={submit}
      />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!formula || error !== undefined} onClick={submit}>
          Save formula
        </Button>
      </DialogFooter>
    </>
  )
}

/** Rumus yang tersimpan, satu baris; menekannya membuka editornya. */
export function FormulaField({
  label,
  place,
  expected,
  source,
  onChange,
}: {
  label: string
  place: FormulaPlace
  expected: Expected
  source: string
  onChange: (source: string) => void
}) {
  const [open, setOpen] = useState(false)
  const tables = useTables()
  const columns = usePlaceColumns(place)
  const { labels } = useFormulaDraft(columns)
  const text = toEditable(source, labels)
  const problem = formulaProblem(tables, place, expected, source)
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={label}
        aria-invalid={problem !== undefined}
        title={problem ?? text}
        className={cn(
          "min-w-0 flex-1 justify-start font-mono font-normal",
          problem && "text-destructive"
        )}
        onClick={() => setOpen(true)}
      >
        <SquareFunctionIcon />
        <span className="truncate">{text}</span>
      </Button>
      <FormulaDialog
        open={open}
        place={place}
        expected={expected}
        source={source}
        onClose={() => setOpen(false)}
        onSave={onChange}
      />
    </>
  )
}
