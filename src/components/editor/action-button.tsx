import { useMemo, useState } from "react"
import { createReactBlockSpec } from "@blocknote/react"
import { MousePointerClickIcon, SettingsIcon } from "lucide-react"
import { ButtonForm } from "@/components/database/button-form"
import { RunButton } from "@/components/database/run-button"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { BUTTON } from "@/lib/blocks"
import {
  isStepReady,
  pageButtonProps,
  readPageButton,
  type PageButton,
} from "@/lib/button-steps"
import { controlPlace } from "@/lib/controls"
import { useDatabases, useReader, useTables } from "@/lib/databases"
import { usePages } from "@/lib/pages"
import { useCurrentPage } from "@/lib/row-panel"
import type { ButtonLook } from "@/lib/table"
import { resultText } from "@/lib/tables"
import { controlsOf, setControl, useControls } from "./use-controls"
import { island } from "./island"
import { useEditable } from "./use-editable"

/** Tulisan dan keadaan tombolnya menurut rumusnya sekarang. */
function useButtonState({ label, disabled }: ButtonLook, editor: unknown) {
  const tables = useTables()
  const databases = useDatabases().data
  const pages = usePages().data
  const loaded = databases !== undefined && pages !== undefined
  const controls = useControls(editor)
  const place = useMemo(() => controlPlace(controls), [controls])
  const { labelled, off, needs } = useMemo(() => {
    const labelled = label ? tables.pageFormula(label, place.controls) : null
    const off = disabled ? tables.pageFormula(disabled, place.controls) : null
    return {
      labelled,
      off,
      needs: [...new Set([...(labelled?.needs ?? []), ...(off?.needs ?? [])])],
    }
  }, [tables, label, disabled, place])
  const { reader } = useReader(tables, needs)
  if ((!labelled && !off) || !loaded) return { disabled: Boolean(off) }
  const problem =
    off?.error ??
    (off?.formula && off.formula.type !== "checkbox"
      ? "“Disable if” needs to be true or false."
      : undefined)
  if (problem) return { problem }
  return {
    label:
      reader && labelled?.formula
        ? resultText(labelled.formula, reader.evaluate(place, labelled.formula))
        : undefined,
    // Selama belum diketahui, tombolnya belum boleh ditekan.
    disabled: off?.formula
      ? !reader || reader.evaluate(place, off.formula) === true
      : false,
  }
}

type Block = { id: string; type: string; props: unknown }
/** Semua tombol di halaman ini, juga yang di dalam kolom dan tab. */
function buttonsOf(editor: unknown) {
  const found: { id: string; button: PageButton }[] = []
  const source = editor as {
    forEachBlock: (visit: (block: Block) => boolean) => void
  }
  source.forEachBlock(({ id, type, props }) => {
    if (type === BUTTON) found.push({ id, button: readPageButton(props) })
    return true
  })
  return found
}

function ActionButton({
  id,
  button,
  editor,
  onChange,
}: {
  id: string
  button: PageButton
  editor: unknown
  onChange: (button: PageButton) => void
}) {
  const editable = useEditable(editor)
  const { label, steps, look } = button
  const configured = label !== ""
  const [open, setOpen] = useState(editable && !configured)
  const state = useButtonState(look, editor)
  const ready = steps.every((step) => isStepReady(step, true))
  return (
    <div className="flex items-center gap-1">
      <RunButton
        id={id}
        place={() => ({
          buttons: () => buttonsOf(editor),
          controls: () => controlsOf(editor),
          setControl: (id, value) => setControl(editor, id, value),
        })}
        steps={steps}
        look={look}
        label={state.label || label || "New button"}
        icon={<MousePointerClickIcon />}
        disabled={!editable || state.disabled}
        problem={
          configured && !ready ? "This button isn’t set up yet." : state.problem
        }
        hint={editable ? "Right-click to edit" : undefined}
        onEdit={editable ? () => setOpen(true) : undefined}
        onPress={configured ? undefined : () => setOpen(true)}
      />
      {editable && (
        <>
          {/* Layar sentuh tidak selalu punya klik kanan. */}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit button ${label}`.trim()}
            title="Edit button"
            className="hidden pointer-coarse:inline-flex"
            onClick={() => setOpen(true)}
          >
            <SettingsIcon />
          </Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="flex max-h-[90svh] flex-col gap-4 overflow-y-auto sm:max-w-lg">
              <PageButtonForm
                id={id}
                button={button}
                editor={editor}
                onClose={() => setOpen(false)}
                onSave={(next) => {
                  setOpen(false)
                  onChange(next)
                }}
              />
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  )
}

function PageButtonForm({
  id,
  button,
  editor,
  onClose,
  onSave,
}: {
  id: string
  button: PageButton
  editor: unknown
  onClose: () => void
  onSave: (button: PageButton) => void
}) {
  const page = useCurrentPage()
  const controls = useControls(editor)
  // Selama pengaturannya terbuka, tombol lain tidak berubah.
  const [buttons] = useState(() =>
    buttonsOf(editor).filter((other) => other.id !== id && other.button.label)
  )
  const home = useMemo(
    () => ({ page, controls, buttons }),
    [page, controls, buttons]
  )
  return (
    <ButtonForm
      home={home}
      button={button}
      description="Runs its actions from top to bottom."
      onClose={onClose}
      onSave={({ label = "", steps, look }) => onSave({ label, steps, look })}
    />
  )
}

export const actionButton = createReactBlockSpec(
  {
    type: BUTTON,
    propSchema: {
      label: { default: "" },
      /** JSON; lihat button-steps.ts. */
      steps: { default: "" },
      look: { default: "" },
      // Tombol lama, yang hanya membuat satu halaman atau satu baris.
      action: { default: "page", values: ["page", "row"] },
      source: { default: "" },
      target: { default: "" },
    },
    content: "none",
  },
  {
    // Ketikan di pengaturannya bukan urusan editor.
    meta: { selectable: false },
    render: function Button({ block, editor }) {
      const { props } = block
      const button = useMemo(() => readPageButton(props), [props])
      return (
        <div {...island} className="action-button py-1 outline-none">
          <ActionButton
            id={block.id}
            button={button}
            editor={editor}
            onChange={(next) =>
              editor.updateBlock(block, { props: pageButtonProps(next) })
            }
          />
        </div>
      )
    },
    toExternalHTML: () => null,
  }
)
