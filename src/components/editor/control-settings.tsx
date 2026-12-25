import { useMemo, useState } from "react"
import { PlusIcon, RotateCcwIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { OptionalFormula } from "@/components/database/formula-dialog"
import { LiveInput } from "@/components/live-input"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select"
import { errorMessage } from "@/lib/baseforge"
import { resetControl } from "@/lib/buttons"
import {
  CONTROL_KINDS,
  SCALE_SIZES,
  canFill,
  controlName,
  controlPlace,
  controlTargets,
  fillableControl,
  targetOperators,
  writeTargets,
  type Control,
  type ControlKind,
  type ControlTarget,
} from "@/lib/controls"
import { useTables } from "@/lib/databases"
import { valueType, type Column, type Operator } from "@/lib/table"
import type { Tables } from "@/lib/tables"
import { ControlField } from "./control-field"
import { controlsOf, setControl, tablesOn, useControls } from "./use-controls"

type Props = {
  control: Control
  editor: unknown
  onChange: (change: Partial<Control>) => void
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

const Section = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <div role="group" aria-label={label} className="flex flex-col gap-1.5">
    <span className="text-muted-foreground">{label}</span>
    {children}
  </div>
)

const Check = ({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) => (
  <label className="flex items-center gap-2 text-xs">
    <Checkbox checked={checked} onCheckedChange={onChange} />
    {label}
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

const hasOptions = (column: Column) =>
  !column.error &&
  column.type !== "relation" &&
  ["select", "multi"].includes(valueType(column))

/** Tabel-tabel dengan kolomnya yang cocok, untuk daftar pilihan. */
const columnGroups = (
  tables: Tables,
  ids: string[],
  fits: (column: Column) => boolean
) =>
  ids.flatMap((table) => {
    const columns = tables.columns(table).filter(fits)
    return columns.length > 0
      ? [{ table, title: tables.title(table), columns }]
      : []
  })

const ColumnOptions = ({
  groups,
}: {
  groups: ReturnType<typeof columnGroups>
}) =>
  groups.map(({ table, title, columns }) => (
    <NativeSelectOptGroup key={table} label={title}>
      {columns.map((column) => (
        <NativeSelectOption key={column.id} value={`${table}/${column.id}`}>
          {column.name || "Untitled"}
        </NativeSelectOption>
      ))}
    </NativeSelectOptGroup>
  ))

const Missing = ({ value }: { value: string }) => (
  <NativeSelectOption value={value}>Deleted column</NativeSelectOption>
)

/** Pilihan satu per baris. Enter menambah, dan tempelan dipecah per baris. */
function OwnOptions({ control, onChange }: Omit<Props, "editor">) {
  const [rows, setRows] = useState(() => {
    const given = control.options.split("\n").filter(Boolean)
    return (given.length > 0 ? given : [""]).map((text) => ({
      id: crypto.randomUUID(),
      text,
    }))
  })
  const [focus, setFocus] = useState("")
  const save = (next: typeof rows, extra: Partial<Control> = {}) => {
    setRows(next)
    onChange({ options: next.map(({ text }) => text).join("\n"), ...extra })
  }
  const insert = (index: number, texts: string[]) => {
    const added = texts.map((text) => ({ id: crypto.randomUUID(), text }))
    setFocus(added.at(-1)!.id)
    save(rows.toSpliced(index, 0, ...added))
  }
  const move = (index: number, by: number) => {
    const to = index + by
    if (to < 0 || to >= rows.length) return
    save(rows.toSpliced(index, 1).toSpliced(to, 0, rows[index]))
  }
  /** Pilihan yang sedang dipakai ikut berganti nama. */
  const rename = (index: number, text: string) => {
    const before = rows[index].text.trim()
    const swap = (value: string) =>
      value
        .split("\n")
        .map((one) => (one === before ? text.trim() : one))
        .join("\n")
    const same = rows.some((r, i) => i !== index && r.text.trim() === before)
    save(
      rows.with(index, { ...rows[index], text }),
      before && text.trim() && !same
        ? { value: swap(control.value), initial: swap(control.initial) }
        : {}
    )
  }
  return (
    <>
      {rows.map(({ id, text }, index) => (
        <div key={id} className="flex items-center gap-1">
          <Input
            aria-label={`Option ${index + 1}`}
            placeholder="Option"
            title="Alt+Up or Alt+Down moves it"
            maxLength={200}
            autoFocus={id === focus}
            className="h-7"
            value={text}
            onChange={(event) => rename(index, event.target.value)}
            onPaste={(event) => {
              const pasted = event.clipboardData
                .getData("text")
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
              if (pasted.length < 2) return
              event.preventDefault()
              if (text) insert(index + 1, pasted)
              else {
                const added = pasted.map((text) => ({
                  id: crypto.randomUUID(),
                  text,
                }))
                save(rows.toSpliced(index, 1, ...added))
              }
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === "Enter") {
                event.preventDefault()
                insert(index + 1, [""])
              } else if (event.altKey && event.key === "ArrowUp") {
                event.preventDefault()
                move(index, -1)
              } else if (event.altKey && event.key === "ArrowDown") {
                event.preventDefault()
                move(index, 1)
              }
            }}
          />
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove option ${index + 1}`}
            onClick={() => save(rows.toSpliced(index, 1))}
          >
            <XIcon />
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => insert(rows.length, [""])}
      >
        <PlusIcon /> Add option
      </Button>
    </>
  )
}

function OptionSettings({ control, onChange }: Omit<Props, "editor">) {
  const tables = useTables()
  const { source } = control
  const groups = columnGroups(tables, tables.available(), hasOptions)
  const known = groups.some(({ table, columns }) =>
    columns.some((c) => `${table}/${c.id}` === source)
  )
  return (
    <Section label="Options">
      {(groups.length > 0 || source) && (
        <NativeSelect
          size="sm"
          aria-label="Options from"
          className="w-full"
          value={source}
          onChange={(event) => onChange({ source: event.target.value })}
        >
          <NativeSelectOption value="">Your own list</NativeSelectOption>
          {source && !known && <Missing value={source} />}
          <ColumnOptions groups={groups} />
        </NativeSelect>
      )}
      {!source && <OwnOptions control={control} onChange={onChange} />}
    </Section>
  )
}

/** Kolom di tabel-tabel halaman ini yang disaring kontrolnya. */
function FilterSettings({ control, editor, onChange }: Props) {
  const tables = useTables()
  const { kind, table } = control
  const targets = controlTargets(control)
  const available = tables.available()
  const shown = tablesOn(editor).filter((id) => available.includes(id))
  const groups = columnGroups(
    tables,
    shown,
    (column) => targetOperators({ kind, table }, column).length > 0
  )
  const find = (table: string, id: string) =>
    groups
      .find((group) => group.table === table)
      ?.columns.find((c) => c.id === id || c.was?.includes(id))
  const save = (next: ControlTarget[], extra: Partial<Control> = {}) =>
    onChange({ targets: writeTargets(next), ...extra })
  /** Kontrol yang belum punya pilihan mengikuti kolom yang disaringnya. */
  const choosing = kind === "select" || kind === "multi"
  const point = (index: number, reference: string) => {
    const [table, id] = reference.split("/")
    const column = find(table, id)
    if (!column) return
    const [[operator]] = targetOperators(control, column)
    const extra: Partial<Control> = {}
    if (kind === "relation" && !control.table) {
      extra.table = column.relation!.table
    }
    // Juga bila pilihannya masih mengikuti kolom yang baru saja diganti.
    const before = targets[index]
    const following = control.source
      ? before && control.source === `${before.table}/${before.column}`
      : !control.options.trim()
    if (choosing && following && hasOptions(column)) {
      extra.source = reference
      if (control.source && control.source !== reference) {
        extra.value = ""
        extra.initial = ""
      }
    }
    save(
      targets.toSpliced(index, 1, { table, column: column.id, operator }),
      extra
    )
  }
  const free = groups
    .flatMap(({ table, columns }) =>
      columns.map((column) => ({ id: `${table}/${column.id}`, column }))
    )
    .filter(({ id }) => !targets.some((t) => `${t.table}/${t.column}` === id))
  // Kolom pilihan lebih mungkin dimaksud daripada kolom tulisan.
  const unused = (
    (choosing && free.find(({ column }) => hasOptions(column))) ||
    free[0]
  )?.id
  if (kind === "time") return null
  return (
    <Section label="Filter tables on this page">
      {targets.map((target, index) => {
        const column = find(target.table, target.column)
        const reference = `${target.table}/${column?.id ?? target.column}`
        const operators = column ? targetOperators(control, column) : []
        return (
          <div
            key={index}
            role="group"
            aria-label={`Table filter ${index + 1}`}
            className="flex items-center gap-1"
          >
            <NativeSelect
              size="sm"
              aria-label="Filtered column"
              title={column && `${tables.title(target.table)} · ${column.name}`}
              className="min-w-0 flex-1"
              value={reference}
              onChange={(event) => point(index, event.target.value)}
            >
              {!column && (
                <NativeSelectOption value={reference}>
                  Not on this page
                </NativeSelectOption>
              )}
              <ColumnOptions groups={groups} />
            </NativeSelect>
            {operators.length > 1 && (
              <NativeSelect
                size="sm"
                aria-label="Comparison"
                className="max-w-28 shrink-0"
                value={target.operator}
                onChange={(event) =>
                  save(
                    targets.with(index, {
                      ...target,
                      operator: event.target.value as Operator,
                    })
                  )
                }
              >
                {operators.map(([operator, label]) => (
                  <NativeSelectOption key={operator} value={operator}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove table filter ${index + 1}`}
              onClick={() => save(targets.toSpliced(index, 1))}
            >
              <XIcon />
            </Button>
          </div>
        )
      })}
      {unused ? (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => point(targets.length, unused)}
        >
          <PlusIcon /> Filter a table
        </Button>
      ) : (
        targets.length === 0 && (
          <p className="text-muted-foreground">
            {shown.length === 0
              ? "Add a table to this page to filter it."
              : `No column in the tables on this page fits a ${CONTROL_KINDS[kind].toLowerCase()} control.`}
          </p>
        )
      )}
    </Section>
  )
}

function StartingValue({ control, editor, onChange }: Props) {
  const controls = useControls(editor)
  const place = useMemo(() => {
    const { controls: columns, values } = controlPlace(controls)
    return {
      button: columns,
      controls: values,
      hint: "Calculated when the control is reset. Can read any table and the controls on this page, such as max([Table.Price]).",
    }
  }, [controls])
  const { formula, id } = control
  const reset = async () => {
    try {
      await resetControl(
        {
          buttons: () => [],
          controls: () => controlsOf(editor),
          setControl: (id, value) => setControl(editor, id, value),
        },
        id
      )
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }
  return (
    <Section label="Starting value">
      {!formula && (
        <span className="flex items-center gap-2">
          <ControlField
            control={{
              ...control,
              name: "Starting value",
              value: control.initial,
            }}
            disabled={false}
            onSet={(initial) => onChange({ initial })}
          />
        </span>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {canFill(control) && (
          <OptionalFormula
            label="Starting value formula"
            place={place}
            expected={fillableControl(control)}
            source={formula || undefined}
            onChange={(formula = "") => onChange({ formula })}
          />
        )}
        <Button variant="ghost" size="sm" onClick={() => void reset()}>
          <RotateCcwIcon /> Reset now
        </Button>
      </div>
    </Section>
  )
}

export function ControlSettings(props: Props) {
  const { control, onChange } = props
  const tables = useTables()
  const { kind, min, max, step } = control
  const changeKind = (kind: ControlKind) =>
    onChange({
      kind,
      // Skala dan penggeser punya batas yang sama sekali berbeda.
      ...(kind === "scale"
        ? { max: 5 }
        : control.kind === "scale" && { max: 100 }),
      targets: writeTargets(
        controlTargets(control).flatMap((target) => {
          const column = tables
            .columns(target.table)
            .find((c) => c.id === target.column)
          const operators = column
            ? targetOperators({ ...control, kind }, column)
            : []
          if (operators.length === 0) return []
          const kept = operators.some(([o]) => o === target.operator)
          return { ...target, ...(!kept && { operator: operators[0][0] }) }
        })
      ),
      formula: "",
    })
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
      <Check
        label="Show name"
        checked={!control.hideName}
        onChange={(shown) => onChange({ hideName: !shown })}
      />
      <Setting label="Type">
        <NativeSelect
          size="sm"
          className="w-full"
          value={kind}
          onChange={(event) => changeKind(event.target.value as ControlKind)}
        >
          {Object.entries(CONTROL_KINDS).map(([id, label]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Setting>
      {(kind === "select" || kind === "multi") && (
        <OptionSettings control={control} onChange={onChange} />
      )}
      {kind === "relation" && (
        <Setting label="Table">
          <NativeSelect
            size="sm"
            aria-label="Table"
            className="w-full"
            value={control.table}
            onChange={(event) =>
              onChange({
                table: event.target.value,
                value: "",
                initial: "",
                targets: "",
              })
            }
          >
            <NativeSelectOption value="">Choose a table…</NativeSelectOption>
            {tables.available().map((id) => (
              <NativeSelectOption key={id} value={id}>
                {tables.title(id)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Setting>
      )}
      {(kind === "slider" || kind === "progress") && (
        <>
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
          <Check
            label="Show number"
            checked={!control.hideNumber}
            onChange={(shown) => onChange({ hideNumber: !shown })}
          />
        </>
      )}
      {kind === "scale" && (
        <Setting label="Stars">
          <NativeSelect
            size="sm"
            value={String(max)}
            onChange={(event) => onChange({ max: Number(event.target.value) })}
          >
            {[...new Set([...SCALE_SIZES, max])].map((size) => (
              <NativeSelectOption key={size} value={String(size)}>
                {size}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Setting>
      )}
      <FilterSettings {...props} />
      <StartingValue key={kind} {...props} />
      <p className="text-xs text-muted-foreground">
        Formulas on this page can read it as [{controlName(control)}].
      </p>
    </div>
  )
}
