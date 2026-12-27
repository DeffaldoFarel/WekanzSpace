import { useRef, useState } from "react"
import { toast } from "sonner"
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BetweenVerticalEndIcon,
  BetweenVerticalStartIcon,
  BookmarkIcon,
  ChevronDownIcon,
  EyeOffIcon,
  LayersIcon,
  ListFilterIcon,
  PlusIcon,
  SigmaIcon,
  SnowflakeIcon,
  TriangleAlertIcon,
  InfoIcon,
} from "lucide-react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { updateDatabase, useTables } from "@/lib/databases"
import { groupColumns, groupings } from "@/lib/groups"
import { calculationsFor } from "@/lib/summary"
import {
  activeFilters,
  addColumn,
  allFilters,
  changeView,
  dataColumns,
  displayColumn,
  hideColumn,
  insertColumn,
  newFilter,
  newId,
  placeColumn,
  statusColumn,
  uniqueName,
  type Column,
  type ColumnType,
  type Sort,
  type View,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { type Style, formatStyles, newFormat } from "./column-settings"
import { useColumnDrag } from "./column-drag"
import { ColumnIcon } from "./column-icon"
import { ColumnMenu } from "./column-menu"
import { Choice, MenuItem } from "./menu-parts"
import { chooseCalculation } from "./table-footer"
import { SearchMenu, type SearchItem } from "./search-menu"
import { FilterPanel } from "./view-controls"
import {
  automaticTypes,
  columnTypes,
  kindOf,
  configuredTypes,
  isConfigured,
  simpleTypes,
} from "./column-types"
import { ColumnDialog, type ConfiguredType } from "./computed-dialogs"
import { isTouch } from "./row-menu"
import { useTableLock } from "./table-lock"

type NewColumn = SearchItem & {
  type: ColumnType
  style?: Style
  status?: boolean
}

/** Sebutan lain dan penjelasan jenis yang namanya belum tentu dikenal. */
const about: Partial<Record<ColumnType, Pick<SearchItem, "also" | "hint">>> = {
  text: { also: "string note" },
  number: { also: "integer decimal" },
  select: { also: "option choice dropdown" },
  multi: { also: "tags labels options" },
  date: { also: "time day reminder deadline" },
  checkbox: { also: "yes no done tick" },
  url: { also: "link website address" },
  email: { also: "mail address contact" },
  phone: { also: "telephone number mobile contact whatsapp" },
  file: { also: "image photo attachment pdf" },
  relation: { also: "link lookup table", hint: "Rows of a table" },
  rollup: { also: "lookup sum count total", hint: "From related rows" },
  formula: { also: "calculate math", hint: "Calculated" },
  button: { also: "action automation", hint: "Runs actions" },
  created: { also: "date added" },
  updated: { also: "date modified changed" },
  serial: { also: "number unique auto increment", hint: "1, 2, 3…" },
}
const ofType = (type: ColumnType): NewColumn => ({
  id: type,
  type,
  label: columnTypes[type].label,
  icon: <ColumnIcon type={type} />,
  ...about[type],
})
const ofStatus: NewColumn = {
  id: "status",
  type: "select",
  status: true,
  label: kindOf({ type: "select", status: true }).label,
  icon: <ColumnIcon type="select" status />,
  also: "stage progress todo done workflow",
}
/** Yang bisa ditambahkan: angka berformat ditawarkan seperti jenis sendiri. */
const newColumns: { name: string; items: NewColumn[] }[] = [
  {
    name: "Basic",
    items: simpleTypes.flatMap((type) =>
      type === "select" ? [ofType(type), ofStatus] : ofType(type)
    ),
  },
  {
    name: "Numbers",
    items: Object.entries(formatStyles).map(([key, { label }]) => {
      const style = key as Style
      return {
        id: `number:${style}`,
        type: "number",
        style,
        label,
        icon: <ColumnIcon type="number" format={{ style }} />,
        also: "number format",
      }
    }),
  },
  { name: "Linked and calculated", items: configuredTypes.map(ofType) },
  { name: "Filled automatically", items: automaticTypes.map(ofType) },
]

/** Nama yang panjang dipotong setelah sekian baris; 0 berarti tidak dipotong. */
const nameClass = (lines = 1) =>
  lines === 1
    ? "truncate"
    : cn("my-1.5 min-w-0 wrap-break-word", lines === 2 && "line-clamp-2")

export function AddColumnButton({
  databaseId,
  columns,
  onAdded,
  trigger,
}: {
  databaseId: string
  columns: Column[]
  onAdded: (id: string) => void
  /** Pengganti tombol tambah di ujung judul tabel. */
  trigger?: React.ReactElement
}) {
  const [dialog, setDialog] = useState<ConfiguredType | null>(null)
  const [open, setOpen] = useState(false)
  // Menu kolom barunya langsung terbuka; fokusnya jangan direbut lagi.
  const added = useRef(false)
  const add = ({ type, label, style, status }: NewColumn) => {
    added.current = true
    setOpen(false)
    if (isConfigured(type)) {
      setDialog(type)
      return
    }
    const column: Column = {
      id: newId(),
      name: uniqueName(label, columns),
      type,
      ...(style && { format: newFormat(style) }),
      // Tempat untuk menggesernya, selain angkanya.
      ...(style === "slider" && { width: 180 }),
      ...(status && { status, options: statusColumn().options }),
    }
    updateDatabase(databaseId, addColumn(column))
    onAdded(column.id)
  }
  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          added.current = false
          setOpen(next)
        }}
      >
        {trigger ? (
          <PopoverTrigger render={trigger} />
        ) : (
          <PopoverTrigger
            aria-label="Add column"
            className="flex h-8 w-full items-center px-2 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <PlusIcon className="size-4" />
          </PopoverTrigger>
        )}
        <PopoverContent
          align="start"
          finalFocus={() => !added.current}
          className="w-64 gap-0 p-0"
        >
          <SearchMenu
            label="Search column types"
            empty="No matching column types."
            groups={newColumns}
            onSelect={add}
          />
        </PopoverContent>
      </Popover>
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
  picked,
  onSelect,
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
  /** Seluruh kolomnya sedang dipilih. */
  picked: boolean
  /** Pilih seluruh kolomnya. False bila tabelnya masih kosong. */
  onSelect: (extend: boolean) => boolean
}) {
  const sort = view.sorts.find((s) => s.column === column.id)
  const lock = useTableLock()
  const { setDragRef, listeners, isDragging } = useColumnDrag(column)
  const index = columns.indexOf(column)
  const isTitle = column.type === "title"
  const tables = useTables()
  const problem = column.error ?? tables.off(databaseId, column)?.error
  const update = (change: Parameters<typeof updateDatabase>[1]) =>
    updateDatabase(databaseId, change)
  /** Memilih urutan yang sedang berlaku melepasnya lagi. */
  const sortBy = (direction: Sort["direction"]) => {
    const sorts =
      sort?.direction === direction ? [] : [{ column: column.id, direction }]
    update(changeView(view.id, () => ({ sorts })))
    onOpenChange(false)
  }
  const filters = activeFilters(view, allColumns).filter(
    (f) => f.column === column.id
  ).length
  const filter = (show: (panel: string) => void) => {
    // Syarat kolom ini langsung tersedia, tinggal diisi.
    if (!allFilters(view.filters).some((f) => f.column === column.id)) {
      update(
        changeView(view.id, ({ filters }) => ({
          filters: [...filters, newFilter(column)],
        }))
      )
    }
    show("filter")
  }
  const grouped = groupings(view, allColumns)[0]?.column.id === column.id
  const group = () => {
    onOpenChange(false)
    update(
      changeView(view.id, () => ({
        column: grouped ? "" : column.id,
        subgroup: undefined,
        groupOrder: undefined,
        collapsed: [],
      }))
    )
  }
  const calculations =
    column.type === "button" || column.error ? [] : calculationsFor(column)
  const calculation = view.calculations?.[column.id] ?? null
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
  const place = (before: string | null) => {
    update(placeColumn(view.id, column.id, before))
    onOpenChange(false)
  }

  return (
    <>
      <ColumnMenu
        databaseId={databaseId}
        column={column}
        allColumns={allColumns}
        open={open}
        onOpenChange={onOpenChange}
        trigger={
          <PopoverTrigger
            ref={setDragRef}
            {...listeners}
            onContextMenu={(event) => {
              event.preventDefault()
              if (!lock.setup) onOpenChange(true)
            }}
            onClick={(event) => {
              // Papan ketik, layar sentuh, dan tabel yang masih kosong langsung
              // membuka menunya, karena di sana tidak ada klik kanan atau isinya.
              const pointed = event.detail > 0 && !isTouch(event)
              if (lock.setup) {
                onSelect(event.shiftKey)
                event.preventBaseUIHandler()
              } else if (pointed && !open && onSelect(event.shiftKey)) {
                event.preventBaseUIHandler()
              }
            }}
            aria-label={`${column.name} column`}
            data-tip={column.description}
            aria-haspopup={lock.setup ? undefined : "dialog"}
            className={cn(
              "flex h-full min-h-8 w-full items-center gap-1.5 px-2 text-left text-sm font-normal text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset enabled:hover:bg-muted",
              open && "bg-muted",
              picked &&
                "bg-[color-mix(in_oklab,var(--color-blue-500)_30%,transparent)] text-foreground enabled:hover:bg-[color-mix(in_oklab,var(--color-blue-500)_30%,transparent)]",
              isDragging && "bg-muted opacity-50"
            )}
          >
            {column.id === displayColumn(allColumns)?.id ? (
              <BookmarkIcon
                aria-label="Display column"
                className="size-3.5 shrink-0"
              />
            ) : (
              <ColumnIcon {...column} />
            )}
            <span className={nameClass(view.nameLines)}>
              {column.name || "Untitled"}
            </span>
            {column.description && (
              <InfoIcon aria-hidden className="size-3 shrink-0 opacity-60" />
            )}
            {problem && (
              <TriangleAlertIcon
                aria-label={problem}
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
        }
        moves={
          <>
            <MenuItem
              disabled={index === 0}
              onClick={() => place(columns[index - 1].id)}
            >
              <ArrowLeftIcon /> Move left
            </MenuItem>
            <MenuItem
              disabled={index === columns.length - 1}
              onClick={() => place(columns[index + 2]?.id ?? null)}
            >
              <ArrowRightIcon /> Move right
            </MenuItem>
          </>
        }
        order={
          column.type === "button"
            ? undefined
            : (show) => (
                <>
                  <MenuItem
                    more
                    detail={filters || null}
                    onClick={() => filter(show)}
                  >
                    <ListFilterIcon /> Filter
                  </MenuItem>
                  <MenuItem
                    active={sort?.direction === "asc"}
                    onClick={() => sortBy("asc")}
                  >
                    <ArrowUpIcon /> Sort ascending
                  </MenuItem>
                  <MenuItem
                    active={sort?.direction === "desc"}
                    onClick={() => sortBy("desc")}
                  >
                    <ArrowDownIcon /> Sort descending
                  </MenuItem>
                  {groupColumns([column]).length > 0 && (
                    <MenuItem active={grouped} onClick={group}>
                      <LayersIcon /> Group by this column
                    </MenuItem>
                  )}
                </>
              )
        }
        insert={
          <>
            <MenuItem onClick={() => insert("left")}>
              <BetweenVerticalEndIcon /> Insert left
            </MenuItem>
            <MenuItem onClick={() => insert("right")}>
              <BetweenVerticalStartIcon /> Insert right
            </MenuItem>
          </>
        }
        look={(show) => (
          <>
            {calculations.length > 0 && (
              <MenuItem
                more
                detail={calculations.find(([id]) => id === calculation)?.[1]}
                onClick={() => show("calculate")}
              >
                <SigmaIcon /> Calculate
              </MenuItem>
            )}
            {!isTitle && (
              <MenuItem onClick={hide}>
                <EyeOffIcon /> Hide
              </MenuItem>
            )}
            <MenuItem onClick={freeze}>
              <SnowflakeIcon />
              {view.frozen === column.id ? "Unfreeze" : "Freeze up to here"}
            </MenuItem>
          </>
        )}
        panels={{
          filter: {
            label: "Filter",
            wide: true,
            content: (
              <FilterPanel
                databaseId={databaseId}
                view={view}
                columns={dataColumns(allColumns)}
              />
            ),
          },
          calculate: {
            label: "Calculate",
            content: (
              <div className="-mx-1">
                {[[null, "None"] as const, ...calculations].map(
                  ([id, label]) => (
                    <Choice
                      key={label}
                      label={label}
                      active={id === calculation}
                      onClick={() => {
                        onOpenChange(false)
                        chooseCalculation(databaseId, view.id, column.id, id)
                      }}
                    />
                  )
                )}
              </div>
            ),
          },
        }}
      />
      {!lock.setup && !open && (
        <button
          type="button"
          // Dari papan ketik, Enter di judulnya membuka menu yang sama.
          tabIndex={-1}
          aria-label={`Open menu of ${column.name}`}
          data-tip="Column menu"
          className="absolute inset-y-0 right-1.5 my-auto flex size-5 items-center justify-center bg-muted text-muted-foreground opacity-0 outline-none group-hover/column:opacity-100 hover:text-foreground pointer-coarse:hidden"
          onClick={() => onOpenChange(true)}
          onContextMenu={(event) => {
            event.preventDefault()
            onOpenChange(true)
          }}
        >
          <ChevronDownIcon className="size-3.5" />
        </button>
      )}
    </>
  )
}
