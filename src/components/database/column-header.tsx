import { useState } from "react"
import { toast } from "sonner"
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BetweenVerticalEndIcon,
  BetweenVerticalStartIcon,
  EyeOffIcon,
  LayersIcon,
  ListFilterIcon,
  PlusIcon,
  SigmaIcon,
  SnowflakeIcon,
  TriangleAlertIcon,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PopoverTrigger } from "@/components/ui/popover"
import { updateDatabase } from "@/lib/databases"
import { groupColumns, groupings } from "@/lib/groups"
import { calculationsFor } from "@/lib/summary"
import {
  activeFilters,
  addColumn,
  allFilters,
  changeView,
  dataColumns,
  hideColumn,
  insertColumn,
  newFilter,
  newId,
  placeColumn,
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
import { FilterPanel } from "./view-controls"
import {
  automaticTypes,
  columnTypes,
  configuredTypes,
  isConfigured,
  simpleTypes,
} from "./column-types"
import { ColumnDialog, type ConfiguredType } from "./computed-dialogs"
import { useTableLock } from "./table-lock"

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
        {trigger ? (
          <DropdownMenuTrigger render={trigger} />
        ) : (
          <DropdownMenuTrigger
            aria-label="Add column"
            className="flex h-8 w-full items-center px-2 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <PlusIcon className="size-4" />
          </DropdownMenuTrigger>
        )}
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
  const lock = useTableLock()
  const { setDragRef, listeners, isDragging } = useColumnDrag(column)
  const index = columns.indexOf(column)
  const isTitle = column.type === "title"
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
    <ColumnMenu
      databaseId={databaseId}
      column={column}
      allColumns={allColumns}
      open={open}
      onOpenChange={onOpenChange}
      trigger={
        <PopoverTrigger
          disabled={lock.setup}
          ref={setDragRef}
          {...listeners}
          onContextMenu={(event) => {
            event.preventDefault()
            if (!lock.setup) onOpenChange(true)
          }}
          aria-label={`${column.name} column`}
          className={cn(
            "flex h-full min-h-8 w-full items-center gap-1.5 px-2 text-left text-xs font-normal text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset enabled:hover:bg-muted",
            open && "bg-muted",
            isDragging && "bg-muted opacity-50"
          )}
        >
          <ColumnIcon {...column} />
          <span className={nameClass(view.nameLines)}>
            {column.name || "Untitled"}
          </span>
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
      }
      moves={
        <>
          <MenuItem
            disabled={index <= 1}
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
          {!isTitle && (
            <MenuItem onClick={() => insert("left")}>
              <BetweenVerticalEndIcon /> Insert left
            </MenuItem>
          )}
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
              {[[null, "None"] as const, ...calculations].map(([id, label]) => (
                <Choice
                  key={label}
                  label={label}
                  active={id === calculation}
                  onClick={() => {
                    onOpenChange(false)
                    chooseCalculation(databaseId, view.id, column.id, id)
                  }}
                />
              ))}
            </div>
          ),
        },
      }}
    />
  )
}
