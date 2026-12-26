import { useEffect, useRef, useState } from "react"
import { createReactInlineContentSpec } from "@blocknote/react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  CONTROL,
  controlName,
  controlText,
  readControl,
  type Control,
} from "@/lib/controls"
import { ControlField } from "./control-field"
import { ControlSettings } from "./control-settings"
import { useEditable, useUsable } from "./use-editable"
import { forgetFresh, isFresh, uniqueControls } from "./use-controls"

function ControlView({
  control,
  editor,
  onChange,
}: {
  control: Control
  editor: unknown
  onChange: (change: Partial<Control>) => void
}) {
  const editable = useEditable(editor)
  const usable = useUsable(editor)
  const { id, hideName } = control
  // Namanya langsung diketik hanya untuk kontrol yang baru disisipkan.
  const [isNew, setIsNew] = useState(() => editable && isFresh(id))
  const [open, setOpen] = useState(isNew)
  const box = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => void forgetFresh(id), [id])
  const name = controlName(control)
  return (
    <span
      ref={box}
      contentEditable={false}
      className="inline-control"
      data-tip={hideName ? name : undefined}
      onContextMenu={(event) => {
        // Menu tempel di kotak isian tetap milik browser, dan klik kanan di
        // dalam pengaturannya sendiri bukan untuk kontrolnya.
        const target = event.target as Element
        if (!editable || !event.currentTarget.contains(target)) return
        if (target.matches("input:not([type=range])")) return
        event.preventDefault()
        event.stopPropagation()
        setOpen(true)
      }}
    >
      {editable ? (
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next)
            if (!next) setIsNew(false)
          }}
        >
          <PopoverTrigger
            aria-label={`Edit control ${name}`}
            data-tip="Edit control"
            className="control-name"
            data-hidden={hideName ? "" : undefined}
          >
            {name}
          </PopoverTrigger>
          <PopoverContent
            ref={panel}
            initialFocus={isNew ? undefined : panel}
            align="start"
            anchor={box}
            className="max-h-(--available-height) w-72 overflow-y-auto"
          >
            <ControlSettings
              control={control}
              editor={editor}
              isNew={isNew}
              onChange={onChange}
            />
          </PopoverContent>
        </Popover>
      ) : (
        !hideName && <span className="control-name">{name}</span>
      )}
      <ControlField
        control={control}
        disabled={!usable}
        onSet={(value) => onChange({ value })}
      />
    </span>
  )
}

const spec = createReactInlineContentSpec(
  {
    type: CONTROL,
    propSchema: {
      id: { default: "" },
      name: { default: "" },
      kind: { default: "number" },
      value: { default: "" },
      initial: { default: "" },
      formula: { default: "" },
      options: { default: "" },
      source: { default: "" },
      table: { default: "" },
      targets: { default: "" },
      min: { default: 0 },
      max: { default: 100 },
      step: { default: 1 },
      hideName: { default: false },
      hideNumber: { default: false },
    },
    content: "none",
  },
  {
    render: function InlineControl({
      inlineContent,
      updateInlineContent,
      editor,
    }) {
      const control = readControl(inlineContent.props)
      return (
        <ControlView
          control={control}
          editor={editor}
          onChange={(change) =>
            updateInlineContent({
              type: CONTROL,
              props: { ...control, ...change },
            })
          }
        />
      )
    },
    toExternalHTML: ({ inlineContent }) => (
      <span>{controlText(readControl(inlineContent.props))}</span>
    ),
  }
)

export const inlineControl = { ...spec, extensions: [uniqueControls] }
