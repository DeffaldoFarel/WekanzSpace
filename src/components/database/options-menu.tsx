import { useState } from "react"
import {
  ArrowUpDownIcon,
  ChartColumnIcon,
  ClipboardListIcon,
  Columns3Icon,
  DownloadIcon,
  FileUpIcon,
  Grid3X3Icon,
  LayersIcon,
  LayoutGridIcon,
  ListFilterIcon,
  LockIcon,
  PaintBucketIcon,
  RepeatIcon,
  ReplaceIcon,
  Rows3Icon,
  SlidersHorizontalIcon,
  WorkflowIcon,
  ZapIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { updateDatabase, type Database } from "@/lib/databases"
import { exportRows } from "@/lib/export"
import { askToImport } from "@/lib/importing"
import { dependencyColumn } from "@/lib/dependencies"
import { groupings, nestColumns } from "@/lib/groups"
import type { Page } from "@/lib/page-tree"
import { repeatsOf } from "@/lib/repeats"
import {
  activeFilters,
  changeView,
  dataColumns,
  lockTable,
  retypeView,
  showsColumns,
  visibleColumns,
  type Column,
  type Row,
  type TableLock,
  type View,
  type ViewType,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { AutomationsDialog } from "./automations-dialog"
import { ChartPanel } from "./chart-panel"
import { FormPanel } from "./form-view"
import { FindDialog } from "./find-dialog"
import { GalleryPanel } from "./gallery-panel"
import { Choice, MenuBack, MenuItem } from "./menu-parts"
import { PivotPanel } from "./pivot-view"
import { RepeatsDialog } from "./repeat-dialog"
import {
  ColorPanel,
  ColumnsPanel,
  DependencyPanel,
  DisplayPanel,
  FilterPanel,
  GroupPanel,
  SortPanel,
} from "./view-controls"
import { viewTypes } from "./view-types"

type Entry = {
  label: string
  icon: React.ReactNode
  /** Yang sedang diatur, di ujung kanan barisnya. */
  detail?: string | number
  panel: React.ReactNode
  /** Isinya butuh tempat lebih lebar. */
  wide?: boolean
}

/**
 * Semua pengaturan sebuah tampilan di satu tempat. Filter dan urutan juga
 * terlihat di toolbar selama dipakai, karena menentukan baris yang tampil.
 */
export function OptionsMenu({
  database,
  view,
  columns,
  ordered,
  rows,
  title,
  templates,
  embedded,
}: {
  database: Database
  view: View
  columns: Column[]
  /** Kolom yang sama, dengan urutan tampilan ini. */
  ordered: Column[]
  /** Yang sedang tampil, sesuai filter dan urutannya. */
  rows: Row[]
  /** Nama tabelnya. */
  title: string
  /** Template barisnya. */
  templates: Page[]
  /** Tabelnya ada di tengah tulisan. */
  embedded: boolean
}) {
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState<string | null>(null)
  /** Panel yang baru ditinggalkan, supaya fokusnya kembali ke sana. */
  const [left, setLeft] = useState<string | null>(null)
  const [automating, setAutomating] = useState(false)
  const [repeating, setRepeating] = useState(false)
  const [finding, setFinding] = useState(false)

  const props = { databaseId: database.id, view, columns }
  const data = { ...props, columns: dataColumns(columns) }
  const inOrder = { ...props, columns: ordered }
  const isForm = view.type === "form"
  const isTable = view.type === "table"
  const filters = activeFilters(view, columns).length
  const sorts = view.sorts.length
  const hidden = view.hidden?.length ?? 0
  const [group] = groupings(view, columns)
  const nested = nestColumns(columns, database.id).some(
    (c) => c.id === view.nest
  )
  const { rules = [], schedules = [] } = database.automations ?? {}
  const automations = rules.length + schedules.filter(({ off }) => !off).length
  const lock = database.automations?.lock
  const { label: typeName, icon: TypeIcon } = viewTypes[view.type]

  const entries: Record<string, Entry | false> = {
    type: {
      label: "View type",
      icon: <TypeIcon />,
      detail: typeName,
      panel: <TypePanel database={database} view={view} />,
    },
    chart: view.type === "chart" && {
      label: "Chart settings",
      icon: <ChartColumnIcon />,
      panel: <ChartPanel {...props} />,
    },
    pivot: view.type === "pivot" && {
      label: "Pivot settings",
      icon: <Grid3X3Icon />,
      panel: <PivotPanel {...props} />,
    },
    cards: view.type === "gallery" && {
      label: "Cards",
      icon: <LayoutGridIcon />,
      panel: <GalleryPanel {...props} />,
    },
    form: isForm && {
      label: "Form questions",
      icon: <ClipboardListIcon />,
      panel: <FormPanel {...inOrder} />,
    },
    display: (!isForm || embedded) && {
      label: "Display",
      icon: <Rows3Icon />,
      panel: <DisplayPanel {...inOrder} embedded={embedded} />,
    },
    filter: !isForm && {
      label: "Filter",
      icon: <ListFilterIcon />,
      detail: filters,
      panel: <FilterPanel {...data} />,
      wide: true,
    },
    // Grafik punya urutannya sendiri di Chart settings.
    sort: !isForm &&
      (view.type !== "chart" || sorts > 0) && {
        label: "Sort",
        icon: <ArrowUpDownIcon />,
        detail: sorts,
        panel: <SortPanel {...data} />,
      },
    group: isTable && {
      label: "Group and sub-items",
      icon: <LayersIcon />,
      detail: group ? group.column.name || "Untitled" : nested ? "On" : "",
      panel: <GroupPanel {...props} />,
    },
    columns: showsColumns(view) && {
      label: "Columns",
      icon: <Columns3Icon />,
      detail: hidden > 0 ? `${hidden} hidden` : "",
      panel: <ColumnsPanel {...inOrder} />,
    },
    colors: showsColumns(view) && {
      label: "Conditional colors",
      icon: <PaintBucketIcon />,
      detail: view.colors?.length,
      panel: <ColorPanel {...props} />,
      wide: true,
    },
    dependencies: view.type === "timeline" && {
      label: "Dependencies",
      icon: <WorkflowIcon />,
      detail: dependencyColumn(view, columns) ? "On" : "",
      panel: <DependencyPanel {...props} />,
    },
    lock: {
      label: "Lock table",
      icon: <LockIcon />,
      panel: <LockPanel databaseId={database.id} lock={lock} />,
    },
  }
  const current = panel !== null && entries[panel]
  const exporting = !isForm && (
    <Item
      label="Export view as CSV"
      icon={<DownloadIcon />}
      onClick={() => {
        setOpen(false)
        const name = [title || "Untitled", database.views[1] && view.name]
          .filter(Boolean)
          .join(" - ")
        const shown = visibleColumns(ordered, view.hidden)
        toast.success(`Exported to ${exportRows(name, shown, rows)}.`)
      }}
      action
    />
  )
  const show = (id: string) => {
    setPanel(id)
    setOpen(true)
  }
  /** Ikon di layar lebar; yang sedang dipakai diberi latar. */
  const shortcut = (id: string, count: number) => {
    const entry = entries[id]
    // Tabel terkunci hanya menunjukkan yang memang dipakai.
    if (!entry || (lock !== undefined && count === 0)) return null
    const label = count > 0 ? `${entry.label} (${count})` : entry.label
    return (
      <Button
        variant={count > 0 ? "secondary" : "ghost"}
        size="icon-sm"
        aria-label={label}
        title={label}
        // Di ponsel tempatnya tidak cukup; keduanya juga ada di Options.
        className="max-sm:hidden"
        disabled={lock !== undefined}
        onClick={() => show(id)}
      >
        {entry.icon}
      </Button>
    )
  }

  return (
    <>
      {shortcut("filter", filters)}
      {shortcut("sort", sorts)}
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) return
          setPanel(null)
          setLeft(null)
        }}
      >
        <PopoverTrigger
          render={<Button variant="ghost" size="icon-sm" />}
          aria-label="Options"
          data-tip="Options"
        >
          {lock ? <LockIcon /> : <SlidersHorizontalIcon />}
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label={!lock && current ? current.label : "Options"}
          className={cn(
            "max-h-(--available-height) max-w-[95vw] gap-2 overflow-y-auto",
            !lock && current && current.wide ? "w-[31rem]" : "w-76",
            !current && !lock && "gap-0 p-1"
          )}
        >
          {lock ? (
            <>
              <p className="font-medium">This table is locked</p>
              <LockPanel databaseId={database.id} lock={lock} />
              {exporting}
            </>
          ) : current ? (
            <>
              <MenuBack
                key={panel}
                aria-label="Back to all options"
                onClick={() => {
                  setLeft(panel)
                  setPanel(null)
                }}
              >
                {current.label}
              </MenuBack>
              {current.panel}
            </>
          ) : (
            <>
              {Object.entries(entries).map(
                ([id, entry]) =>
                  entry &&
                  id !== "lock" && (
                    <Item
                      key={id}
                      label={entry.label}
                      icon={entry.icon}
                      detail={entry.detail}
                      autoFocus={left === id}
                      onClick={() => setPanel(id)}
                    />
                  )
              )}
              <div className="my-1 border-t" />
              <Item
                label="Automations"
                dialog
                icon={<ZapIcon />}
                detail={automations}
                onClick={() => {
                  setOpen(false)
                  setAutomating(true)
                }}
              />
              <Item
                label="Repeating rows"
                dialog
                icon={<RepeatIcon />}
                detail={repeatsOf(database, templates).length}
                onClick={() => {
                  setOpen(false)
                  setRepeating(true)
                }}
              />
              <div className="my-1 border-t" />
              {!isForm && (
                <Item
                  label="Find and replace"
                  dialog
                  icon={<ReplaceIcon />}
                  onClick={() => {
                    setOpen(false)
                    setFinding(true)
                  }}
                />
              )}
              <Item
                label="Import CSV or Excel"
                dialog
                icon={<FileUpIcon />}
                onClick={() => {
                  setOpen(false)
                  askToImport({ table: database.id })
                }}
              />
              {exporting}
              <Item
                label="Lock table"
                icon={<LockIcon />}
                autoFocus={left === "lock"}
                onClick={() => setPanel("lock")}
              />
            </>
          )}
        </PopoverContent>
      </Popover>
      <AutomationsDialog
        database={database}
        open={automating}
        onOpenChange={setAutomating}
      />
      <RepeatsDialog
        database={database}
        templates={templates}
        open={repeating}
        onOpenChange={setRepeating}
      />
      <FindDialog
        databaseId={database.id}
        columns={ordered}
        rows={rows}
        open={finding}
        onClose={() => setFinding(false)}
      />
    </>
  )
}

const Item = (
  props: Pick<Entry, "label" | "icon" | "detail"> & {
    autoFocus?: boolean
    /** Membuka dialog, bukan isi di dalam menu ini. */
    dialog?: boolean
    /** Langsung dijalankan. */
    action?: boolean
    onClick: () => void
  }
) => {
  const { label, icon, dialog, action, ...rest } = props
  return (
    <MenuItem more={!dialog && !action} size="default" {...rest}>
      {icon} {label}
      {dialog && "…"}
    </MenuItem>
  )
}

/** Mengganti wujud tampilan; filter, urutan, dan namanya tetap. */
export const TypePanel = ({
  database,
  view,
}: {
  database: Database
  view: View
}) => (
  <div className="-mx-1.5 -mb-1.5">
    {(Object.keys(viewTypes) as ViewType[]).map((type) => {
      const { label, icon: Icon } = viewTypes[type]
      return (
        <Choice
          key={type}
          icon={<Icon />}
          label={label}
          active={view.type === type}
          onClick={() =>
            updateDatabase(
              database.id,
              changeView(view.id, (current) =>
                retypeView(current, type, database.views)
              )
            )
          }
        />
      )
    })}
  </div>
)

const LOCKS: [lock: TableLock | undefined, label: string, hint: string][] = [
  [undefined, "Not locked", "Everything can be changed."],
  [
    "setup",
    "Columns and views",
    "Rows can still be added and edited. Columns, views, filters, and other settings stay as they are.",
  ],
  [
    "rows",
    "Everything",
    "Rows can only be read. Buttons, forms, and automations still work.",
  ],
]

const LockPanel = ({
  databaseId,
  lock,
}: {
  databaseId: string
  lock?: TableLock
}) => (
  <div className="-mx-1.5 -mb-1.5">
    {LOCKS.map(([value, label, hint]) => (
      <Choice
        key={label}
        label={label}
        hint={hint}
        active={lock === value}
        onClick={() => updateDatabase(databaseId, lockTable(value))}
      />
    ))}
  </div>
)
