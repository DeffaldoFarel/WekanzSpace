import { useState } from "react"
import {
  BanknoteIcon,
  LoaderCircleIcon,
  PercentIcon,
  SlidersHorizontalIcon,
  StarIcon,
  TimerIcon,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Option, Select } from "@/components/select"
import { Input } from "@/components/ui/input"
import { newAssignment } from "@/lib/automation"
import type { DateFormat } from "@/lib/calendar"
import {
  addReverse,
  updateDatabase,
  useDatabases,
  useTables,
} from "@/lib/databases"
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  MAX_DECIMALS,
  MAX_RATING,
  RATING_ICONS,
  maxRating,
  parseNumber,
  sliderRange,
  type NumberFormat,
} from "@/lib/number-format"
import {
  OPTION_COLORS,
  addColumn,
  changeColumn,
  isComputed,
  offFormula,
  removeColumn,
  type Appearance,
  type Column,
} from "@/lib/table"
import { reverseColumns } from "@/lib/tables"
import { AssignmentValue } from "./assignment-list"
import { colorName } from "./cell-class"
import { OptionalFormula } from "./formula-dialog"
import { ratingIcons } from "./rating-icons"
import { Toggle } from "./menu-parts"

/** Yang bisa dipilih pengguna, selain angka biasa. */
export type Style = Exclude<NumberFormat["style"], "plain" | "average" | "year">

export const formatStyles: Record<Style, { label: string; icon: LucideIcon }> =
  {
    currency: { label: "Currency", icon: BanknoteIcon },
    percent: { label: "Percent", icon: PercentIcon },
    progress: { label: "Progress", icon: LoaderCircleIcon },
    slider: { label: "Slider", icon: SlidersHorizontalIcon },
    rating: { label: "Rating", icon: StarIcon },
    duration: { label: "Duration", icon: TimerIcon },
  }

const CURRENCY_KEY = "wekanzspace_currency"
const INDONESIA = /^Asia\/(Jakarta|Pontianak|Makassar|Jayapura)$/

/** Mata uang yang terakhir dipilih, atau tebakan dari tempat perangkatnya. */
function usualCurrency() {
  const last = localStorage.getItem(CURRENCY_KEY)
  if (CURRENCIES.some(([code]) => code === last)) return last!
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
  return INDONESIA.test(timeZone) ? "IDR" : DEFAULT_CURRENCY
}

export const newFormat = (style: Style): NumberFormat =>
  style === "currency" ? { style, currency: usualCurrency() } : { style }

/** Satu baris pengaturan; `Option` ditulis langsung di dalamnya. */
export const Setting = ({
  label,
  ...props
}: { label: string } & React.ComponentProps<typeof Select<string>>) => (
  <label className="mb-1 flex items-center justify-between gap-2 px-1 text-muted-foreground">
    {label}
    <Select
      size="sm"
      aria-label={label}
      className="w-36 text-foreground"
      {...props}
    />
  </label>
)

/** Angka yang baru disimpan setelah selesai diketik. */
function NumberSetting({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string
  value?: number
  placeholder?: string
  /** Undefined bila dikosongkan. */
  onChange: (value: number | undefined) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => {
    if (draft === null) return
    setDraft(null)
    const next = draft.trim() ? parseNumber(draft) : undefined
    // Yang bukan angka dikembalikan seperti semula.
    if (next !== undefined || !draft.trim()) onChange(next)
  }
  return (
    <label className="mb-1 flex items-center justify-between gap-2 px-1 text-muted-foreground">
      {label}
      <Input
        aria-label={label}
        inputMode="decimal"
        maxLength={20}
        placeholder={placeholder}
        value={draft ?? (value === undefined ? "" : String(value))}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") save()
        }}
        className="h-6 w-36 text-foreground"
      />
    </label>
  )
}

export const NumberSettings = ({
  databaseId,
  column,
}: {
  databaseId: string
  column: Column
}) => (
  <FormatSettings
    format={column.format}
    // Ringkasan mengikuti kolom yang dihitungnya.
    automatic={column.type === "rollup"}
    computed={isComputed(column)}
    onChange={(next) =>
      updateDatabase(
        databaseId,
        changeColumn(column.id, () => ({ format: next }))
      )
    }
  />
)

const DECIMALS = Array.from({ length: MAX_DECIMALS + 1 }, (_, n) => String(n))

/** Cara angkanya ditulis. Angkanya sendiri tidak berubah. */
export function FormatSettings({
  format,
  automatic = false,
  computed = true,
  onChange: change,
}: {
  format?: NumberFormat
  /** Tanpa format, cara menulisnya mengikuti asalnya. */
  automatic?: boolean
  /** Angkanya hasil hitungan, jadi tidak bisa digeser. */
  computed?: boolean
  onChange: (format: NumberFormat | undefined) => void
}) {
  // Angka biasa tanpa pengaturan disimpan sebagai tanpa format.
  const style = format?.style ?? (automatic ? "" : "plain")
  const patch = (next: Partial<NumberFormat>) => {
    const merged = { ...format, style, ...next } as NumberFormat
    const bare =
      merged.style === "plain" &&
      merged.decimals === undefined &&
      !merged.ungrouped
    change(bare && !automatic ? undefined : merged)
  }
  const digits = ["plain", "currency", "percent"].includes(style)
  return (
    <>
      <Setting
        label="Format"
        value={style}
        onChange={(value) => {
          if (value === "") change(undefined)
          else if (value === "plain")
            change(automatic ? { style: "plain" } : undefined)
          else change(newFormat(value as Style))
        }}
      >
        {automatic && <Option value="">Automatic</Option>}
        <Option value="plain">Plain number</Option>
        {Object.entries(formatStyles)
          .filter(([id]) => id !== "slider" || !computed)
          .map(([id, { label }]) => (
            <Option key={id} value={id}>
              {label}
            </Option>
          ))}
      </Setting>
      {style === "currency" && (
        <>
          <Setting
            label="Currency"
            value={format?.currency ?? DEFAULT_CURRENCY}
            onChange={(currency) => {
              localStorage.setItem(CURRENCY_KEY, currency)
              patch({ currency })
            }}
          >
            {CURRENCIES.map(([code, name]) => (
              <Option key={code} value={code}>
                {code} – {name}
              </Option>
            ))}
          </Setting>
          <Setting
            label="Symbol"
            value={format?.symbol ?? ""}
            onChange={(symbol) =>
              patch({
                symbol: (symbol || undefined) as NumberFormat["symbol"],
              })
            }
          >
            <Option value="">Before amount</Option>
            <Option value="after">After amount</Option>
            <Option value="code">Currency code</Option>
          </Setting>
        </>
      )}
      {style === "rating" && (
        <>
          <Setting
            label="Icon"
            value={format?.icon ?? "star"}
            onChange={(icon) => patch({ icon: icon as NumberFormat["icon"] })}
          >
            {RATING_ICONS.map((id) => {
              const { label, icon: Icon } = ratingIcons[id]
              return (
                <Option key={id} value={id}>
                  <Icon className="mr-1.5 inline size-3.5" />
                  {label}
                </Option>
              )
            })}
          </Setting>
          <Setting
            label="Maximum"
            value={String(maxRating(format!))}
            onChange={(max) => patch({ max: Number(max) })}
          >
            {Array.from({ length: MAX_RATING }, (_, i) => (
              <Option key={i} value={String(i + 1)}>
                {i + 1}
              </Option>
            ))}
          </Setting>
        </>
      )}
      {style === "progress" && (
        <>
          <Setting
            label="Show as"
            value={format?.look ?? ""}
            onChange={(look) =>
              patch({ look: look === "ring" ? "ring" : undefined })
            }
          >
            <Option value="">Bar</Option>
            <Option value="ring">Ring</Option>
          </Setting>
          <NumberSetting
            label="Full at"
            placeholder="100%"
            value={format?.max}
            onChange={(max) => patch({ max: max && max > 0 ? max : undefined })}
          />
        </>
      )}
      {style === "slider" && (
        <>
          <NumberSetting
            label="Minimum"
            value={sliderRange(format!).min}
            onChange={(min) => patch({ min })}
          />
          <NumberSetting
            label="Maximum"
            value={sliderRange(format!).max}
            onChange={(max) => patch({ max })}
          />
          <NumberSetting
            label="Step"
            value={sliderRange(format!).step}
            onChange={(step) => patch({ step })}
          />
        </>
      )}
      {(style === "progress" || style === "slider") && (
        <>
          <Setting
            label="Color"
            value={format?.color ?? ""}
            onChange={(color) =>
              patch({ color: (color || undefined) as NumberFormat["color"] })
            }
          >
            <Option value="">Default</Option>
            {OPTION_COLORS.map((color) => (
              <Option key={color} value={color}>
                {colorName(color)}
              </Option>
            ))}
          </Setting>
          <div className="px-1">
            <Toggle
              label="Show number"
              checked={!format?.hideNumber}
              onChange={(show) =>
                patch({ hideNumber: show ? undefined : true })
              }
            />
          </div>
        </>
      )}
      {style === "duration" && (
        <>
          <Setting
            label="Show as"
            value={format?.units ?? ""}
            onChange={(units) =>
              patch({
                units: (units || undefined) as NumberFormat["units"],
              })
            }
          >
            <Option value="">26h 30m</Option>
            <Option value="days">1d 2h 30m</Option>
            <Option value="clock">26:30</Option>
            <Option value="hours">26.5h</Option>
          </Setting>
          {format?.units !== "hours" && (
            <Setting
              label="Round to"
              value={format?.round ?? ""}
              onChange={(round) =>
                patch({
                  round: (round || undefined) as NumberFormat["round"],
                })
              }
            >
              <Option value="">Seconds</Option>
              <Option value="minute">Minutes</Option>
              <Option value="hour">Hours</Option>
            </Setting>
          )}
        </>
      )}
      {digits && (
        <>
          <Setting
            label="Decimal places"
            value={String(format?.decimals ?? "")}
            onChange={(decimals) =>
              patch({ decimals: decimals ? Number(decimals) : undefined })
            }
          >
            <Option value="">As needed</Option>
            {DECIMALS.map((n) => (
              <Option key={n} value={n}>
                {n}
              </Option>
            ))}
          </Setting>
          <div className="px-1">
            <Toggle
              label="Thousands separator"
              checked={!format?.ungrouped}
              onChange={(on) => patch({ ungrouped: on ? undefined : true })}
            />
          </div>
        </>
      )}
    </>
  )
}

type Props = { databaseId: string; column: Column }

const DATE_FORMATS: [NonNullable<DateFormat["date"]>, string][] = [
  ["long", "December 31, 2026"],
  ["weekday", "Thu, Dec 31, 2026"],
  ["day", "31 Dec 2026"],
  ["dayLong", "31 December 2026"],
  ["dmy", "31/12/2026"],
  ["mdy", "12/31/2026"],
  ["ymd", "2026-12-31"],
  ["short", "Dec 31"],
  ["relative", "Today, In 3 days"],
]

/** Cara tanggal dan jamnya ditulis. */
export function DateSettings({ databaseId, column: { id, dates } }: Props) {
  const change = (next: DateFormat) => {
    const merged = { ...dates, ...next }
    const bare = !merged.date && !merged.time
    updateDatabase(
      databaseId,
      changeColumn(id, () => ({ dates: bare ? undefined : merged }))
    )
  }
  return (
    <>
      <Setting
        label="Date format"
        value={dates?.date ?? ""}
        onChange={(date) =>
          change({ date: (date || undefined) as DateFormat["date"] })
        }
      >
        <Option value="">Dec 31, 2026</Option>
        {DATE_FORMATS.map(([id, example]) => (
          <Option key={id} value={id}>
            {example}
          </Option>
        ))}
      </Setting>
      <Setting
        label="Time format"
        value={dates?.time ?? ""}
        onChange={(time) =>
          change({ time: (time || undefined) as DateFormat["time"] })
        }
      >
        <Option value="">2:30 PM</Option>
        <Option value="24">14:30</Option>
        <Option value="none">Hidden</Option>
      </Setting>
    </>
  )
}

const APPEARANCES: Partial<
  Record<
    Column["type"],
    { label: string; choices: [Appearance | "", string][] }
  >
> = {
  checkbox: {
    label: "Show as",
    choices: [
      ["", "Checkbox"],
      ["toggle", "Toggle"],
    ],
  },
  url: {
    label: "Show as",
    choices: [
      ["", "Full address"],
      ["site", "Website name"],
      ["icon", "Icon"],
    ],
  },
  file: {
    label: "Image size",
    choices: [
      ["", "Small"],
      ["medium", "Medium"],
      ["large", "Large"],
    ],
  },
}
export const hasAppearance = (type: Column["type"]) => type in APPEARANCES

/** Wujud sel; `type` jenis isinya, juga untuk hasil rumus. */
export function AppearanceSettings({
  databaseId,
  column: { id, appearance },
  type,
}: Props & { type: Column["type"] }) {
  const { label, choices } = APPEARANCES[type]!
  return (
    <Setting
      label={label}
      value={appearance ?? ""}
      onChange={(next) =>
        updateDatabase(
          databaseId,
          changeColumn(id, () => ({
            appearance: (next || undefined) as Appearance | undefined,
          }))
        )
      }
    >
      {choices.map(([id, name]) => (
        <Option key={id} value={id}>
          {name}
        </Option>
      ))}
    </Setting>
  )
}

/** Banyaknya baris yang boleh dihubungkan, dan sisi baliknya. */
export function RelationSettings({ databaseId, column }: Props) {
  const tables = useTables()
  const { id, relation } = column
  const { table: target, column: opposite, single } = relation!
  const [reverse] = reverseColumns(useDatabases().data ?? [], databaseId, id)
  const title = tables.title(target)
  const own = target === databaseId
  const showReverse = (show: boolean) => {
    if (show) {
      const name = own ? "Parts" : (tables.title(databaseId) ?? "")
      return addReverse(databaseId, target, id, name.slice(0, 90) || "Related")
    }
    if (!reverse) return
    updateDatabase(reverse.table, removeColumn(reverse.column.id))
    toast(`“${reverse.column.name}” was removed from “${title}”.`, {
      action: {
        label: "Undo",
        onClick: () => updateDatabase(reverse.table, addColumn(reverse.column)),
      },
    })
  }
  return (
    <>
      <Setting
        label="Limit"
        value={single ? "one" : ""}
        onChange={(limit) =>
          updateDatabase(
            databaseId,
            changeColumn(id, ({ relation }) => ({
              relation: relation && {
                ...relation,
                single: limit ? true : undefined,
              },
            }))
          )
        }
      >
        <Option value="">No limit</Option>
        <Option value="one">1 row</Option>
      </Setting>
      {single && (
        <p className="px-1 text-muted-foreground">
          Picking another row replaces the current one. Cells that already have
          more keep them.
        </p>
      )}
      {!opposite && (
        <div className="px-1">
          <Toggle
            label={own ? "Show the other side too" : `Also show in “${title}”`}
            checked={reverse !== undefined}
            onChange={showReverse}
          />
        </div>
      )}
    </>
  )
}

/** Kapan kotak centangnya tidak bisa diubah. */
export const DisableIf = ({ databaseId, column }: Props) => (
  <div className="mb-1 flex flex-col gap-1 px-1 text-muted-foreground">
    Disable if this is true
    <div className="text-foreground">
      <OptionalFormula
        label="Disable if"
        place={{
          table: databaseId,
          hint: "Checked in every row. While it’s true, the checkbox can’t be changed by hand. Buttons and rules can still change it.",
        }}
        expected="condition"
        source={offFormula(column)}
        onChange={(disabled) =>
          updateDatabase(
            databaseId,
            changeColumn(column.id, () => ({
              look: disabled ? { disabled } : undefined,
            }))
          )
        }
      />
    </div>
  </div>
)

/** Isi awal kolom ini di baris baru. */
export function InitialValue({
  databaseId,
  column,
}: {
  databaseId: string
  column: Column
}) {
  const { id, initial } = column
  const change = (next: Column["initial"]) =>
    updateDatabase(
      databaseId,
      changeColumn(id, () => ({ initial: next }))
    )
  return (
    <div
      role="group"
      aria-label="Value for new rows"
      className="mb-1 flex flex-col gap-1 px-1 text-muted-foreground"
    >
      <label className="flex items-center justify-between gap-2">
        New rows
        <Select
          size="sm"
          aria-label="New rows"
          className="w-36 text-foreground"
          value={initial ? "filled" : ""}
          onChange={(next) => {
            const { kind, value } = newAssignment(column)
            change(next ? { kind, value } : undefined)
          }}
        >
          <Option value="">Start empty</Option>
          <Option value="filled">Start with…</Option>
        </Select>
      </label>
      {initial && (
        <div className="flex flex-wrap items-center gap-1.5 text-foreground">
          <AssignmentValue
            place={{
              table: databaseId,
              hint: "Calculated once, when a row is created, such as today() + 7. It can be changed afterwards.",
            }}
            column={column}
            assignment={initial}
            additive={false}
            onChange={(next) => change({ ...initial, ...next })}
          />
        </div>
      )}
    </div>
  )
}
