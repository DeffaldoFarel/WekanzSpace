import { useEffect, useState } from "react"
import { createReactInlineContentSpec } from "@blocknote/react"
import { DateCell } from "@/components/database/date-cell"
import { LiveInput } from "@/components/live-input"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import { formatRange } from "@/lib/calendar"
import {
  CONTROL,
  CONTROL_KINDS,
  controlName,
  controlOptions,
  controlText,
  controlValue,
  readControl,
  type Control,
  type ControlKind,
} from "@/lib/controls"
import { formatNumber } from "@/lib/number-format"
import { useEditable } from "./use-editable"
import { forgetFresh, isFresh, uniqueControls } from "./use-controls"

type FieldProps = {
  control: Control
  onChange: (change: Partial<Control>) => void
}

/** Isian yang sesuai dengan jenis kontrolnya. */
function ControlField({
  control,
  disabled,
  onChange,
}: FieldProps & { disabled: boolean }) {
  const { kind } = control
  const name = controlName(control)
  const value = controlValue(control)
  const set = (value: string) => onChange({ value })
  switch (kind) {
    case "checkbox":
      return (
        <Checkbox
          aria-label={name}
          disabled={disabled}
          checked={value === true}
          onCheckedChange={(checked) => set(String(checked))}
        />
      )
    case "select":
      return (
        <NativeSelect
          size="sm"
          aria-label={name}
          disabled={disabled}
          value={String(value ?? "")}
          onChange={(event) => set(event.target.value)}
        >
          <NativeSelectOption value="">None</NativeSelectOption>
          {controlOptions(control).map((option) => (
            <NativeSelectOption key={option} value={option}>
              {option}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )
    case "date": {
      const text = value ? formatRange(String(value)) : ""
      if (disabled) return <span>{text || "No date"}</span>
      return (
        <DateCell
          name={name}
          text={text || "Pick a date"}
          value={value}
          className="control-date"
          onChange={(next) => set(typeof next === "string" ? next : "")}
        />
      )
    }
    case "slider":
      return (
        <>
          <input
            type="range"
            aria-label={name}
            disabled={disabled}
            min={control.min}
            max={Math.max(control.min, control.max)}
            step={control.step > 0 ? control.step : 1}
            value={Number(value)}
            onChange={(event) => set(event.target.value)}
          />
          <output>{formatNumber(Number(value))}</output>
        </>
      )
    default:
      return (
        <LiveInput
          aria-label={name}
          disabled={disabled}
          placeholder="Empty"
          maxLength={1000}
          value={control.value}
          {...(kind === "number" && { type: "number", step: "any" })}
          onType={set}
          className={kind === "number" ? "h-7 w-24" : "h-7 w-40"}
        />
      )
  }
}

const Setting = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <label className="flex flex-col gap-1 text-xs">
    <span className="text-muted-foreground">{label}</span>
    {children}
  </label>
)

/** Angka yang baru dipakai setelah lengkap, misalnya "-" menuju "-5". */
function NumberSetting({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  return (
    <Setting label={label}>
      <Input
        type="number"
        step="any"
        value={draft}
        onChange={(event) => {
          const { value } = event.target
          setDraft(value)
          if (value !== "" && Number.isFinite(Number(value))) {
            onChange(Number(value))
          }
        }}
        onBlur={() => setDraft(String(value))}
      />
    </Setting>
  )
}

function ControlSettings({ control, onChange }: FieldProps) {
  const { kind, min, max, step } = control
  return (
    <div className="flex flex-col gap-2.5">
      <Setting label="Name">
        <LiveInput
          autoFocus
          maxLength={100}
          placeholder={CONTROL_KINDS[kind]}
          value={control.name}
          onType={(name) => onChange({ name })}
          onFocus={(event) => event.target.select()}
        />
      </Setting>
      <Setting label="Type">
        <NativeSelect
          size="sm"
          className="w-full"
          value={kind}
          onChange={(event) =>
            onChange({ kind: event.target.value as ControlKind })
          }
        >
          {Object.entries(CONTROL_KINDS).map(([id, label]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Setting>
      {kind === "select" && (
        <Setting label="Options, one per line">
          <OptionsInput
            value={control.options}
            onType={(options) => onChange({ options })}
          />
        </Setting>
      )}
      {kind === "slider" && (
        <div className="grid grid-cols-3 gap-2">
          <NumberSetting
            label="From"
            value={min}
            onChange={(min) => onChange({ min })}
          />
          <NumberSetting
            label="To"
            value={max}
            onChange={(max) => onChange({ max })}
          />
          <NumberSetting
            label="Step"
            value={step}
            onChange={(step) => step > 0 && onChange({ step })}
          />
        </div>
      )}
      <div className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">
          Starting value, for buttons that reset it
        </span>
        <span className="flex items-center gap-2">
          <ControlField
            control={{
              ...control,
              name: "Starting value",
              value: control.initial,
            }}
            disabled={false}
            onChange={({ value }) => onChange({ initial: value })}
          />
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Formulas on this page can read it as [{controlName(control)}].
      </p>
    </div>
  )
}

function OptionsInput({
  value,
  onType,
}: {
  value: string
  onType: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  return (
    <Textarea
      rows={4}
      maxLength={2000}
      placeholder={"Small\nMedium\nLarge"}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value)
        onType(event.target.value)
      }}
    />
  )
}

function ControlView({
  control,
  editable,
  onChange,
}: FieldProps & { editable: boolean }) {
  const { id } = control
  const [open, setOpen] = useState(() => editable && isFresh(id))
  useEffect(() => void forgetFresh(id), [id])
  const name = controlName(control)
  return (
    <span contentEditable={false} className="inline-control">
      {editable ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            aria-label={`Edit control ${name}`}
            title="Edit control"
            className="control-name"
          >
            {name}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64">
            <ControlSettings control={control} onChange={onChange} />
          </PopoverContent>
        </Popover>
      ) : (
        <span className="control-name">{name}</span>
      )}
      <ControlField
        control={control}
        disabled={!editable}
        onChange={onChange}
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
      options: { default: "" },
      min: { default: 0 },
      max: { default: 100 },
      step: { default: 1 },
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
          editable={useEditable(editor)}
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
