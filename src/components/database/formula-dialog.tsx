import { useMemo, useState } from "react"
import { SquareFunctionIcon, XIcon } from "lucide-react"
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
import {
  BUTTON_ROW,
  formatValue,
  valueType,
  type Column,
  type Values,
} from "@/lib/table"
import {
  resultText,
  type ButtonPlace,
  type FormulaSpot,
  type Reader,
  type Tables,
} from "@/lib/tables"
import { cn } from "@/lib/utils"
import { FormulaEditor } from "./formula-editor"
import { useFormulaDraft } from "./use-formula-draft"

/** Tempat sebuah rumus berdiri, untuk penulisnya. */
export type FormulaPlace = FormulaSpot & {
  /** Isi kontrol di halaman tombolnya sekarang. */
  controls?: Values
  /** Kapan dihitung dan apa yang bisa dibaca, untuk penulisnya. */
  hint: string
}

/** Yang diharapkan dari hasilnya: benar atau salah, tulisan, atau isi kolom. */
type Expected = "condition" | "text" | Column

const NO_COLUMNS: Column[] = []

/** Kolom yang bisa disebut tanpa nama tabel. */
function usePlaceColumns({ table, button }: FormulaPlace): Column[] {
  const configs = useDatabases().data
  return useMemo(() => {
    const columnsOf = (id?: string) =>
      configs?.find((d) => d.id === id)?.columns ?? NO_COLUMNS
    const onPage = Array.isArray(button)
    const outside = onPage ? button : columnsOf(button)
    if (table === undefined) return outside
    const from = onPage ? "Button page" : "Button row"
    return [
      ...columnsOf(table),
      ...outside.map((c) => ({
        ...c,
        id: BUTTON_ROW + c.id,
        name: `${from}.${c.name || "Untitled"}`,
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
  place: FormulaPlace,
  expected: Expected,
  source: string
): string | undefined {
  const { formula, error } = tables.placed(place, source)
  if (!formula) return error
  const { type } = formula
  if (expected === "condition") {
    return type === "checkbox"
      ? undefined
      : `A condition needs to be true or false, such as [Price] > 10. This is ${KINDS[type]}.`
  }
  if (expected === "text" || acceptsResult(expected, type)) return undefined
  const wanted = valueType(expected)
  return `“${expected.name || "Untitled"}” needs ${
    wanted in KINDS ? KINDS[wanted as keyof typeof KINDS] : "text"
  }. This is ${KINDS[type]}.`
}

/** Tempat tombolnya ditekan, untuk contoh hasilnya. */
function pressedPlace(
  tables: Tables,
  { button, controls = {} }: FormulaPlace
): ButtonPlace | undefined {
  if (Array.isArray(button)) return { controls: button, values: controls }
  if (button === undefined) return undefined
  const page = tables.rowPages(button)[0]
  return page && { table: button, page }
}

/** Contoh hasilnya di baris pertama, atau banyaknya baris yang cocok. */
function preview(
  tables: Tables,
  reader: Reader,
  spot: FormulaPlace,
  expected: Expected,
  source: string
): string {
  const { table } = spot
  const { formula } = tables.placed(spot, source)
  const pages = table === undefined ? [] : tables.rowPages(table)
  const [first] = pages
  const pressed = pressedPlace(tables, spot)
  if (!formula || (table === undefined ? !pressed : !first)) return ""
  if (spot.button !== undefined && !pressed) return ""
  if (expected === "condition" && table !== undefined) {
    const test = formulaTester(tables, reader, table, pressed)(source)!
    const matching = pages.filter((page) => test({ page, values: {} })).length
    const when =
      pressed && "page" in pressed
        ? ` when pressed in “${title(pressed.page)}”`
        : ""
    return `Matches ${matching} of ${pages.length} rows${when}.`
  }
  const value =
    table === undefined
      ? reader.evaluate(pressed!, formula)
      : reader.evaluate({ table, page: first }, formula, pressed)
  const where = table === undefined ? "Result" : `For “${title(first)}”`
  if (expected === "condition") return `Now: ${value === true}`
  if (expected === "text") {
    return `${where}: ${resultText(formula, value) || "empty"}`
  }
  const result = resultValue(expected, value, formula.type, formula.format)
  if (result === undefined) {
    return `${where}: no option is called “${resultText(formula, value)}”.`
  }
  const text =
    typeof result === "boolean"
      ? result
        ? "checked"
        : "unchecked"
      : formatValue(expected, result)
  return `${where}: ${text || "empty"}`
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
  const { needs } = tables.placed(place, formula ?? "")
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
            : expected === "text"
              ? "Formula"
              : `Formula for ${expected.name || "Untitled"}`}
        </DialogTitle>
        <DialogDescription>{place.hint}</DialogDescription>
      </div>
      <FormulaEditor
        draft={draft}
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

/** Rumus yang boleh kosong. */
export function OptionalFormula({
  label,
  source,
  onChange,
  ...props
}: {
  label: string
  place: FormulaPlace
  expected: Expected
  source?: string
  onChange: (source?: string) => void
}) {
  const [writing, setWriting] = useState(false)
  return (
    <div className="flex items-center gap-1.5">
      {source ? (
        <>
          <FormulaField
            label={label}
            source={source}
            onChange={onChange}
            {...props}
          />
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${label.toLowerCase()}`}
            onClick={() => onChange(undefined)}
          >
            <XIcon />
          </Button>
        </>
      ) : (
        <Button
          variant="outline"
          size="sm"
          aria-label={label}
          onClick={() => setWriting(true)}
        >
          <SquareFunctionIcon /> Write a formula
        </Button>
      )}
      <FormulaDialog
        open={writing}
        onClose={() => setWriting(false)}
        onSave={onChange}
        {...props}
      />
    </div>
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
