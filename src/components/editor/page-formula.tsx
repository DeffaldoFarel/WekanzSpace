import { useEffect, useMemo, useRef, useState } from "react"
import { createReactInlineContentSpec } from "@blocknote/react"
import { FormatSettings } from "@/components/database/column-settings"
import { FormulaEditor } from "@/components/database/formula-editor"
import { useFormulaDraft } from "@/components/database/use-formula-draft"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { errorMessage } from "@/lib/baseforge"
import { FORMULA } from "@/lib/blocks"
import { today } from "@/lib/calendar"
import { controlColumn, type Control } from "@/lib/controls"
import {
  cachedDatabases,
  cachedValues,
  getTables,
  useDatabases,
  useReader,
  useTables,
} from "@/lib/databases"
import type { NumberFormat } from "@/lib/number-format"
import { formulaText, readFormat } from "@/lib/page-formulas"
import { cachedPages, usePages } from "@/lib/pages"
import type { Column } from "@/lib/table"
import { useEditable } from "./use-editable"
import {
  NEW_FORMULA,
  controlsOf,
  forgetFresh,
  isFresh,
  useControls,
} from "./use-controls"

type Result = { text?: string; type?: string; error?: string }

/** Kolom untuk tiap kontrol; sama selama hanya isinya yang berubah. */
function useControlColumns(controls: Control[]) {
  const shape = JSON.stringify(controls.map(controlColumn))
  return useMemo(() => JSON.parse(shape) as Column[], [shape])
}

/** Hasil `source` sekarang; tanpa `text` maupun `error` selama dimuat. */
function useResult(
  source: string,
  controls: Control[],
  format?: NumberFormat
): Result {
  const tables = useTables()
  const databases = useDatabases()
  const pages = usePages()
  const columns = useControlColumns(controls)
  const compiled = useMemo(
    () => tables.pageFormula(source, columns),
    [tables, source, columns]
  )
  const { reader, error } = useReader(tables, compiled.needs)
  if (!source) return {}
  if (!databases.data || !pages.data) return {}
  if (compiled.error) return { error: compiled.error }
  if (error && !reader) return { error: errorMessage(error) }
  if (!reader) return {}
  return {
    type: compiled.formula?.type,
    text: formulaText(compiled, reader, controls, format),
  }
}

function FormulaDialog({
  source,
  format: given,
  controls,
  onClose,
  onSave,
}: {
  source: string
  format?: NumberFormat
  controls: Control[]
  onClose: () => void
  onSave: (source: string, format?: NumberFormat) => void
}) {
  const [format, setFormat] = useState(given)
  const columns = useControlColumns(controls)
  const draft = useFormulaDraft(columns, source)
  const { formula } = draft
  const result = useResult(formula ?? "", controls, format)
  const error = draft.error ?? result.error
  const submit = () => {
    if (!formula || error) return
    onSave(formula, result.type === "number" ? format : undefined)
  }
  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Formula</DialogTitle>
        <DialogDescription>
          Calculate from controls on this page, such as [Quantity] * 2, or from
          any table, such as sum([Orders.Total]). The result updates by itself.
        </DialogDescription>
      </div>
      <FormulaEditor
        draft={draft}
        columns={columns}
        error={error}
        status={
          result.text === undefined
            ? undefined
            : `Result: ${result.text || "empty"}`
        }
        onSubmit={submit}
      />
      {result.type === "number" && (
        <div className="text-xs">
          <FormatSettings format={format} onChange={setFormat} />
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!formula || error !== undefined} onClick={submit}>
          Save
        </Button>
      </DialogFooter>
    </>
  )
}

function FormulaView({
  source,
  format,
  controls,
  editable,
  onSave,
}: {
  source: string
  format?: NumberFormat
  controls: Control[]
  editable: boolean
  onSave: (source: string, format?: NumberFormat) => void
}) {
  const [open, setOpen] = useState(
    () => editable && !source && isFresh(NEW_FORMULA)
  )
  const shownRef = useRef<HTMLSpanElement>(null)
  useEffect(() => void forgetFresh(NEW_FORMULA), [])
  const { text, error } = useResult(source, controls, format)
  const shown = !source
    ? "Formula"
    : error
      ? "Error"
      : text === undefined
        ? "…"
        : text || "empty"
  const props = {
    className: "inline-formula",
    title: error,
    "data-error": error ? "" : undefined,
    "data-empty": !source || text === "" ? "" : undefined,
  }
  if (!editable) {
    return (
      <span contentEditable={false} {...props}>
        {shown}
      </span>
    )
  }
  return (
    <span contentEditable={false}>
      {/* Bukan <button>: isinya tidak bisa berlanjut ke baris berikutnya. */}
      <span
        ref={shownRef}
        role="button"
        tabIndex={0}
        aria-label={source ? `Formula: ${shown}` : "New formula"}
        onClick={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return
          event.preventDefault()
          setOpen(true)
        }}
        {...props}
      >
        {shown}
      </span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          // Kecuali pengguna sudah berpindah selama dialognya memudar.
          finalFocus={() => {
            const at = document.activeElement
            const free =
              !at || at === document.body || at.closest("[role=dialog]")
            return free ? shownRef.current : false
          }}
          className="flex max-h-[90svh] flex-col gap-4 overflow-y-auto sm:max-w-lg"
        >
          <FormulaDialog
            source={source}
            format={format}
            controls={controls}
            onClose={() => setOpen(false)}
            onSave={(...next) => {
              setOpen(false)
              onSave(...next)
            }}
          />
        </DialogContent>
      </Dialog>
    </span>
  )
}

/** Hasil dari tabel yang sudah dimuat, untuk teks yang disalin ke luar. */
function copiedText(editor: unknown, source: string, format: string) {
  if (!source) return ""
  const controls = controlsOf(editor)
  const tables = getTables(cachedDatabases(), cachedPages())
  const compiled = tables.pageFormula(source, controls.map(controlColumn))
  const reader = tables.reader(cachedValues, today())
  return formulaText(compiled, reader, controls, readFormat(format))
}

/** Rumus di tengah tulisan. Ditekan untuk mengubahnya. */
export const pageFormula = createReactInlineContentSpec(
  {
    type: FORMULA,
    propSchema: {
      // Kontrol ditulis {ID}, kolom tabel {ID tabel/ID}.
      formula: { default: "" },
      format: { default: "" },
    },
    content: "none",
  },
  {
    render: function InlineFormula({
      inlineContent,
      updateInlineContent,
      editor,
    }) {
      const { formula, format } = inlineContent.props
      return (
        <FormulaView
          source={formula}
          format={readFormat(format)}
          controls={useControls(editor)}
          editable={useEditable(editor)}
          onSave={(source, next) =>
            updateInlineContent({
              type: FORMULA,
              props: {
                formula: source,
                format: next ? JSON.stringify(next) : "",
              },
            })
          }
        />
      )
    },
    toExternalHTML: ({ inlineContent, editor }) => {
      const { formula, format } = inlineContent.props
      return <span>{copiedText(editor, formula, format)}</span>
    },
  }
)
