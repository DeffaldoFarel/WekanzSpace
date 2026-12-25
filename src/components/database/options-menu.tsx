import { useState } from "react"
import {
  ArrowUpDownIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  Columns3Icon,
  LayersIcon,
  ListFilterIcon,
  LockIcon,
  PaintBucketIcon,
  Rows3Icon,
  SlidersHorizontalIcon,
  WorkflowIcon,
  ZapIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { updateDatabase, type Database } from "@/lib/databases"
import { dependencyColumn } from "@/lib/dependencies"
import { groupings, nestColumns } from "@/lib/groups"
import {
  activeFilters,
  changeView,
  dataColumns,
  lockTable,
  retypeView,
  showsColumns,
  type Column,
  type TableLock,
  type View,
  type ViewType,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { FormPanel } from "./form-view"
import { RulesDialog } from "./rules-dialog"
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
  embedded,
}: {
  database: Database
  view: View
  columns: Column[]
  /** Kolom yang sama, dengan urutan tampilan ini. */
  ordered: Column[]
  /** Tabelnya ada di tengah tulisan. */
  embedded: boolean
}) {
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState<string | null>(null)
  /** Panel yang baru ditinggalkan, supaya fokusnya kembali ke sana. */
  const [left, setLeft] = useState<string | null>(null)
  const [rules, setRules] = useState(false)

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
  const automations = database.automations?.rules?.length ?? 0
  const lock = database.automations?.lock
  const { label: typeName, icon: TypeIcon } = viewTypes[view.type]

  const entries: Record<string, Entry | false> = {
    type: {
      label: "View type",
      icon: <TypeIcon />,
      detail: typeName,
      panel: <TypePanel database={database} view={view} />,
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
    sort: !isForm && {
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
  const show = (id: string) => {
    setPanel(id)
    setOpen(true)
  }
  const shortcut = (id: string, count: number) => {
    const entry = entries[id]
    if (!entry || count === 0) return null
    const label = `${entry.label} (${count})`
    return (
      <Button
        variant="secondary"
        size="sm"
        className="px-2"
        aria-label={label}
        title={label}
        disabled={lock !== undefined}
        onClick={() => show(id)}
      >
        {entry.icon} {count}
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
          render={<Button variant="ghost" size="sm" className="px-2" />}
        >
          {lock ? <LockIcon /> : <SlidersHorizontalIcon />} Options
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label={!lock && current ? current.label : "Options"}
          className={cn(
            "max-h-(--available-height) max-w-[95vw] gap-2 overflow-y-auto",
            !lock && current && current.wide ? "w-[27rem]" : "w-76",
            !current && !lock && "gap-0 p-1"
          )}
        >
          {lock ? (
            <>
              <p className="font-medium">This table is locked</p>
              <LockPanel databaseId={database.id} lock={lock} />
            </>
          ) : current ? (
            <>
              <Button
                key={panel}
                autoFocus
                variant="ghost"
                size="sm"
                aria-label="Back to all options"
                className="-mx-1 -mt-1 w-fit px-1.5 font-medium"
                onClick={() => {
                  setLeft(panel)
                  setPanel(null)
                }}
              >
                <ChevronLeftIcon /> {current.label}
              </Button>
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
                      {...entry}
                      autoFocus={left === id}
                      onClick={() => setPanel(id)}
                    />
                  )
              )}
              <div className="my-1 border-t" />
              <Item
                label="Automations"
                icon={<ZapIcon />}
                detail={automations}
                onClick={() => {
                  setOpen(false)
                  setRules(true)
                }}
              />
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
      <RulesDialog database={database} open={rules} onOpenChange={setRules} />
    </>
  )
}

const Item = ({
  label,
  icon,
  detail,
  autoFocus,
  onClick,
}: Pick<Entry, "label" | "icon" | "detail"> & {
  autoFocus?: boolean
  onClick: () => void
}) => (
  <Button
    variant="ghost"
    autoFocus={autoFocus}
    className="w-full justify-start gap-2 px-2 font-normal"
    onClick={onClick}
  >
    {icon}
    {label}
    <span className="ml-auto max-w-28 truncate text-muted-foreground">
      {detail || null}
    </span>
    <ChevronRightIcon className="text-muted-foreground" />
  </Button>
)

/** Satu pilihan dari beberapa, dengan centang di yang sedang berlaku. */
const Choice = ({
  icon,
  label,
  hint,
  active,
  onClick,
}: {
  icon?: React.ReactNode
  label: string
  hint?: string
  active: boolean
  onClick: () => void
}) => (
  <Button
    variant="ghost"
    aria-pressed={active}
    className="h-auto min-h-8 w-full justify-start gap-2 px-2 py-1.5 text-left font-normal whitespace-normal"
    onClick={onClick}
  >
    {icon}
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      {label}
      {hint && <span className="text-muted-foreground">{hint}</span>}
    </span>
    {active && <CheckIcon />}
  </Button>
)

/** Mengganti wujud tampilan; filter, urutan, dan namanya tetap. */
const TypePanel = ({ database, view }: { database: Database; view: View }) => (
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
