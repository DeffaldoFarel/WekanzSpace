import { useRef, useState } from "react"
import {
  CheckIcon,
  ExternalLinkIcon,
  MailIcon,
  PhoneIcon,
  PlusIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import { useToday } from "@/lib/clock"
import {
  filledPart,
  formatNumber,
  maxRating,
  readNumber,
  sliderRange,
} from "@/lib/number-format"
import {
  LINK_TYPES,
  STATUS_GROUPS,
  cellLink,
  createOption,
  editText,
  formatValue,
  groupOf,
  isComputed,
  numberName,
  selectedOptions,
  type Column,
  type SelectOption,
  type Value,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { ComputedCell, ProgressBar } from "./computed-cell"
import { DateCell } from "./date-cell"
import { FileCell } from "./file-cell"
import { OptionTag } from "./option-tag"
import {
  barColors,
  boxLines,
  cellClass,
  readOnlyClass,
  tagLines,
  textLines,
} from "./cell-class"
import { groupNames } from "./column-types"
import { ratingIcons } from "./rating-icons"
import { RelationCell } from "./relation-cell"
import { useTableLock } from "./table-lock"

export type CellProps = {
  column: Column
  value: Value
  /** Nama baris, supaya pembaca layar tahu sel mana yang dibuka. */
  rowName: string
  /** Halaman barisnya, tempat filenya disimpan. */
  rowId?: string
  /** Baris tulisan paling banyak; 0 berarti semuanya. Bawaannya satu. */
  lines?: number
  /** Kotak centangnya sedang mati; lihat isOff. */
  off?: boolean
  onChange: (value: Value) => void
  onCreateOption: (option: SelectOption) => void
}

export function Cell(props: CellProps) {
  const { column, value, rowName, off, onChange } = props
  const locked = useTableLock().rows
  if (isComputed(column)) return <ComputedCell {...props} />
  if (column.type === "relation") return <RelationCell {...props} />
  if (column.type === "checkbox") {
    const Box = column.appearance === "toggle" ? Switch : Checkbox
    return (
      <div
        className="flex h-9 items-center px-2"
        data-tip={off ? "Disabled by a formula in this column" : undefined}
      >
        <Box
          data-cell
          aria-label={`${column.name}, ${rowName}`}
          checked={value === true}
          readOnly={locked || off}
          // Tetap bisa disorot, supaya panah di papan ketik melewatinya.
          aria-disabled={off || undefined}
          className={off ? "cursor-not-allowed bg-muted opacity-70" : undefined}
          onCheckedChange={(checked) => onChange(checked)}
        />
      </div>
    )
  }
  if (column.type === "select" || column.type === "multi") {
    return locked ? <TagsCell {...props} /> : <SelectCell {...props} />
  }
  if (column.type === "date" && !locked) {
    const Field = column.dates?.date === "relative" ? DailyCell : ColumnDateCell
    return <Field {...props} />
  }
  if (column.type === "number") {
    if (column.format?.style === "rating") return <RatingCell {...props} />
    if (column.format?.style === "slider") return <SliderCell {...props} />
  }
  if (LINK_TYPES.includes(column.type)) return <LinkCell {...props} />
  if (column.type === "file") return <FileCell {...props} />
  return <InputCell {...props} />
}

/** "Today" ikut berganti saat harinya berganti. */
function DailyCell(props: CellProps) {
  useToday()
  return <ColumnDateCell {...props} />
}

const ColumnDateCell = ({
  column,
  value,
  rowName,
  lines = 1,
  onChange,
}: CellProps) => (
  <DateCell
    name={`${column.name}, ${rowName}`}
    text={formatValue(column, value)}
    value={value}
    className={cn(cellClass, boxLines(lines))}
    textClass={textLines(lines)}
    onChange={onChange}
  />
)

/** Pilihan di tabel yang dikunci: hanya untuk dibaca. */
const TagsCell = ({ column, value, rowName, lines = 1 }: CellProps) => (
  <div
    data-cell
    tabIndex={-1}
    role="group"
    aria-label={`${column.name}, ${rowName}: ${formatValue(column, value) || "empty"}`}
    className={cn(readOnlyClass, "gap-1", tagLines(lines))}
  >
    {selectedOptions(column, value).map((option) => (
      <OptionTag key={option.id} option={option} />
    ))}
  </div>
)

/** Papan ketik layar sentuh yang cocok untuk jenisnya. */
export const inputModes: Partial<
  Record<Column["type"], React.ComponentProps<"input">["inputMode"]>
> = { url: "url", email: "email", phone: "tel" }

export function InputCell({
  column,
  value,
  rowName,
  lines = 1,
  onChange,
}: Omit<CellProps, "onCreateOption">) {
  const [editing, setEditing] = useState(false)
  /** Huruf pertama yang diketik saat selnya belum dibuka; mengganti isinya. */
  const [typed, setTyped] = useState<string | null>(null)
  /** Isinya saat terakhir dibuka. */
  const [before, setBefore] = useState<Value>(null)
  const display = useRef<HTMLButtonElement>(null)
  // Enter dan Escape menutup kotak isian, yang juga memicu onBlur.
  const finished = useRef(false)
  const text = formatValue(column, value)
  const locked = useTableLock().rows

  const open = (first: string | null) => {
    finished.current = false
    setTyped(first)
    setBefore(value)
    setEditing(true)
  }

  if (!editing) {
    return (
      <button
        ref={display}
        type="button"
        data-cell
        aria-label={`${column.name}, ${rowName}: ${text || "empty"}`}
        aria-disabled={locked || undefined}
        onClick={locked ? undefined : () => open(null)}
        onKeyDown={(event) => {
          if (locked || event.ctrlKey || event.metaKey || event.altKey) return
          // Spasi menekan tombolnya, sama seperti Enter.
          if (event.key.length !== 1 || event.key === " ") return
          event.preventDefault()
          open(event.key)
        }}
        className={cn(
          cellClass,
          boxLines(lines),
          locked && "cursor-default",
          column.type === "title" && "font-medium",
          column.type === "number" && "gap-2 tabular-nums",
          LINK_TYPES.includes(column.type) && "underline underline-offset-2"
        )}
      >
        <ProgressBar format={column.format} value={value} from={before} />
        <span
          className={cn(
            textLines(lines),
            (column.appearance === "icon" || column.format?.hideNumber) &&
              "sr-only"
          )}
        >
          {text}
        </span>
      </button>
    )
  }

  const finish = (input: string | null, refocus: boolean) => {
    if (finished.current) return
    finished.current = true
    setEditing(false)
    if (refocus) requestAnimationFrame(() => display.current?.focus())
    if (input === null) return
    const trimmed = input.replace(/\r\n?/g, "\n").trim()
    let next: Value = trimmed || null
    if (column.type === "number" && trimmed) {
      const number = readNumber(trimmed, column.format)
      if (number === undefined) {
        toast.error(
          `“${trimmed}” isn’t a ${numberName(column.format)}, so it wasn’t saved.`
        )
        return
      }
      next = number
    }
    if (next !== value) onChange(next)
  }

  type Field = HTMLInputElement | HTMLTextAreaElement
  const field = {
    autoFocus: true,
    "aria-label": `${column.name}, ${rowName}`,
    maxLength: column.type === "title" ? 500 : 5000,
    defaultValue: typed ?? editText(column, value),
    onFocus: ({ currentTarget }: React.FocusEvent<Field>) => {
      // Mengetik di sel yang dipilih menggantinya; membukanya melanjutkan.
      const end = currentTarget.value.length
      currentTarget.setSelectionRange(end, end)
    },
    onBlur: (event: React.FocusEvent<Field>) =>
      finish(event.currentTarget.value, false),
    onKeyDown: (event: React.KeyboardEvent<Field>) => {
      if (event.nativeEvent.isComposing) return
      if (event.key === "Enter") {
        // Shift+Enter menulis baris baru; di Excel Alt+Enter.
        if (column.type === "text" && event.shiftKey) return
        event.preventDefault()
        if (column.type === "text" && event.altKey) {
          document.execCommand("insertText", false, "\n")
        } else finish(event.currentTarget.value, true)
      } else if (event.key === "Escape") {
        event.preventDefault()
        finish(null, true)
      }
    },
  }
  const editingClass = "bg-background ring-1 ring-ring ring-inset"
  if (column.type === "text") {
    return (
      <textarea
        {...field}
        rows={1}
        className={cn(
          cellClass,
          editingClass,
          "block field-sizing-content h-auto max-h-80 min-h-9 resize-none py-2",
          lines !== 1 && "min-h-full"
        )}
      />
    )
  }
  return (
    <input
      {...field}
      type="text"
      inputMode={
        column.type === "number"
          ? // Durasi ditulis dengan titik dua atau satuan.
            column.format?.style === "duration"
            ? undefined
            : "decimal"
          : inputModes[column.type]
      }
      className={cn(cellClass, editingClass)}
    />
  )
}

/** Digeser langsung di selnya, atau diketik angkanya. */
function SliderCell(props: CellProps) {
  const { column, value, rowName, onChange } = props
  const format = column.format!
  const { min, max, step } = sliderRange(format)
  const locked = useTableLock().rows
  /** Selama digeser; baru disimpan setelah dilepas. */
  const [dragged, setDragged] = useState<number | null>(null)
  const shown = dragged ?? (typeof value === "number" ? value : null)
  const save = () => {
    if (dragged !== null && dragged !== value) onChange(dragged)
    setDragged(null)
  }
  return (
    <div className="flex h-full items-center gap-1 pl-2">
      <input
        type="range"
        className={cn(
          "control-range min-w-0 flex-1",
          format.color && barColors[format.color],
          shown === null && "opacity-50"
        )}
        style={
          {
            "--filled": `${shown === null ? 0 : filledPart(shown, format)}%`,
          } as React.CSSProperties
        }
        tabIndex={-1}
        aria-label={`Slide ${column.name}, ${rowName}`}
        data-tip={
          format.hideNumber && shown !== null
            ? formatNumber(shown, format)
            : undefined
        }
        disabled={locked}
        min={min}
        max={max}
        step={step}
        value={shown ?? min}
        onChange={(event) => setDragged(Number(event.target.value))}
        onPointerUp={save}
        onKeyUp={save}
        onBlur={save}
      />
      <div
        className={cn(
          "shrink-0 [&>*]:justify-end [&>*]:text-right",
          format.hideNumber ? "w-7" : "w-14"
        )}
      >
        <InputCell {...props} value={shown} />
      </div>
    </div>
  )
}

/** Bintang: klik atau ketik angkanya. Bintang yang sama mengosongkannya. */
function RatingCell({ column, value, rowName, onChange }: CellProps) {
  const max = maxRating(column.format!)
  const {
    icon: Icon,
    on,
    hover,
    line,
  } = ratingIcons[column.format!.icon ?? "star"]
  const stars = typeof value === "number" ? value : 0
  const locked = useTableLock().rows
  const rate = (next: number) => {
    if (!locked)
      onChange(next === stars || next === 0 ? null : Math.min(next, max))
  }
  return (
    <div
      data-cell
      tabIndex={0}
      role="group"
      aria-label={`${column.name}, ${rowName}: ${stars ? `${stars} of ${max}` : "empty"}`}
      onKeyDown={(event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return
        if (!/^\d$/.test(event.key)) return
        event.preventDefault()
        const next = Number(event.key)
        if (next !== stars) rate(next)
      }}
      className={cn(cellClass, "group/rating")}
    >
      {Array.from({ length: max }, (_, index) => (
        <button
          key={index}
          type="button"
          tabIndex={-1}
          aria-label={`Rate ${index + 1}`}
          disabled={locked}
          onClick={() => rate(index + 1)}
          className={cn(
            "px-px py-1 outline-none",
            index < stars ? on : cn("text-muted-foreground/40", hover)
          )}
        >
          <Icon
            className={cn(
              "size-3.5",
              index < stars && (line ? "fill-current/25" : "fill-current")
            )}
          />
        </button>
      ))}
    </div>
  )
}

const opens = {
  url: { icon: ExternalLinkIcon, tip: "Open link" },
  email: { icon: MailIcon, tip: "Write to" },
  phone: { icon: PhoneIcon, tip: "Call" },
}
/** Klik mengubah isinya, tombol di kanannya membuka tautannya. */
function LinkCell(props: CellProps) {
  const { type, appearance } = props.column
  const url =
    props.value === null
      ? undefined
      : cellLink(props.column, String(props.value))
  const { icon: Icon, tip } = opens[type as keyof typeof opens]
  const iconOnly = appearance === "icon"
  return (
    <div className="group/link relative h-full">
      <InputCell {...props} />
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${tip} ${props.value}`}
          data-tip={iconOnly ? String(props.value) : tip}
          className={cn(
            buttonVariants({ variant: "outline", size: "icon-xs" }),
            "absolute top-1.5 bg-background dark:bg-background",
            iconOnly
              ? // Selama isinya diketik, kotaknya yang terlihat.
                "left-2 group-has-[input]/link:hidden"
              : "right-1 opacity-0 group-focus-within/link:opacity-100 group-hover/link:opacity-100 pointer-coarse:opacity-100"
          )}
        >
          <Icon />
        </a>
      )}
    </div>
  )
}

/** Pilihan tunggal menutup daftarnya setelah dipilih, yang ganda tidak. */
function SelectCell({
  column,
  value,
  rowName,
  lines = 1,
  onChange,
  onCreateOption,
}: CellProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const options = column.options ?? []
  const lock = useTableLock()
  const multiple = column.type === "multi"
  const selected = selectedOptions(column, value)
  const name = search.trim()
  const exists = options.some(
    (o) => o.name.toLocaleLowerCase("en") === name.toLocaleLowerCase("en")
  )
  const choose = (id: string | null) => {
    if (multiple && id !== null) {
      const ids = selected.map((o) => o.id)
      const next = ids.includes(id)
        ? ids.filter((other) => other !== id)
        : [...ids, id]
      onChange(next.length > 0 ? next : null)
      setSearch("")
      return
    }
    setOpen(false)
    if (id !== value) onChange(id)
  }
  const item = (option: SelectOption) => (
    <CommandItem
      key={option.id}
      value={option.id}
      keywords={[option.name]}
      onSelect={() => choose(option.id)}
    >
      <OptionTag option={option} />
      {selected.includes(option) && <CheckIcon className="ml-auto" />}
    </CommandItem>
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setSearch("")
      }}
    >
      <PopoverTrigger
        data-cell
        aria-label={`${column.name}, ${rowName}: ${formatValue(column, value) || "empty"}`}
        className={cn(cellClass, "gap-1", tagLines(lines))}
      >
        {selected.map((option) => (
          <OptionTag
            key={option.id}
            option={option}
            className={multiple && lines === 1 ? "shrink-0" : undefined}
          />
        ))}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-0">
        <Command
          filter={(_, query, keywords) =>
            keywords
              ?.join(" ")
              .toLocaleLowerCase("en")
              .includes(query.toLocaleLowerCase("en"))
              ? 1
              : 0
          }
        >
          <CommandInput
            placeholder={
              lock.setup ? "Search options…" : "Search or create an option…"
            }
            maxLength={100}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="p-1">
            {column.status
              ? STATUS_GROUPS.map((group) => (
                  <CommandGroup key={group} heading={groupNames[group]}>
                    {options.filter((o) => groupOf(o) === group).map(item)}
                  </CommandGroup>
                ))
              : options.map(item)}
            {name && !exists && !lock.setup && (
              <CommandItem
                forceMount
                value="create"
                onSelect={() => {
                  const option = createOption(name, options)
                  onCreateOption(option)
                  choose(option.id)
                }}
              >
                <PlusIcon /> Create “{name}”
              </CommandItem>
            )}
            {selected.length > 0 && !name && (
              <CommandItem value="clear" onSelect={() => choose(null)}>
                <XIcon /> Clear
              </CommandItem>
            )}
            {options.length === 0 && !name && (
              <p className="p-2 text-xs text-muted-foreground">
                {lock.setup
                  ? "No options. This table’s columns are locked."
                  : "Type a name to create an option."}
              </p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
