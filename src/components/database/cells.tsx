import { useRef, useState } from "react"
import { CheckIcon, ExternalLinkIcon, PlusIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  createOption,
  editText,
  formatValue,
  linkTarget,
  parseNumber,
  selectedOptions,
  type Column,
  type OptionColor,
  type SelectOption,
  type Value,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { DateCell } from "./date-cell"

export const optionColors: Record<OptionColor, string> = {
  gray: "bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-100",
  blue: "bg-blue-100 text-blue-900 dark:bg-blue-900 dark:text-blue-100",
  green: "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100",
  yellow:
    "bg-yellow-100 text-yellow-900 dark:bg-yellow-900 dark:text-yellow-100",
  red: "bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100",
  purple:
    "bg-purple-100 text-purple-900 dark:bg-purple-900 dark:text-purple-100",
  orange:
    "bg-orange-100 text-orange-900 dark:bg-orange-900 dark:text-orange-100",
  pink: "bg-pink-100 text-pink-900 dark:bg-pink-900 dark:text-pink-100",
}

export const OptionTag = ({
  option,
  className,
}: {
  option: SelectOption
  className?: string
}) => (
  <span
    className={cn(
      "inline-block max-w-full truncate px-1.5 py-0.5 text-xs",
      optionColors[option.color],
      className
    )}
  >
    {option.name || "Tanpa nama"}
  </span>
)

type CellProps = {
  column: Column
  value: Value
  /** Nama baris, supaya pembaca layar tahu sel mana yang dibuka. */
  rowName: string
  /** Pilihan ganda boleh memakai beberapa baris; di tabel cukup satu. */
  wrap?: boolean
  onChange: (value: Value) => void
  onCreateOption: (option: SelectOption) => void
}

export function Cell(props: CellProps) {
  const { column, value, rowName, onChange } = props
  if (column.type === "checkbox") {
    return (
      <div className="flex h-9 items-center px-2">
        <Checkbox
          aria-label={`${column.name}, ${rowName}`}
          checked={value === true}
          onCheckedChange={(checked) => onChange(checked)}
        />
      </div>
    )
  }
  if (column.type === "select" || column.type === "multi") {
    return <SelectCell {...props} />
  }
  if (column.type === "date") {
    return (
      <DateCell
        name={`${column.name}, ${rowName}`}
        text={formatValue(column, value)}
        value={value}
        className={cellClass}
        onChange={onChange}
      />
    )
  }
  if (column.type === "url") return <LinkCell {...props} />
  return <InputCell {...props} />
}

const cellClass =
  "flex h-9 w-full items-center px-2 text-left text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"

export function InputCell({
  column,
  value,
  rowName,
  onChange,
}: Omit<CellProps, "onCreateOption" | "wrap">) {
  const [editing, setEditing] = useState(false)
  const display = useRef<HTMLButtonElement>(null)
  // Enter dan Escape menutup kotak isian, yang juga memicu onBlur.
  const finished = useRef(false)
  const text = formatValue(column, value)

  if (!editing) {
    return (
      <button
        ref={display}
        type="button"
        aria-label={`${column.name}, ${rowName}: ${text || "kosong"}`}
        onClick={() => {
          finished.current = false
          setEditing(true)
        }}
        className={cn(
          cellClass,
          column.type === "title" && "font-medium",
          column.type === "number" && "tabular-nums",
          column.type === "url" && "underline underline-offset-2"
        )}
      >
        <span className="truncate">{text}</span>
      </button>
    )
  }

  const finish = (input: string | null, refocus: boolean) => {
    if (finished.current) return
    finished.current = true
    setEditing(false)
    if (refocus) requestAnimationFrame(() => display.current?.focus())
    if (input === null) return
    const trimmed = input.trim()
    let next: Value = trimmed || null
    if (column.type === "number" && trimmed) {
      const number = parseNumber(trimmed)
      if (number === undefined) {
        toast.error(`“${trimmed}” bukan angka, jadi tidak disimpan.`)
        return
      }
      next = number
    }
    if (next !== value) onChange(next)
  }

  return (
    <input
      autoFocus
      type="text"
      inputMode={
        column.type === "number"
          ? "decimal"
          : column.type === "url"
            ? "url"
            : undefined
      }
      aria-label={`${column.name}, ${rowName}`}
      maxLength={column.type === "title" ? 500 : 5000}
      defaultValue={editText(column, value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => finish(event.currentTarget.value, false)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === "Enter") {
          event.preventDefault()
          finish(event.currentTarget.value, true)
        } else if (event.key === "Escape") {
          event.preventDefault()
          finish(null, true)
        }
      }}
      className={cn(cellClass, "bg-background ring-1 ring-ring ring-inset")}
    />
  )
}

/** Klik mengubah isinya, tombol di kanannya membuka tautannya. */
function LinkCell(props: CellProps) {
  const url = props.value === null ? undefined : linkTarget(String(props.value))
  return (
    <div className="group/link relative">
      <InputCell {...props} />
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Buka tautan ${props.value}`}
          title="Buka tautan"
          className={cn(
            buttonVariants({ variant: "outline", size: "icon-xs" }),
            "absolute top-1.5 right-1 bg-background opacity-0 group-focus-within/link:opacity-100 group-hover/link:opacity-100 dark:bg-background pointer-coarse:opacity-100"
          )}
        >
          <ExternalLinkIcon />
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
  wrap,
  onChange,
  onCreateOption,
}: CellProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const options = column.options ?? []
  const multiple = column.type === "multi"
  const selected = selectedOptions(column, value)
  const name = search.trim()
  const exists = options.some(
    (o) => o.name.toLocaleLowerCase("id") === name.toLocaleLowerCase("id")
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

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setSearch("")
      }}
    >
      <PopoverTrigger
        aria-label={`${column.name}, ${rowName}: ${formatValue(column, value) || "kosong"}`}
        className={cn(
          cellClass,
          "gap-1",
          wrap ? "h-auto min-h-9 flex-wrap py-1" : "overflow-hidden"
        )}
      >
        {selected.map((option) => (
          <OptionTag
            key={option.id}
            option={option}
            className={multiple && !wrap ? "shrink-0" : undefined}
          />
        ))}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-0">
        <Command
          filter={(_, query, keywords) =>
            keywords
              ?.join(" ")
              .toLocaleLowerCase("id")
              .includes(query.toLocaleLowerCase("id"))
              ? 1
              : 0
          }
        >
          <CommandInput
            placeholder="Cari atau buat pilihan…"
            maxLength={100}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="p-1">
            {options.map((option) => (
              <CommandItem
                key={option.id}
                value={option.id}
                keywords={[option.name]}
                onSelect={() => choose(option.id)}
              >
                <OptionTag option={option} />
                {selected.includes(option) && <CheckIcon className="ml-auto" />}
              </CommandItem>
            ))}
            {name && !exists && (
              <CommandItem
                forceMount
                value="buat"
                onSelect={() => {
                  const option = createOption(name, options)
                  onCreateOption(option)
                  choose(option.id)
                }}
              >
                <PlusIcon /> Buat “{name}”
              </CommandItem>
            )}
            {selected.length > 0 && !name && (
              <CommandItem value="kosongkan" onSelect={() => choose(null)}>
                <XIcon /> Kosongkan
              </CommandItem>
            )}
            {options.length === 0 && !name && (
              <p className="p-2 text-xs text-muted-foreground">
                Ketik nama untuk membuat pilihan.
              </p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
