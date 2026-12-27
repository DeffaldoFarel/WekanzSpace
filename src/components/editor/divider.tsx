import { useEffect, useState } from "react"
import { createDividerBlockSpec } from "@blocknote/core"
import { useEditorChange, useEditorSelectionChange } from "@blocknote/react"
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover"
import { DIVIDER, DIVIDER_STYLES, type DividerStyle } from "@/lib/blocks"
import { cn } from "@/lib/utils"
import type { Editor } from "./schema"
import { useEditable } from "./use-editable"

const base = createDividerBlockSpec()

/** Garis bawaan editor, dengan jenis yang digambar di index.css. */
export const divider = {
  ...base,
  config: {
    ...base.config,
    propSchema: {
      line: {
        default: "thin" as DividerStyle,
        values: Object.keys(DIVIDER_STYLES) as DividerStyle[],
      },
    },
  },
}

/** Contoh garisnya, untuk menu. */
export const DividerSample = ({
  line,
  className,
}: {
  line: DividerStyle
  className?: string
}) => (
  <span
    aria-hidden
    data-line={line}
    className={cn("divider-sample", className)}
  >
    <span />
  </span>
)

export const setDividerStyle = (
  editor: Editor,
  id: string,
  line: DividerStyle
) => editor.updateBlock(id, { type: DIVIDER, props: { line } })

type Shown = { id: string; line: DividerStyle; element: Element }

/** Pilihan jenis garis, yang muncul saat garisnya diklik. */
export function DividerMenu({ editor }: { editor: Editor }) {
  const editable = useEditable(editor)
  const [shown, setShown] = useState<Shown>()

  /** Elemennya dibuat ulang tiap kali jenisnya berubah. */
  const show = (id: string | undefined) => {
    const block = id ? editor.getBlock(id) : undefined
    const element = editor.domElement?.querySelector(
      `[data-id="${id}"] [data-content-type="${DIVIDER}"]`
    )
    setShown(
      block?.type === DIVIDER && element
        ? { id: block.id, line: block.props.line, element }
        : undefined
    )
  }

  useEffect(() => {
    const listen = (event: Event) => {
      if (!(event.target instanceof Element)) return
      const id = event.target
        .closest(`[data-content-type="${DIVIDER}"]`)
        ?.closest("[data-id]")
        ?.getAttribute("data-id")
      if (!id || !editor.isEditable) return
      // Kliknya bisa menaruh kursor di baris sebelahnya.
      editor.setTextCursorPosition(id)
      editor.focus()
      show(id)
    }
    const element = editor.domElement
    element?.addEventListener("click", listen)
    return () => element?.removeEventListener("click", listen)
  })
  useEditorChange(() => shown && show(shown.id), editor)
  useEditorSelectionChange(() => {
    if (shown && editor.getTextCursorPosition().block.id !== shown.id) {
      setShown(undefined)
    }
  }, editor)

  return (
    <Popover
      open={editable && shown !== undefined}
      onOpenChange={(open) => !open && setShown(undefined)}
    >
      {/* Fokusnya tetap di editor, supaya Backspace menghapus garisnya. */}
      <PopoverContent
        side="top"
        anchor={shown?.element}
        initialFocus={false}
        finalFocus={false}
        className="w-auto gap-1.5 p-2"
      >
        <PopoverTitle className="px-1 text-xs font-normal text-muted-foreground">
          Divider style
        </PopoverTitle>
        <div role="group" aria-label="Divider style" className="flex">
          {Object.entries(DIVIDER_STYLES).map(([line, label]) => (
            <button
              key={line}
              type="button"
              aria-label={label}
              data-tip={label}
              aria-pressed={shown?.line === line}
              className="flex h-8 w-11 items-center justify-center outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring aria-pressed:bg-muted"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() =>
                shown && setDividerStyle(editor, shown.id, line as DividerStyle)
              }
            >
              <DividerSample line={line as DividerStyle} className="w-7" />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
