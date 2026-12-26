import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react"
import { createExtension } from "@blocknote/core"
import { createReactInlineContentSpec } from "@blocknote/react"
import { FormatSettings } from "@/components/database/column-settings"
import { FormulaEditor } from "@/components/database/formula-editor"
import { useFormulaDraft } from "@/components/database/use-formula-draft"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover"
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
import { backToText } from "./back-to-text"
import { useEditable } from "./use-editable"
import {
  NEW_FORMULA,
  controlsOf,
  forgetFresh,
  isFresh,
  openNext,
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

/** Menutup editornya saat pengguna menekan di luar; false bila belum bisa. */
type Leave = { leave: () => boolean }

function FormulaForm({
  source,
  format: given,
  controls,
  ref,
  onCancel,
  onSave,
}: {
  source: string
  format?: NumberFormat
  controls: Control[]
  ref: React.Ref<Leave>
  onCancel: () => void
  onSave: (source: string, format?: NumberFormat) => void
}) {
  const [format, setFormat] = useState(given)
  const columns = useControlColumns(controls)
  const draft = useFormulaDraft(columns, source)
  const { formula } = draft
  const result = useResult(formula ?? "", controls, format)
  const error = draft.error ?? result.error
  const submit = () => {
    if (!formula || error) return false
    onSave(formula, result.type === "number" ? format : undefined)
    return true
  }
  // Yang sudah ditulis tidak hilang karena salah tekan.
  useImperativeHandle(ref, () => ({
    leave: () => {
      if (!draft.text.trim() || (!draft.changed && format === given)) {
        onCancel()
        return true
      }
      draft.judge()
      return submit()
    },
  }))
  return (
    <>
      <PopoverTitle>Formula</PopoverTitle>
      <FormulaEditor
        compact
        draft={draft}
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
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!formula || error !== undefined}
          onClick={submit}
        >
          Save
        </Button>
      </div>
    </>
  )
}

function FormulaView({
  source,
  format,
  controls,
  editor,
  onSave,
}: {
  source: string
  format?: NumberFormat
  controls: Control[]
  editor: unknown
  onSave: (source: string, format?: NumberFormat) => void
}) {
  const editable = useEditable(editor)
  const [fresh] = useState(() => editable && !source && isFresh(NEW_FORMULA))
  const [open, setOpen] = useState(fresh)
  const shownRef = useRef<HTMLSpanElement>(null)
  const formRef = useRef<Leave>(null)
  /** Menekan di luar membawa kursornya sendiri. */
  const pressedOutside = useRef(false)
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
    "data-error": error ? "" : undefined,
    "data-empty": !source || text === "" ? "" : undefined,
  }
  if (!editable) {
    return (
      <span contentEditable={false} data-tip={error} {...props}>
        {shown}
      </span>
    )
  }
  const close = (save?: () => void) => {
    setOpen(false)
    const back = backToText(editor, shownRef.current!, {
      isNew: !source,
      // Yang batal ditulis tidak meninggalkan rumus kosong.
      remove: !save && fresh && !source,
      focus: !pressedOutside.current,
    })
    save?.()
    back()
  }
  return (
    <span contentEditable={false}>
      {/* Bukan <button>: isinya tidak bisa berlanjut ke baris berikutnya. */}
      <span
        ref={shownRef}
        role="button"
        tabIndex={0}
        aria-label={source ? `Formula: ${shown}` : "New formula"}
        aria-haspopup="dialog"
        data-tip={error ?? (source ? "Right-click to edit" : undefined)}
        aria-description={error ?? (source ? "Right-click to edit" : undefined)}
        // Klik kiri tidak memindahkan kursor dan tidak membuka apa pun, kecuali
        // dari pembaca layar, layar sentuh, atau di rumus yang masih kosong.
        onMouseDown={(event) => source && event.preventDefault()}
        onClick={({ detail, nativeEvent }) => {
          const touched = (nativeEvent as PointerEvent).pointerType === "touch"
          if (!source || detail === 0 || touched) setOpen(true)
        }}
        onContextMenu={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setOpen(true)
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return
          event.preventDefault()
          setOpen(true)
        }}
        {...props}
      >
        {shown}
      </span>
      <Popover
        open={open}
        onOpenChange={(_, details) => {
          if (details.reason === "escape-key") return close()
          if (details.reason === "outside-press") {
            pressedOutside.current = true
            const left = formRef.current?.leave()
            pressedOutside.current = false
            if (left) return
          }
          details.cancel()
        }}
      >
        <PopoverContent
          anchor={shownRef}
          align="start"
          finalFocus={false}
          className="max-h-(--available-height) w-[min(32rem,calc(100vw-2rem))] overflow-y-auto"
        >
          <FormulaForm
            ref={formRef}
            source={source}
            format={format}
            controls={controls}
            onCancel={() => close()}
            onSave={(...next) => close(() => onSave(...next))}
          />
        </PopoverContent>
      </Popover>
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

/** Mengetik "===" memulai rumus, seperti di Coda. */
const typedFormula = createExtension({
  key: "typed-formula",
  inputRules: [
    {
      find: /===$/,
      replace: () => {
        openNext(NEW_FORMULA)
        return [
          { type: FORMULA, props: { formula: "", format: "" } },
          { type: "text", text: " ", styles: {} },
        ]
      },
    },
  ],
})

const spec = createReactInlineContentSpec(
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
          editor={editor}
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

/** Rumus di tengah tulisan. Klik kanan untuk mengubahnya. */
export const pageFormula = { ...spec, extensions: [typedFormula] }
