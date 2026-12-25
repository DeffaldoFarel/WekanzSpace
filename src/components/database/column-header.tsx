import { useState } from "react"
import { toast } from "sonner"
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CalendarIcon,
  BellIcon,
  BetweenVerticalEndIcon,
  BetweenVerticalStartIcon,
  ChartPieIcon,
  CircleChevronDownIcon,
  ClockIcon,
  ClockPlusIcon,
  CopyIcon,
  FingerprintIcon,
  EyeOffIcon,
  HashIcon,
  LinkIcon,
  MousePointerClickIcon,
  PaperclipIcon,
  PlusIcon,
  SettingsIcon,
  SigmaIcon,
  SnowflakeIcon,
  SquareArrowOutUpRightIcon,
  SquareCheckIcon,
  TagsIcon,
  Trash2Icon,
  TriangleAlertIcon,
  TypeIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { LiveInput } from "@/components/live-input"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { REMINDER_DAYS } from "@/lib/automation"
import { errorMessage } from "@/lib/baseforge"
import {
  applyConversion,
  deleteColumn,
  duplicateColumn,
  planConversion,
  swapColumn,
  updateDatabase,
  useDatabases,
  useTables,
} from "@/lib/databases"
import {
  OPTION_COLORS,
  addColumn,
  addOption,
  assignableColumns,
  changeColumn,
  changeOption,
  changeView,
  createOption,
  hideColumn,
  insertColumn,
  isChoice,
  isComputed,
  newId,
  placeColumn,
  removeOption,
  uniqueName,
  valueType,
  type Column,
  type ColumnType,
  type Reminder,
  type Conversion,
  type Sort,
  type View,
} from "@/lib/table"
import { reverseColumns } from "@/lib/tables"
import { cn } from "@/lib/utils"
import { optionColors } from "./cell-class"
import {
  InitialValue,
  NumberSettings,
  type Style,
  formatStyles,
  newFormat,
} from "./column-settings"
import { ColumnDialog, type ConfiguredType } from "./computed-dialogs"

const columnTypes: Record<ColumnType, { label: string; icon: LucideIcon }> = {
  title: { label: "Name", icon: TypeIcon },
  text: { label: "Text", icon: TypeIcon },
  number: { label: "Number", icon: HashIcon },
  select: { label: "Select", icon: CircleChevronDownIcon },
  multi: { label: "Multi-select", icon: TagsIcon },
  date: { label: "Date", icon: CalendarIcon },
  checkbox: { label: "Checkbox", icon: SquareCheckIcon },
  url: { label: "URL", icon: LinkIcon },
  file: { label: "File", icon: PaperclipIcon },
  relation: { label: "Relation", icon: SquareArrowOutUpRightIcon },
  rollup: { label: "Rollup", icon: ChartPieIcon },
  formula: { label: "Formula", icon: SigmaIcon },
  button: { label: "Button", icon: MousePointerClickIcon },
  created: { label: "Created time", icon: ClockPlusIcon },
  updated: { label: "Last edited time", icon: ClockIcon },
  serial: { label: "ID", icon: FingerprintIcon },
}
const configuredTypes: ConfiguredType[] = [
  "relation",
  "rollup",
  "formula",
  "button",
]
const settingNames: Partial<Record<ColumnType, string>> = {
  rollup: "Edit rollup",
  formula: "Edit formula",
  button: "Edit button",
}
const isConfigured = (type: ColumnType): type is ConfiguredType =>
  (configuredTypes as ColumnType[]).includes(type)
const automaticTypes: ColumnType[] = ["created", "updated", "serial"]
const simpleTypes = (Object.keys(columnTypes) as ColumnType[]).filter(
  (type) =>
    type !== "title" && !isConfigured(type) && !automaticTypes.includes(type)
)
/** Jenis yang isinya diketik, dan bisa diganti menjadi satu sama lain. */
const convertible: ColumnType[] = simpleTypes.filter((type) => type !== "file")

/** Yang bisa ditambahkan: angka berformat ditawarkan seperti jenis sendiri. */
const newColumns: {
  label: string
  type: ColumnType
  style?: Style
}[] = [...simpleTypes, ...configuredTypes, ...automaticTypes].flatMap(
  (type) => [
    { type, label: columnTypes[type].label },
    ...(type === "number"
      ? Object.entries(formatStyles).map(([style, { label }]) => ({
          type,
          label,
          style: style as Style,
        }))
      : []),
  ]
)

export function ColumnIcon({ type, format }: Pick<Column, "type" | "format">) {
  const Icon =
    (type === "number" &&
      format &&
      format.style !== "average" &&
      format.style !== "year" &&
      formatStyles[format.style].icon) ||
    columnTypes[type].icon
  return <Icon className="size-3.5 shrink-0 text-muted-foreground" />
}

export function AddColumnButton({
  databaseId,
  columns,
  onAdded,
}: {
  databaseId: string
  columns: Column[]
  onAdded: (id: string) => void
}) {
  const [dialog, setDialog] = useState<ConfiguredType | null>(null)
  const add = ({ type, label, style }: (typeof newColumns)[number]) => {
    if (isConfigured(type)) {
      setDialog(type)
      return
    }
    const column: Column = {
      id: newId(),
      name: uniqueName(label, columns),
      type,
      ...(style && { format: newFormat(style) }),
    }
    updateDatabase(databaseId, addColumn(column))
    onAdded(column.id)
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Add column"
          className="flex h-8 w-full items-center px-2 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <PlusIcon className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-40">
          {newColumns.map((kind) => (
            <DropdownMenuItem key={kind.label} onClick={() => add(kind)}>
              <ColumnIcon
                type={kind.type}
                format={kind.style && { style: kind.style }}
              />
              {kind.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ColumnDialog
        type={dialog}
        databaseId={databaseId}
        onClose={() => setDialog(null)}
        onSaved={onAdded}
      />
    </>
  )
}

export function ColumnHeader({
  databaseId,
  view,
  column,
  columns,
  allColumns,
  open,
  onOpenChange,
  onInserted,
}: {
  databaseId: string
  view: View
  column: Column
  /** Hanya yang tampil. */
  columns: Column[]
  allColumns: Column[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Kolom baru di sebelahnya, supaya langsung bisa diberi nama. */
  onInserted: (id: string) => void
}) {
  const sort = view.sorts.find((s) => s.column === column.id)
  const [deleting, setDeleting] = useState(false)
  const [risky, setRisky] = useState<Conversion | null>(null)
  const [settings, setSettings] = useState<ConfiguredType | null>(null)
  const tables = useTables()
  const index = columns.indexOf(column)
  const isTitle = column.type === "title"
  const update = (change: Parameters<typeof updateDatabase>[1]) =>
    updateDatabase(databaseId, change)
  const sortBy = (direction: Sort["direction"]) => {
    update(
      changeView(view.id, () => ({ sorts: [{ column: column.id, direction }] }))
    )
    onOpenChange(false)
  }
  const insert = (side: "left" | "right") => {
    const name = uniqueName(columnTypes.text.label, allColumns)
    const added: Column = { id: newId(), name, type: "text" }
    update(insertColumn(added, side, column.id))
    onInserted(added.id)
  }
  const hide = () => {
    onOpenChange(false)
    update(hideColumn(view.id, column.id, true))
    toast(`“${column.name}” is hidden in this view.`, {
      action: {
        label: "Show",
        onClick: () => update(hideColumn(view.id, column.id, false)),
      },
    })
  }
  const freeze = () => {
    onOpenChange(false)
    const frozen = view.frozen === column.id ? undefined : column.id
    update(changeView(view.id, () => ({ frozen })))
  }
  const duplicate = async () => {
    onOpenChange(false)
    const id = toast.loading("Duplicating column…")
    try {
      await duplicateColumn(databaseId, column.id)
      toast.success(`“${column.name}” was duplicated.`, { id })
    } catch (error) {
      toast.error(errorMessage(error), { id })
    }
  }
  const convert = async (conversion: Conversion) => {
    const id = toast.loading("Changing column type…")
    try {
      await applyConversion(databaseId, column.id, conversion)
      toast.success(
        `“${column.name}” is now a ${columnTypes[conversion.column.type].label} column.`,
        {
          id,
          action: {
            label: "Undo",
            // Isi lamanya masih ada di barisnya, di bawah ID kolom yang lama.
            onClick: () => swapColumn(databaseId, conversion.column.id, column),
          },
        }
      )
    } catch (error) {
      toast.error(errorMessage(error), { id })
    }
  }
  const onConvert = async (type: ColumnType) => {
    try {
      const conversion = await planConversion(databaseId, column, type)
      if (conversion.lost > 0) setRisky(conversion)
      else await convert(conversion)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }
  const place = (before: string | null) => {
    update(placeColumn(column.id, before))
    onOpenChange(false)
  }

  return (
    <>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger
          aria-label={`${column.name} column`}
          className="flex h-8 w-full items-center gap-1.5 px-2 text-xs font-normal text-muted-foreground outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <ColumnIcon {...column} />
          <span className="truncate">{column.name || "Untitled"}</span>
          {column.error && (
            <TriangleAlertIcon
              aria-label={column.error}
              className="size-3 shrink-0 text-destructive"
            />
          )}
          {sort &&
            (sort.direction === "asc" ? (
              <ArrowUpIcon className="size-3 shrink-0" />
            ) : (
              <ArrowDownIcon className="size-3 shrink-0" />
            ))}
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="max-h-(--available-height) w-60 gap-1 overflow-y-auto p-2"
        >
          <LiveInput
            aria-label="Column name"
            maxLength={100}
            value={column.name}
            onFocus={(event) => event.currentTarget.select()}
            onType={(name) => update(changeColumn(column.id, () => ({ name })))}
            onKeyDown={(event) => {
              if (event.key === "Enter") onOpenChange(false)
            }}
            className="mb-1"
          />
          {column.error && (
            <p className="px-1 py-1 text-destructive">{column.error}</p>
          )}
          {column.type === "relation" && !column.error && (
            <p className="px-1 py-1 text-muted-foreground">
              Linked to “{tables.title(column.relation!.table)}”
            </p>
          )}
          {column.type === "date" && (
            <ReminderSettings
              databaseId={databaseId}
              column={column}
              columns={allColumns}
            />
          )}
          {settingNames[column.type] && (
            <Item
              onClick={() => {
                onOpenChange(false)
                setSettings(column.type as ConfiguredType)
              }}
            >
              <SettingsIcon />
              {settingNames[column.type]}
            </Item>
          )}
          {convertible.includes(column.type) && (
            <label className="mb-1 flex items-center justify-between gap-2 px-1 text-muted-foreground">
              Type
              <NativeSelect
                size="sm"
                aria-label="Column type"
                className="w-36 text-foreground"
                value={column.type}
                onChange={(event) => {
                  onOpenChange(false)
                  void onConvert(event.target.value as ColumnType)
                }}
              >
                {convertible.map((type) => (
                  <NativeSelectOption key={type} value={type}>
                    {columnTypes[type].label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          )}
          {column.type === "serial" && (
            <label className="mb-1 flex items-center justify-between gap-2 px-1 text-muted-foreground">
              Prefix
              <LiveInput
                aria-label="Prefix"
                placeholder="TASK"
                maxLength={20}
                value={column.prefix ?? ""}
                onType={(prefix) =>
                  update(
                    changeColumn(column.id, () => ({
                      prefix: prefix.trim() || undefined,
                    }))
                  )
                }
                className="h-6 w-36 text-foreground"
              />
            </label>
          )}
          {valueType(column) === "number" && column.type !== "serial" && (
            <NumberSettings databaseId={databaseId} column={column} />
          )}
          {isChoice(column.type) && (
            <Options databaseId={databaseId} column={column} />
          )}
          {assignableColumns([column]).length > 0 && (
            <InitialValue databaseId={databaseId} column={column} />
          )}
          {column.type !== "button" && (
            <>
              <Item onClick={() => sortBy("asc")}>
                <ArrowUpIcon /> Sort ascending
              </Item>
              <Item onClick={() => sortBy("desc")}>
                <ArrowDownIcon /> Sort descending
              </Item>
            </>
          )}
          <Item onClick={freeze}>
            <SnowflakeIcon />
            {view.frozen === column.id ? "Unfreeze" : "Freeze up to here"}
          </Item>
          {!isTitle && (
            <Item onClick={hide}>
              <EyeOffIcon /> Hide
            </Item>
          )}
          <Separator />
          {!isTitle && (
            <Item onClick={() => insert("left")}>
              <BetweenVerticalEndIcon /> Insert left
            </Item>
          )}
          <Item onClick={() => insert("right")}>
            <BetweenVerticalStartIcon /> Insert right
          </Item>
          {!isTitle && (
            <>
              {/* Sisi balik relasi milik tabel seberang, jadi tidak disalin. */}
              {!column.relation?.column && (
                <Item onClick={() => void duplicate()}>
                  <CopyIcon /> Duplicate
                </Item>
              )}
              <Separator />
              <Item
                disabled={index <= 1}
                onClick={() => place(columns[index - 1].id)}
              >
                <ArrowLeftIcon /> Move left
              </Item>
              <Item
                disabled={index === columns.length - 1}
                onClick={() => place(columns[index + 2]?.id ?? null)}
              >
                <ArrowRightIcon /> Move right
              </Item>
              <Item
                className="text-destructive"
                onClick={() => {
                  onOpenChange(false)
                  setDeleting(true)
                }}
              >
                <Trash2Icon /> Delete column
              </Item>
            </>
          )}
        </PopoverContent>
      </Popover>
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete column “{column.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              <DeleteWarning databaseId={databaseId} column={column} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setDeleting(false)
                deleteColumn(databaseId, column.id)
              }}
            >
              Delete column
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={risky !== null}
        onOpenChange={(next) => !next && setRisky(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Change the type of “{column.name}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {risky?.lost === 1
                ? "1 cell contains"
                : `${risky?.lost} cells contain`}{" "}
              text that can’t be fully converted to{" "}
              {risky && columnTypes[risky.column.type].label}, so they’ll be
              emptied or shortened.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (risky) void convert(risky)
                setRisky(null)
              }}
            >
              Change type
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ColumnDialog
        type={settings}
        databaseId={databaseId}
        column={column}
        onClose={() => setSettings(null)}
      />
    </>
  )
}

const Separator = () => <div className="-mx-2 my-0.5 border-t" />

/** Kapan tanggal di kolom ini diingatkan, dan kapan tidak perlu lagi. */
function ReminderSettings({
  databaseId,
  column,
  columns,
}: {
  databaseId: string
  column: Column
  columns: Column[]
}) {
  const { reminder } = column
  const change = (next: Column["reminder"]) =>
    updateDatabase(
      databaseId,
      changeColumn(column.id, () => ({ reminder: next }))
    )
  // Tanda selesai: sebuah pilihan, atau kolom yang tercentang.
  type Ending = { unless: Reminder["unless"]; label: string }
  const endings = columns.flatMap((c): Ending[] =>
    c.type === "checkbox"
      ? [{ unless: { column: c.id, value: true }, label: c.name }]
      : isChoice(c.type)
        ? (c.options ?? []).map((o) => ({
            unless: { column: c.id, value: o.id },
            label: `${c.name}: ${o.name}`,
          }))
        : []
  )
  const key = (unless: Reminder["unless"]) =>
    unless ? `${unless.column}/${unless.value}` : ""
  return (
    <div className="mb-1 flex flex-col gap-1 px-1 text-muted-foreground">
      <label className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <BellIcon className="size-3.5" /> Remind
        </span>
        <NativeSelect
          size="sm"
          aria-label="Remind"
          className="w-36 text-foreground"
          value={reminder ? String(reminder.days) : ""}
          onChange={(event) => {
            const { value } = event.target
            change(
              value === "" ? undefined : { ...reminder, days: Number(value) }
            )
          }}
        >
          <NativeSelectOption value="">Never</NativeSelectOption>
          {REMINDER_DAYS.map(([days, label]) => (
            <NativeSelectOption key={days} value={String(days)}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {reminder && endings.length > 0 && (
        <label className="flex items-center justify-between gap-2">
          Except
          <NativeSelect
            size="sm"
            aria-label="Except when"
            className="w-36 text-foreground"
            value={key(reminder.unless)}
            onChange={(event) =>
              change({
                days: reminder.days,
                unless: endings.find(
                  ({ unless }) => key(unless) === event.target.value
                )?.unless,
              })
            }
          >
            <NativeSelectOption value="">–</NativeSelectOption>
            {endings.map(({ unless, label }) => (
              <NativeSelectOption key={key(unless)} value={key(unless)}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      )}
    </div>
  )
}

function DeleteWarning({
  databaseId,
  column,
}: {
  databaseId: string
  column: Column
}) {
  const tables = useTables()
  const [reverse] = reverseColumns(
    useDatabases().data ?? [],
    databaseId,
    column.id
  )
  if (column.type === "button") {
    return "Values in columns changed by this button are kept."
  }
  if (column.type === "serial") {
    return "Every row loses its number. A new ID column starts again from 1."
  }
  if (isComputed(column)) {
    return "Only the calculated values are lost. The source column doesn’t change."
  }
  if (column.relation?.column) {
    return `The relation stays in the “${tables.title(column.relation.table)}” table.`
  }
  return `This column’s values in every row will be lost${reverse ? `, along with the “${reverse.column.name}” column in the “${tables.title(reverse.table)}” table` : ""}. This can’t be undone.`
}

const Item = ({ className, ...props }: React.ComponentProps<typeof Button>) => (
  <Button
    variant="ghost"
    size="sm"
    className={cn("w-full justify-start gap-2 font-normal", className)}
    {...props}
  />
)

function Options({
  databaseId,
  column,
}: {
  databaseId: string
  column: Column
}) {
  const [name, setName] = useState("")
  const options = column.options ?? []
  return (
    <div className="mb-1 flex flex-col gap-1 border-y py-2">
      <p className="px-1 text-muted-foreground">Options</p>
      <div className="flex max-h-48 flex-col gap-1 overflow-y-auto">
        {options.map((option) => (
          <div key={option.id} className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Change color of ${option.name}`}
              title="Change color"
              className={cn("size-6 shrink-0", optionColors[option.color])}
              onClick={() => {
                const next =
                  (OPTION_COLORS.indexOf(option.color) + 1) %
                  OPTION_COLORS.length
                updateDatabase(
                  databaseId,
                  changeOption(column.id, option.id, {
                    color: OPTION_COLORS[next],
                  })
                )
              }}
            />
            <LiveInput
              aria-label={`Name of option ${option.name}`}
              maxLength={100}
              value={option.name}
              onType={(name) =>
                updateDatabase(
                  databaseId,
                  changeOption(column.id, option.id, { name })
                )
              }
              className="h-6"
            />
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Delete option ${option.name}`}
              onClick={() =>
                updateDatabase(databaseId, removeOption(column.id, option.id))
              }
            >
              <XIcon />
            </Button>
          </div>
        ))}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          updateDatabase(
            databaseId,
            addOption(column.id, createOption(name.trim(), options))
          )
          setName("")
        }}
      >
        <Input
          aria-label="New option"
          placeholder="Add an option, then Enter"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-6"
        />
      </form>
    </div>
  )
}
