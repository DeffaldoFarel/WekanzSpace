import {
  BanknoteIcon,
  LoaderCircleIcon,
  PercentIcon,
  StarIcon,
  TimerIcon,
  type LucideIcon,
} from "lucide-react"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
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
}: { label: string } & React.ComponentProps<typeof NativeSelect>) => (
  <label className="mb-1 flex items-center justify-between gap-2 px-1 text-muted-foreground">
    {label}
    <NativeSelect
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
        onChange={(event) => {
          const { value } = event.target
          change(value ? newFormat(value as Style) : undefined)
        }}
      >
        <NativeSelectOption value="">{usual}</NativeSelectOption>
        {Object.entries(formatStyles).map(([style, { label }]) => (
          <NativeSelectOption key={style} value={style}>
            {label}
          </NativeSelectOption>
        ))}
      </Setting>
      {format?.style === "currency" && (
        <Setting
          label="Currency"
          value={format.currency}
          onChange={(event) => {
            localStorage.setItem(CURRENCY_KEY, event.target.value)
            change({ ...format, currency: event.target.value })
          }}
        >
          {CURRENCIES.map(([code, name]) => (
            <NativeSelectOption key={code} value={code}>
              {code} – {name}
            </NativeSelectOption>
          ))}
        </Setting>
      )}
      {format?.style === "rating" && (
        <Setting
          label="Stars"
          value={String(maxRating(format))}
          onChange={(event) =>
            change({ ...format, max: Number(event.target.value) })
          }
        >
          {RATINGS.map((max) => (
            <NativeSelectOption key={max} value={String(max)}>
              {max}
            </NativeSelectOption>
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
        <NativeSelect
          size="sm"
          aria-label="New rows"
          className="w-36 text-foreground"
          value={initial ? "filled" : ""}
          onChange={(event) => {
            const { kind, value } = newAssignment(column)
            change(event.target.value ? { kind, value } : undefined)
          }}
        >
          <NativeSelectOption value="">Start empty</NativeSelectOption>
          <NativeSelectOption value="filled">Start with…</NativeSelectOption>
        </NativeSelect>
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
