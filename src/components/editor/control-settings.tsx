import { useMemo, useState } from "react"
import { ChevronRightIcon, PlusIcon, RotateCcwIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { OptionalFormula } from "@/components/database/formula-dialog"
import { LiveInput } from "@/components/live-input"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Option, OptionGroup, Select } from "@/components/select"
import { errorMessage } from "@/lib/baseforge"
import { resetControl } from "@/lib/buttons"
import {
  CONTROL_KINDS,
  SCALE_SIZES,
  canFill,
  controlName,
  controlPlace,
  controlTargets,
  controlText,
  currentSource,
  fillableControl,
  initialSource,
  targetOperators,
  writeTargets,
  type Control,
  type ControlKind,
  type ControlTarget,
} from "@/lib/controls"
import { useTables } from "@/lib/databases"
import { valueType, type Column } from "@/lib/table"
import type { Tables } from "@/lib/tables"
import { cn, plural } from "@/lib/utils"
import { ControlField } from "./control-field"
import {
  changeControl,
  controlsOf,
  setControl,
  tablesOn,
  useControls,
} from "./use-controls"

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
  <label className="flex flex-col gap-1 text-sm">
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
  <label className="flex items-center gap-2 text-sm">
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

/**
 * Beri tahu bila sebuah perubahan ikut membuang pengaturan lain, dan tawarkan
 * mengembalikannya. `key` adalah pengaturan yang sengaja diubah.
 */
function announceLoss(
  editor: unknown,
  before: Control,
  change: Partial<Control>,
  key: "kind" | "table",
  message: string
) {
  const after = { ...before, ...change }
  const filters = controlTargets(before).length - controlTargets(after).length
  const lost = [
    before.formula && !after.formula && "the starting value formula",
    before.initial && !after.initial && "the starting value",
    before.value && !after.value && "the chosen rows",
    filters > 0 && plural(filters, "table filter"),
  ].filter(Boolean)
  if (lost.length === 0) return
  const undo = () => {
    const undone = changeControl(editor, before.id, (now) =>
      // Yang sudah diganti lagi setelahnya dibiarkan.
      now[key] === after[key]
        ? Object.fromEntries(
            Object.keys(change).map((name) => [
              name,
              before[name as keyof Control],
            ])
          )
        : {}
    )
    if (!undone) toast.error("This control is no longer on the open page.")
  }
  toast(message, {
    description: `This removed ${lost.join(" and ")}.`,
    duration: 10_000,
    action: { label: "Undo", onClick: undo },
  })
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

/** Nama kolom saja mudah dikira nama tabel. */
const fullName = (table: string, { name }: Column) =>
  `${table} · ${name || "Untitled"}`

const columnOptions = (groups: ReturnType<typeof columnGroups>) =>
  groups.map(({ table, title, columns }) => (
    <OptionGroup key={table} label={title}>
      {columns.map((column) => (
        <Option key={column.id} value={`${table}/${column.id}`}>
          {column.name || "Untitled"}
        </Option>
      ))}
    </OptionGroup>
  ))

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
            data-tip="Alt+Up or Alt+Down moves it"
            maxLength={200}
            autoFocus={id === focus}
            className="h-7 pointer-coarse:h-9"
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
  const followed = groups
    .flatMap(({ table, title, columns }) =>
      columns.map((c) => ({ id: `${table}/${c.id}`, name: fullName(title, c) }))
    )
    .find(({ id }) => id === source)?.name
  const known = followed !== undefined
  return (
    <Section label="Options">
      {(groups.length > 0 || source) && (
        <Select
          size="sm"
          aria-label="Options from"
          className="w-full"
          shown={followed}
          value={source}
          onChange={(next) => onChange({ source: next })}
        >
          <Option value="">Your own list</Option>
          {source && !known && <Option value={source}>Deleted column</Option>}
          {columnOptions(groups)}
        </Select>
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
        const full = column && fullName(tables.title(target.table), column)
        const [only] = operators
        return (
          <div
            key={index}
            role="group"
            aria-label={`Table filter ${index + 1}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1"
          >
            <Select
              size="sm"
              aria-label="Filtered column"
              title={full}
              shown={full}
              className="w-full"
              value={reference}
              onChange={(next) => point(index, next)}
            >
              {!column && <Option value={reference}>Not on this page</Option>}
              {columnOptions(groups)}
            </Select>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove table filter ${index + 1}`}
              onClick={() => save(targets.toSpliced(index, 1))}
            >
              <XIcon />
            </Button>
            {/* Dibaca sebagai satu kalimat: "Tasks · Name contains Search". */}
            {only && (
              <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                {operators.length > 1 ? (
                  <Select
                    size="sm"
                    aria-label="Comparison"
                    className="shrink-0 text-foreground"
                    value={target.operator}
                    onChange={(next) =>
                      save(targets.with(index, { ...target, operator: next }))
                    }
                  >
                    {operators.map(([operator, label]) => (
                      <Option key={operator} value={operator}>
                        {label}
                      </Option>
                    ))}
                  </Select>
                ) : (
                  <span className="shrink-0">{only[1]}</span>
                )}
                {kind !== "checkbox" && kind !== "toggle" && (
                  <span className="truncate">[{controlName(control)}]</span>
                )}
              </span>
            )}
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

/** Jarang diperlukan, jadi terlipat selama belum diisi. */
function StartingValue({ control, editor, onChange }: Props) {
  const [open, setOpen] = useState(
    () => control.initial !== "" || control.formula !== ""
  )
  const controls = useControls(editor)
  const place = useMemo(() => {
    const { controls: columns, values } = controlPlace(controls)
    return {
      button: columns,
      controls: values,
      hint: "Calculated when the control is reset. Can read any table and the controls on this page, such as max([Table.Price]).",
    }
  }, [controls])
  const { formula } = control
  const summary = formula
    ? "Formula"
    : control.initial &&
      controlText({ ...control, value: control.initial }).slice(
        controlName(control).length + 2
      )
  return (
    <div
      role="group"
      aria-label="Starting value"
      className="flex flex-col gap-1.5"
    >
      <button
        type="button"
        aria-expanded={open}
        className="flex items-center gap-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
        onClick={() => setOpen(!open)}
      >
        <ChevronRightIcon
          className={cn("size-3.5 shrink-0", open && "rotate-90")}
        />
        Starting value
        {!open && <span className="ml-auto truncate pl-2">{summary}</span>}
      </button>
      {open && !formula && (
        <span className="control-starting">
          <ControlField
            control={{
              ...control,
              name: "Starting value",
              value: control.initial,
            }}
            placeholder="Starts empty"
            disabled={false}
            onSet={(initial) => onChange({ initial })}
          />
        </span>
      )}
      {open && canFill(control) && (
        <OptionalFormula
          label="Starting value formula"
          place={place}
          expected={fillableControl(control)}
          source={formula || undefined}
          onChange={(formula = "") => onChange({ formula })}
        />
      )}
    </div>
  )
}

/** Mengubah isi di halamannya, jadi terpisah dari pengaturannya. */
function ResetButton({ control, editor }: Omit<Props, "onChange">) {
  const { id, formula } = control
  // Hasil rumusnya baru diketahui setelah dihitung.
  const same = !formula && currentSource(control) === initialSource(control)
  const reset = async () => {
    try {
      const { idle, undo } = await resetControl(
        {
          buttons: () => [],
          controls: () => controlsOf(editor),
          setControl: (id, value) => setControl(editor, id, value),
        },
        id
      )
      if (idle) toast("Already at its starting value.")
      else {
        toast(`“${controlName(control)}” is back to its starting value.`, {
          action: undo && { label: "Undo", onClick: () => void undo() },
        })
      }
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }
  return (
    <Button
      variant="outline"
      size="sm"
      className="w-full"
      disabled={same}
      onClick={() => void reset()}
    >
      <RotateCcwIcon /> Reset to starting value
    </Button>
  )
}

export function ControlSettings({
  isNew,
  ...props
}: Props & {
  /** Baru disisipkan, jadi namanya yang diketik lebih dulu. */
  isNew: boolean
}) {
  const { control, editor, onChange } = props
  const tables = useTables()
  const { kind, min, max, step } = control
  const changeKind = (kind: ControlKind) => {
    const change: Partial<Control> = {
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
    }
    onChange(change)
    const message = `Type changed to ${CONTROL_KINDS[kind].toLowerCase()}.`
    announceLoss(editor, control, change, "kind", message)
  }
  const changeTable = (table: string) => {
    const change = { table, value: "", initial: "", targets: "" }
    onChange(change)
    announceLoss(editor, control, change, "table", "Table changed.")
  }
  return (
    <div className="flex flex-col gap-2.5">
      <Setting label="Name">
        <LiveInput
          autoFocus={isNew}
          maxLength={100}
          placeholder={CONTROL_KINDS[kind]}
          value={control.name}
          onType={(name) => onChange({ name })}
          onFocus={(event) => isNew && event.target.select()}
        />
      </Setting>
      <Check
        label="Show name"
        checked={!control.hideName}
        onChange={(shown) => onChange({ hideName: !shown })}
      />
      <Setting label="Type">
        <Select
          size="sm"
          aria-label="Type"
          className="w-full"
          value={kind}
          onChange={changeKind}
        >
          {Object.entries(CONTROL_KINDS).map(([id, label]) => (
            <Option key={id} value={id}>
              {label}
            </Option>
          ))}
        </Select>
      </Setting>
      {(kind === "select" || kind === "multi") && (
        <OptionSettings control={control} onChange={onChange} />
      )}
      {kind === "relation" && (
        <Setting label="Table">
          <Select
            size="sm"
            aria-label="Table"
            className="w-full"
            value={control.table}
            onChange={changeTable}
          >
            <Option value="">Choose a table…</Option>
            {tables.available().map((id) => (
              <Option key={id} value={id}>
                {tables.title(id)}
              </Option>
            ))}
          </Select>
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
          <Select
            size="sm"
            value={String(max)}
            onChange={(next) => onChange({ max: Number(next) })}
          >
            {[...new Set([...SCALE_SIZES, max])].map((size) => (
              <Option key={size} value={String(size)}>
                {size}
              </Option>
            ))}
          </Select>
        </Setting>
      )}
      <FilterSettings {...props} />
      <StartingValue key={kind} {...props} />
      <p className="text-xs text-muted-foreground">
        Formulas on this page can read it as [{controlName(control)}].
      </p>
      <div className="-mx-2.5 border-t px-2.5 pt-2.5">
        <ResetButton control={control} editor={editor} />
      </div>
    </div>
  )
}
