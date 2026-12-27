import { Fragment, useState } from "react"
import { toast } from "sonner"
import { toastUndo } from "@/components/undo-toast"
import { asOne } from "@/lib/undo"
import {
  BellIcon,
  BookmarkIcon,
  CopyIcon,
  HashIcon,
  SettingsIcon,
  Trash2Icon,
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
import { Option, Select } from "@/components/select"
import { Popover, PopoverContent } from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import { REMINDER_DAYS } from "@/lib/automation"
import { errorMessage } from "@/lib/baseforge"
import {
  applyConversion,
  deleteColumn,
  duplicateColumn,
  planConversion,
  updateDatabase,
  useDatabases,
  useTables,
} from "@/lib/databases"
import {
  assignableColumns,
  changeColumn,
  displayColumn,
  isChoice,
  isComputed,
  setDisplayColumn,
  setStatus,
  statusOf,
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
import {
  AppearanceSettings,
  DateSettings,
  InitialValue,
  NumberSettings,
  DisableIf,
  RelationSettings,
  hasAppearance,
} from "./column-settings"
import { convertibleTypes, kindOf } from "./column-types"
import { ColumnDialog, type ConfiguredType } from "./computed-dialogs"
import { OptionList } from "./option-list"

const settingNames: Partial<Record<ColumnType, string>> = {
  rollup: "Edit rollup",
  formula: "Edit formula",
  button: "Edit button",
}

/** Jenis yang bisa dipilih di menunya. Status adalah pilihan yang bertahap. */
type Kind = Pick<Column, "type" | "status">
const kinds = convertibleTypes.flatMap((type): Kind[] =>
  type === "select" ? [{ type }, { type, status: true }] : [{ type }]
)

/** Ketikannya disimpan di sini dulu; lihat LiveInput. */
function Description({
  value,
  onType,
}: {
  value: string
  onType: (text: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Textarea
      aria-label="Column description"
      placeholder="Add a description"
      rows={1}
      maxLength={500}
      value={draft ?? value}
      onChange={(event) => {
        setDraft(event.target.value)
        onType(event.target.value)
      }}
      onBlur={() => setDraft(null)}
      className="mb-1 max-h-32 min-h-0 border-transparent px-1 py-1 text-muted-foreground hover:border-input focus-visible:text-foreground"
    />
  )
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
      await asOne(() => applyConversion(databaseId, column.id, conversion))
      toastUndo(
        `“${column.name}” is now a ${kindOf(conversion.column).label} column.`,
        { id, success: true }
      )
    } catch (error) {
      toast.error(errorMessage(error), { id })
    }
  }
  const onConvert = async ({
    type,
    status = false,
  }: (typeof kinds)[number]) => {
    // Status dan pilihan biasa berisi hal yang sama.
    if (type === column.type) return update(setStatus(column.id, status))
    try {
      const conversion = await planConversion(databaseId, column, type)
      if (status) {
        Object.assign(conversion.column, statusOf(conversion.column, true))
      }
      if (conversion.lost > 0) setRisky(conversion)
      else await convert(conversion)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const holds = valueType(column)
  const dated = holds === "date"
  const styled = hasAppearance(holds)
  const linked = column.type === "relation" && !column.error
  const numeric = valueType(column) === "number" && column.type !== "serial"
  // Hasil hitungan hanya bisa diatur cara tampilnya.
  const formatOnly = isComputed(column) && column.type !== "serial"
  const editable =
    dated ||
    styled ||
    linked ||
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
          {dated && <DateSettings databaseId={databaseId} column={column} />}
          {styled && (
            <AppearanceSettings
              databaseId={databaseId}
              column={column}
              type={holds}
            />
          )}
          {linked && (
            <RelationSettings databaseId={databaseId} column={column} />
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
            <OptionList databaseId={databaseId} column={column} />
          )}
          {assignableColumns([column]).length > 0 && (
            <InitialValue databaseId={databaseId} column={column} />
          )}
          {column.type === "checkbox" && (
            <DisableIf databaseId={databaseId} column={column} />
          )}
        </>
      ),
    },
    type: convertible && {
      label: "Column type",
      content: (
        <div className="-mx-1">
          {kinds.map((kind) => {
            const { label, icon: Icon } = kindOf(kind)
            const active = label === kindOf(column).label
            return (
              <Choice
                key={label}
                icon={<Icon />}
                label={label}
                active={active}
                onClick={() => {
                  close()
                  if (!active) void onConvert(kind)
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
            <SettingsIcon /> {dialogName}…
          </MenuItem>
        )}
        {all.settings && (
          <MenuItem more onClick={() => show("settings")}>
            {numeric && formatOnly ? <HashIcon /> : <SettingsIcon />}
            {all.settings.label}
          </MenuItem>
        )}
        {convertible && (
          <MenuItem
            more
            detail={kindOf(column).label}
            onClick={() => show("type")}
          >
            <ColumnIcon type={column.type} status={column.status} /> Column type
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
        {moves}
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
              />
              <Description
                key={column.id}
                value={column.description ?? ""}
                onType={(text) =>
                  update(
                    changeColumn(column.id, () => ({
                      description: text.trim() ? text : undefined,
                    }))
                  )
                }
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
                toastUndo(`Column “${column.name}” deleted.`)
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
              {risky && kindOf(risky.column).label}, so they’ll be emptied or
              shortened.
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
        <Select
          size="sm"
          aria-label="Remind"
          className="w-36 text-foreground"
          value={reminder ? String(reminder.days) : ""}
          onChange={(value) => {
            change(
              value === "" ? undefined : { ...reminder, days: Number(value) }
            )
          }}
        >
          <Option value="">Never</Option>
          {REMINDER_DAYS.map(([days, label]) => (
            <Option key={days} value={String(days)}>
              {label}
            </Option>
          ))}
        </Select>
      </label>
      {reminder && endings.length > 0 && (
        <label className="flex items-center justify-between gap-2">
          Except
          <Select
            size="sm"
            aria-label="Except when"
            className="w-36 text-foreground"
            value={key(reminder.unless)}
            onChange={(next) =>
              change({
                days: reminder.days,
                unless: endings.find(({ unless }) => key(unless) === next)
                  ?.unless,
              })
            }
          >
            <Option value="">–</Option>
            {endings.map(({ unless, label }) => (
              <Option key={key(unless)} value={key(unless)}>
                {label}
              </Option>
            ))}
          </Select>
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
  return `This column’s values in every row are deleted too${reverse ? `, along with the “${reverse.column.name}” column in the “${tables.title(reverse.table)}” table` : ""}. You can undo this while the page stays open.`
}
