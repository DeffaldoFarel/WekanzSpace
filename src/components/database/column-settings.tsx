import {
  BanknoteIcon,
  LoaderCircleIcon,
  PercentIcon,
  StarIcon,
  TimerIcon,
  type LucideIcon,
} from "lucide-react"
import { Option, Select } from "@/components/select"
import { newAssignment } from "@/lib/automation"
import { updateDatabase } from "@/lib/databases"
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  RATINGS,
  maxRating,
  type NumberFormat,
} from "@/lib/number-format"
import { changeColumn, type Column } from "@/lib/table"
import { AssignmentValue } from "./assignment-list"

/** Yang bisa dipilih pengguna. */
export type Style = Exclude<NumberFormat["style"], "average" | "year">

export const formatStyles: Record<Style, { label: string; icon: LucideIcon }> =
  {
    currency: { label: "Currency", icon: BanknoteIcon },
    percent: { label: "Percent", icon: PercentIcon },
    progress: { label: "Progress", icon: LoaderCircleIcon },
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

const Setting = ({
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

export const NumberSettings = ({
  databaseId,
  column: { id, type, format },
}: {
  databaseId: string
  column: Column
}) => (
  <FormatSettings
    format={format}
    // Ringkasan mengikuti kolom yang dihitungnya.
    usual={type === "rollup" ? "Automatic" : "Plain number"}
    onChange={(next) =>
      updateDatabase(
        databaseId,
        changeColumn(id, () => ({ format: next }))
      )
    }
  />
)

/** Cara angkanya ditulis. Angkanya sendiri tidak berubah. */
export function FormatSettings({
  format,
  usual = "Plain number",
  onChange: change,
}: {
  format?: NumberFormat
  /** Sebutan untuk tanpa format. */
  usual?: string
  onChange: (format: NumberFormat | undefined) => void
}) {
  return (
    <>
      <Setting
        label="Format"
        value={format?.style ?? ""}
        onChange={(value) => {
          change(value ? newFormat(value as Style) : undefined)
        }}
      >
        <Option value="">{usual}</Option>
        {Object.entries(formatStyles).map(([style, { label }]) => (
          <Option key={style} value={style}>
            {label}
          </Option>
        ))}
      </Setting>
      {format?.style === "currency" && (
        <Setting
          label="Currency"
          value={format.currency ?? DEFAULT_CURRENCY}
          onChange={(currency) => {
            localStorage.setItem(CURRENCY_KEY, currency)
            change({ ...format, currency })
          }}
        >
          {CURRENCIES.map(([code, name]) => (
            <Option key={code} value={code}>
              {code} – {name}
            </Option>
          ))}
        </Setting>
      )}
      {format?.style === "rating" && (
        <Setting
          label="Stars"
          value={String(maxRating(format))}
          onChange={(max) => change({ ...format, max: Number(max) })}
        >
          {RATINGS.map((max) => (
            <Option key={max} value={String(max)}>
              {max}
            </Option>
          ))}
        </Setting>
      )}
    </>
  )
}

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
