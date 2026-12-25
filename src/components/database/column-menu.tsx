import { Fragment, useState } from "react"
import { toast } from "sonner"
import {
  BellIcon,
  BookmarkIcon,
  CopyIcon,
  HashIcon,
  SettingsIcon,
  Trash2Icon,
  XIcon,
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
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Popover, PopoverContent } from "@/components/ui/popover"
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
  addOption,
  assignableColumns,
  changeColumn,
  changeOption,
  createOption,
  displayColumn,
  isChoice,
  isComputed,
  removeOption,
  setDisplayColumn,
  valueType,
  type Column,
  type ColumnType,
  type Conversion,
  type Reminder,
} from "@/lib/table"
import { reverseColumns } from "@/lib/tables"
import { cn } from "@/lib/utils"
import { ColumnIcon } from "./column-icon"
import { Choice, MenuBack, MenuItem, MenuSeparator } from "./menu-parts"
import { optionColors } from "./cell-class"
import { InitialValue, NumberSettings } from "./column-settings"
import { columnTypes, convertibleTypes } from "./column-types"
import { ColumnDialog, type ConfiguredType } from "./computed-dialogs"

const settingNames: Partial<Record<ColumnType, string>> = {
  rollup: "Edit rollup",
  formula: "Edit formula",
  button: "Edit button",
}

/** Bagian menu yang bisa membuka salah satu `panels`. */
type Section = (show: (panel: string) => void) => React.ReactNode
type Panel = {
  label: string
  content: React.ReactNode
  /** Isinya butuh tempat lebih lebar. */
  wide?: boolean
}

/** Pengaturan sebuah kolom, dari judulnya di tabel atau namanya di baris. */
export function ColumnMenu({
  databaseId,
  column,
  allColumns,
  open,
  onOpenChange,
  trigger,
  order,
  insert,
  moves,
  look,
  panels = {},
}: {
  databaseId: string
  column: Column
  allColumns: Column[]
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: React.ReactNode
  /** Menyaring, mengurutkan, dan mengelompokkan menurut kolom ini. */
  order?: Section
  /** Menambah kolom di sebelahnya. */
  insert?: React.ReactNode
  /** Memindahkannya di tempatnya. */
  moves: React.ReactNode
  /** Tampil tidaknya, dan hitungannya. */
  look: Section
  /** Isi baris yang dibuka lewat `show`. */
  panels?: Record<string, Panel>
}) {
  const [deleting, setDeleting] = useState(false)
  const [risky, setRisky] = useState<Conversion | null>(null)
  const [settings, setSettings] = useState<ConfiguredType | null>(null)
  const [panel, setPanel] = useState<string | null>(null)
  const [popup, setPopup] = useState<HTMLDivElement | null>(null)
  // Isinya berganti ukuran, tetapi menunya tidak boleh pindah ke seberang judul.
  const [side, setSide] = useState<"top" | "bottom">("bottom")
  const show = (next: string | null) => {
    setSide(popup?.dataset.side === "top" ? "top" : "bottom")
    setPanel(next)
  }
  // Selalu mulai dari daftarnya, juga bila dibuka dari luar.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setPanel(null)
      setSide("bottom")
    }
  }
  const tables = useTables()
  const update = (change: Parameters<typeof updateDatabase>[1]) =>
    updateDatabase(databaseId, change)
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

  const numeric = valueType(column) === "number" && column.type !== "serial"
  // Hasil hitungan hanya bisa diatur cara tampilnya.
  const formatOnly = isComputed(column) && column.type !== "serial"
  const editable =
    column.type === "date" ||
    column.type === "serial" ||
    numeric ||
    isChoice(column.type) ||
    assignableColumns([column]).length > 0
  const convertible = convertibleTypes.includes(column.type)
  const dialogName = settingNames[column.type]
  const close = () => onOpenChange(false)
  const all: Record<string, Panel | false> = {
    settings: editable && {
      label: formatOnly ? "Format" : "Edit column",
      content: (
        <>
          {numeric && (
            <NumberSettings databaseId={databaseId} column={column} />
          )}
          {column.type === "date" && (
            <ReminderSettings
              databaseId={databaseId}
              column={column}
              columns={allColumns}
            />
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
          {isChoice(column.type) && (
            <Options databaseId={databaseId} column={column} />
          )}
          {assignableColumns([column]).length > 0 && (
            <InitialValue databaseId={databaseId} column={column} />
          )}
        </>
      ),
    },
    type: convertible && {
      label: "Column type",
      content: (
        <div className="-mx-1">
          {convertibleTypes.map((type) => {
            const { label, icon: Icon } = columnTypes[type]
            return (
              <Choice
                key={type}
                icon={<Icon />}
                label={label}
                active={type === column.type}
                onClick={() => {
                  close()
                  if (type !== column.type) void onConvert(type)
                }}
              />
            )
          })}
        </div>
      ),
    },
    ...panels,
  }
  const current = panel !== null && all[panel]

  /** Urutannya: kolomnya sendiri, isinya, letaknya, tampilannya, membuangnya. */
  const sections = [
    (dialogName || editable || convertible) && (
      <>
        {dialogName && (
          <MenuItem
            onClick={() => {
              close()
              setSettings(column.type as ConfiguredType)
            }}
          >
            <SettingsIcon /> {dialogName}
          </MenuItem>
        )}
        {all.settings && (
          <MenuItem more onClick={() => show("settings")}>
            {formatOnly ? <HashIcon /> : <SettingsIcon />}
            {all.settings.label}
          </MenuItem>
        )}
        {convertible && (
          <MenuItem
            more
            detail={columnTypes[column.type].label}
            onClick={() => show("type")}
          >
            <ColumnIcon type={column.type} /> Column type
          </MenuItem>
        )}
      </>
    ),
    order?.(show),
    (insert || column.type !== "title") && (
      <>
        {insert}
        {/* Sisi balik relasi milik tabel seberang, jadi tidak disalin. */}
        {column.type !== "title" && !column.relation?.column && (
          <MenuItem onClick={() => void duplicate()}>
            <CopyIcon /> Duplicate
          </MenuItem>
        )}
        {column.type !== "title" && moves}
      </>
    ),
    <>
      {look(show)}
      {column.type !== "button" &&
        column.id !== displayColumn(allColumns)?.id && (
          <MenuItem
            onClick={() => {
              close()
              update(setDisplayColumn(column.id))
            }}
          >
            <BookmarkIcon /> Set as display column
          </MenuItem>
        )}
    </>,
    column.type !== "title" && (
      <MenuItem
        className="text-destructive"
        onClick={() => {
          close()
          setDeleting(true)
        }}
      >
        <Trash2Icon /> Delete column
      </MenuItem>
    ),
  ].filter(Boolean)

  return (
    <>
      <Popover open={open} onOpenChange={onOpenChange}>
        {trigger}
        <PopoverContent
          ref={setPopup}
          align="start"
          side={side}
          aria-label={current ? current.label : undefined}
          className={cn(
            "max-h-(--available-height) max-w-[95vw] overflow-y-auto p-2",
            current ? "gap-2" : "gap-1",
            !current ? "w-60" : current.wide ? "w-[31rem]" : "w-72"
          )}
        >
          {current ? (
            <>
              <MenuBack
                key={panel}
                aria-label="Back to column menu"
                className="-mt-0.5 w-fit px-1 font-medium"
                onClick={() => show(null)}
              >
                {current.label}
              </MenuBack>
              {current.content}
            </>
          ) : (
            <>
              <LiveInput
                aria-label="Column name"
                maxLength={100}
                value={column.name}
                onFocus={(event) => event.currentTarget.select()}
                onType={(name) =>
                  update(changeColumn(column.id, () => ({ name })))
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") close()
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
              {sections.map((section, index) => (
                <Fragment key={index}>
                  {index > 0 && <MenuSeparator />}
                  <div>{section}</div>
                </Fragment>
              ))}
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
    <div className="mb-1 flex flex-col gap-1 border-b pb-2">
      <p className="px-1 text-muted-foreground">Options</p>
      <div className="flex max-h-48 flex-col gap-1 overflow-y-auto">
        {options.map((option) => (
          <div key={option.id} className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Change color of ${option.name}`}
              data-tip="Change color"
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
