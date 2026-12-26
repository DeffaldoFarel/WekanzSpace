import { useMemo, useState } from "react"
import { ChevronDownIcon, StarIcon } from "lucide-react"
import { DateCell } from "@/components/database/date-cell"
import { LiveInput } from "@/components/live-input"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Option, OptionGroup, Select } from "@/components/select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import { formatRange, today } from "@/lib/calendar"
import {
  DATE_RANGES,
  controlName,
  controlOptions,
  controlValue,
  rangeLabel,
  resolveRange,
  type Control,
} from "@/lib/controls"
import { useTables } from "@/lib/databases"
import { formatNumber } from "@/lib/number-format"
import { nameOf } from "@/lib/page-tree"
import { cn } from "@/lib/utils"

type FieldProps = {
  control: Control
  disabled: boolean
  /** Isi barunya, ditulis seperti disimpan. */
  onSet: (value: string) => void
  /** Petunjuk di kotak yang masih kosong. */
  placeholder?: string
}
type Choice = { id: string; name: string }

/** Kontrol kosong tidak menyaring apa pun, jadi semuanya tampil. */
const nothing = ({ targets }: Control) => (targets ? "All" : "None")

const hintOf = ({ kind, targets }: Control) =>
  kind === "text"
    ? targets
      ? "Type to search…"
      : "Type text…"
    : targets
      ? "Any"
      : "Number"

/** Pilihan yang ditulis sendiri, atau milik kolom yang diikutinya. */
function useOptions(control: Control): string[] {
  const tables = useTables()
  if (!control.source) return controlOptions(control)
  const [table, id] = control.source.split("/")
  const column = tables
    .columns(table)
    .find((c) => c.id === id || c.was?.includes(id))
  return [...new Set((column?.options ?? []).map((option) => option.name))]
}

function SelectField({ control, disabled, onSet }: FieldProps) {
  const options = useOptions(control)
  const value = String(controlValue(control) ?? "")
  return (
    <Select
      size="sm"
      aria-label={controlName(control)}
      disabled={disabled}
      value={value}
      onChange={onSet}
    >
      <Option value="">{nothing(control)}</Option>
      {/* Yang sudah tidak ada di kolomnya tetap terlihat. */}
      {(value && !options.includes(value) ? [...options, value] : options).map(
        (option) => (
          <Option key={option} value={option}>
            {option}
          </Option>
        )
      )}
    </Select>
  )
}

/** Pilihan yang ditampilkan sekaligus; selebihnya ditemukan lewat pencarian. */
const MAX_SHOWN = 50

/** Beberapa pilihan sekaligus dari sebuah daftar. */
function ChoiceField({
  control,
  choices,
  empty,
  disabled,
  onSet,
}: FieldProps & { choices: Choice[]; empty: string }) {
  const [search, setSearch] = useState("")
  const name = controlName(control)
  const chosen = (controlValue(control) ?? []) as string[]
  const text = choices
    .filter(({ id }) => chosen.includes(id))
    .map((choice) => choice.name || "Untitled")
    .join(", ")
  const query = search.trim().toLowerCase()
  const found = choices.filter((c) => c.name.toLowerCase().includes(query))
  const toggle = (id: string) =>
    onSet(
      (chosen.includes(id)
        ? chosen.filter((one) => one !== id)
        : [...chosen, id]
      ).join("\n")
    )
  return (
    <Popover onOpenChange={() => setSearch("")}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={`${name}: ${text || nothing(control).toLowerCase()}`}
        data-tip={text}
        className="control-choice"
      >
        <span className="truncate">{text || nothing(control)}</span>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 gap-0 p-0">
        <Command shouldFilter={false} label={name}>
          <CommandInput
            placeholder="Search…"
            maxLength={500}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="p-1">
            {found.slice(0, MAX_SHOWN).map((choice) => (
              <CommandItem
                key={choice.id}
                value={choice.id}
                data-checked={chosen.includes(choice.id)}
                onSelect={() => toggle(choice.id)}
              >
                <span className="truncate">{choice.name || "Untitled"}</span>
              </CommandItem>
            ))}
            {found.length > MAX_SHOWN && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                {found.length - MAX_SHOWN} more. Type a name to find them.
              </p>
            )}
            {found.length === 0 && (
              <p className="p-2 text-xs text-muted-foreground">
                {query ? "No matches." : empty}
              </p>
            )}
            {!query && chosen.length > 0 && (
              <CommandItem
                value="clear"
                className="text-muted-foreground"
                onSelect={() => onSet("")}
              >
                Clear
              </CommandItem>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function MultiField(props: FieldProps) {
  const choices = useOptions(props.control).map((name) => ({ id: name, name }))
  return (
    <ChoiceField
      choices={choices}
      empty="Add options in the settings of this control."
      {...props}
    />
  )
}

function RelationField(props: FieldProps) {
  const tables = useTables()
  const { table } = props.control
  const choices = useMemo(
    () => tables.rowPages(table).map((p) => ({ id: p.id, name: nameOf(p) })),
    [tables, table]
  )
  return (
    <ChoiceField
      choices={choices}
      empty={
        table
          ? "This table has no rows yet."
          : "Choose a table in the settings of this control."
      }
      {...props}
    />
  )
}

function DateField({ control, disabled, onSet }: FieldProps) {
  const value = parsedDate(control)
  const text = value ? formatRange(value) : ""
  if (disabled) return <span>{text || "No date"}</span>
  return (
    <DateCell
      name={controlName(control)}
      text={text || "Pick a date"}
      value={value}
      className="control-date"
      onChange={(next) => onSet(typeof next === "string" ? next : "")}
    />
  )
}
const parsedDate = (control: Control) => {
  const value = controlValue(control)
  return typeof value === "string" ? value : null
}

const CUSTOM = "custom"

function RangeField(props: FieldProps) {
  const { control, disabled, onSet } = props
  const { value } = control
  const resolved = resolveRange(value)
  const fixed = resolved !== null && resolved === value
  return (
    <>
      <Select
        size="sm"
        aria-label={controlName(control)}
        title={resolved ? formatRange(resolved) : undefined}
        disabled={disabled}
        value={fixed ? CUSTOM : resolved ? value : ""}
        onChange={(next) => {
          // Tanggalnya mulai dari rentang yang baru saja tampil.
          onSet(next === CUSTOM ? (resolved ?? today()) : next)
        }}
      >
        <Option value="">All dates</Option>
        {DATE_RANGES.map(([group, presets]) => (
          <OptionGroup key={group} label={group}>
            {presets.map(([id]) => (
              <Option key={id} value={id}>
                {rangeLabel(id)}
              </Option>
            ))}
          </OptionGroup>
        ))}
        <Option value={CUSTOM}>Fixed dates</Option>
      </Select>
      {fixed && (
        <DateField
          {...props}
          control={{ ...control, name: `${controlName(control)} dates` }}
        />
      )}
    </>
  )
}

/** Penggeser, atau bilah kemajuan yang bisa ditarik. */
function RangeInput({ control, disabled, onSet }: FieldProps) {
  const value = Number(controlValue(control))
  const { min, step, hideNumber } = control
  const max = Math.max(min, control.max)
  const filled = max > min ? ((value - min) / (max - min)) * 100 : 0
  return (
    <>
      <input
        type="range"
        className="control-range"
        style={{ "--filled": `${filled}%` } as React.CSSProperties}
        data-bar={control.kind === "progress" ? "" : undefined}
        aria-label={controlName(control)}
        data-tip={hideNumber ? formatNumber(value) : undefined}
        disabled={disabled}
        min={min}
        max={max}
        step={step > 0 ? step : 1}
        value={value}
        onChange={(event) => onSet(event.target.value)}
      />
      {!hideNumber && <output>{formatNumber(value)}</output>}
    </>
  )
}

/** Bintang yang sama ditekan lagi mengosongkannya. */
function ScaleField({ control, disabled, onSet }: FieldProps) {
  const stars = Number(controlValue(control) ?? 0)
  const { max } = control
  return (
    <span
      role="group"
      aria-label={`${controlName(control)}: ${stars ? `${stars} of ${max}` : "empty"}`}
      className="inline-flex"
    >
      {Array.from({ length: Math.min(max, 10) }, (_, index) => (
        <button
          key={index}
          type="button"
          aria-label={`Rate ${index + 1}`}
          aria-pressed={index < stars}
          disabled={disabled}
          onClick={() => onSet(index + 1 === stars ? "" : String(index + 1))}
          className={cn(
            "px-px outline-none focus-visible:ring-1 focus-visible:ring-ring",
            index < stars
              ? "text-amber-500"
              : "text-muted-foreground/40 enabled:hover:text-amber-500/70"
          )}
        >
          <StarIcon
            className={cn("size-3.5", index < stars && "fill-current")}
          />
        </button>
      ))}
    </span>
  )
}

/** Isian yang sesuai dengan jenis kontrolnya. */
export function ControlField(props: FieldProps) {
  const { control, disabled, onSet, placeholder = hintOf(control) } = props
  const { kind } = control
  const name = controlName(control)
  switch (kind) {
    case "checkbox":
    case "toggle": {
      const Box = kind === "toggle" ? Switch : Checkbox
      return (
        <Box
          aria-label={name}
          disabled={disabled}
          checked={controlValue(control) === true}
          onCheckedChange={(checked) => onSet(String(checked))}
        />
      )
    }
    case "select":
      return <SelectField {...props} />
    case "multi":
      return <MultiField {...props} />
    case "relation":
      return <RelationField {...props} />
    case "date":
      return <DateField {...props} />
    case "range":
      return <RangeField {...props} />
    case "slider":
    case "progress":
      return <RangeInput {...props} />
    case "scale":
      return <ScaleField {...props} />
    default:
      return (
        <LiveInput
          aria-label={name}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={1000}
          value={control.value}
          {...(kind === "number" && { type: "number", step: "any" })}
          {...(kind === "time" && { type: "time" })}
          onType={onSet}
          className={cn(
            "h-7",
            kind === "text" ? "w-40" : kind === "time" ? "w-28" : "w-24",
            kind === "time" && "dark:scheme-dark"
          )}
        />
      )
  }
}
