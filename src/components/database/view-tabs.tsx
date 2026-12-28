import { useState } from "react"
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  CopyIcon,
  PlusIcon,
  Settings2Icon,
  Trash2Icon,
} from "lucide-react"
import { toastUndo } from "@/components/undo-toast"
import { LiveInput } from "@/components/live-input"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Option, Select } from "@/components/select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { updateDatabase, type Database } from "@/lib/databases"
import { useSmallScreen } from "@/lib/use-small-screen"
import { cn } from "@/lib/utils"
import {
  addColumn,
  addView,
  changeView,
  colorColumn,
  copyView,
  missingColumn,
  newView,
  placeView,
  removeView,
  viewColumn,
  viewColumns,
  type View,
  type ViewType,
} from "@/lib/table"
import { MenuBack, MenuItem, MenuSeparator } from "./menu-parts"
import { TypePanel } from "./options-menu"
import { isTouch } from "./row-menu"
import { useTableLock } from "./table-lock"
import { ViewOrderArea, ViewTab } from "./view-drag"
import { viewTypes } from "./view-types"

/** Tambahkan kolom yang dibutuhkan tampilan, bila tabelnya belum punya. */
export function addMissingColumn(database: Database, view: View) {
  const column = missingColumn(view, database.columns)
  if (column) updateDatabase(database.id, addColumn(column))
}

/** Latarnya digambar terpisah, supaya bisa bergeser antar tab. */
const onMarker =
  "bg-transparent hover:bg-foreground/5 aria-expanded:bg-transparent"

type TabsProps = {
  database: Database
  active: View
  onSelect: (id: string) => void
}

/** Di ponsel deretnya tidak muat, jadi diganti satu pilihan. */
export function ViewTabs(props: TabsProps) {
  const small = useSmallScreen()
  return small && props.database.views.length > 1 ? (
    <ViewPicker {...props} />
  ) : (
    <TabRow {...props} />
  )
}

/** Tampilan yang sedang dibuka; menekannya membuka daftar semuanya. */
function ViewPicker({ database, active, onSelect }: TabsProps) {
  const { setup } = useTableLock()
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState<"views" | "settings" | "add">("views")
  const add = adderOf({ database, active, onSelect })
  const { label, icon: Icon } = viewTypes[active.type]
  const back = () => setPanel("views")
  const pick = (id: string) => {
    setOpen(false)
    onSelect(id)
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) back()
        setOpen(next)
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            aria-label={`View: ${active.name || label}`}
            // Sebaris dengan toolbarnya bila namanya masih terbaca; bila tidak,
            // sebaris sendiri.
            className="min-w-0 flex-1 basis-28 justify-start"
          />
        }
      >
        <Icon /> <span className="truncate">{active.name || label}</span>
        <ChevronDownIcon className="ml-auto text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 gap-1 p-2">
        {panel === "settings" ? (
          <ViewSettingsPanel
            stacked
            database={database}
            view={active}
            onBack={back}
            onClose={() => setOpen(false)}
            onSelect={onSelect}
          />
        ) : panel === "add" ? (
          <>
            <MenuBack aria-label="Back to views" onClick={back}>
              Add view
            </MenuBack>
            <div>
              {(Object.keys(viewTypes) as ViewType[]).map((type) => {
                const { label, icon: Icon } = viewTypes[type]
                return (
                  <MenuItem
                    key={type}
                    onClick={() => {
                      setOpen(false)
                      add(type)
                    }}
                  >
                    <Icon /> {label}
                  </MenuItem>
                )
              })}
            </div>
          </>
        ) : (
          <>
            <div
              role="group"
              aria-label="Views"
              className="max-h-[50svh] overflow-y-auto"
            >
              {database.views.map((view) => {
                const { label, icon: Icon } = viewTypes[view.type]
                return (
                  <MenuItem
                    key={view.id}
                    active={view.id === active.id}
                    onClick={() => pick(view.id)}
                  >
                    <Icon />
                    <span className="truncate">{view.name || label}</span>
                  </MenuItem>
                )
              })}
            </div>
            {!setup && (
              <>
                <MenuSeparator />
                <div>
                  <MenuItem more onClick={() => setPanel("settings")}>
                    <Settings2Icon /> View settings
                  </MenuItem>
                  <MenuItem more onClick={() => setPanel("add")}>
                    <PlusIcon /> Add view
                  </MenuItem>
                </div>
              </>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}

function TabRow(props: TabsProps) {
  const { database, active, onSelect } = props
  const lock = useTableLock()
  const [opened, setOpened] = useState<string | null>(null)
  const [last, setLast] = useState<{ id: string; previous: string | null }>({
    id: active.id,
    previous: null,
  })
  if (last.id !== active.id) setLast({ id: active.id, previous: last.id })
  const { previous } = last
  return (
    <ViewOrderArea
      views={database.views}
      onPlace={(id, before) =>
        updateDatabase(database.id, placeView(id, before))
      }
    >
      <div
        role="group"
        aria-label="Views"
        data-views
        data-tab-order
        data-settle-area
        className="isolate mr-auto flex min-w-0 flex-wrap items-center gap-1"
      >
        {database.views.map((view) => {
          const Icon = viewTypes[view.type].icon
          const name = view.name || viewTypes[view.type].label
          if (view.id === active.id && !lock.setup) {
            return (
              <ViewTab key={view.id} id={view.id} active previous={previous}>
                <ViewSettings
                  database={database}
                  view={view}
                  open={opened === view.id}
                  onOpenChange={(open) => setOpened(open ? view.id : null)}
                  onSelect={onSelect}
                />
              </ViewTab>
            )
          }
          return (
            <ViewTab
              key={view.id}
              id={view.id}
              active={view.id === active.id}
              previous={previous}
            >
              <Button
                variant={view.id === active.id ? "secondary" : "ghost"}
                aria-current={view.id === active.id || undefined}
                size="sm"
                className={
                  view.id === active.id
                    ? cn("max-w-48", onMarker)
                    : "max-w-40 font-normal text-muted-foreground"
                }
                onClick={() => onSelect(view.id)}
                onContextMenu={(event) => {
                  if (lock.setup || isTouch(event)) return
                  event.preventDefault()
                  onSelect(view.id)
                  setOpened(view.id)
                }}
              >
                <Icon /> <span className="truncate">{name}</span>
              </Button>
            </ViewTab>
          )
        })}
        {!lock.setup && <AddView {...props} />}
      </div>
    </ViewOrderArea>
  )
}

/** Pengganti tab bila tampilannya hanya satu: cukup dua ikon. */
export function SingleView(props: TabsProps) {
  const [open, setOpen] = useState(false)
  if (useTableLock().setup) return null
  return (
    <>
      <AddView {...props} />
      <ViewSettings
        icon
        database={props.database}
        view={props.active}
        open={open}
        onOpenChange={setOpen}
        onSelect={props.onSelect}
      />
    </>
  )
}

const adderOf =
  ({ database, onSelect }: TabsProps) =>
  (type: ViewType) => {
    const view = newView(type, database)
    addMissingColumn(database, view)
    updateDatabase(database.id, addView(view))
    onSelect(view.id)
  }

function AddView(props: TabsProps) {
  const add = adderOf(props)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Add view"
            title="Add view"
          />
        }
      >
        <PlusIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-40">
        {(Object.keys(viewTypes) as ViewType[]).map((type) => {
          const { label, icon: Icon } = viewTypes[type]
          return (
            <DropdownMenuItem key={type} onClick={() => add(type)}>
              <Icon /> {label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Tab yang sedang dibuka, atau ikon saja. Menekannya membuka pengaturannya. */
function ViewSettings({
  database,
  view,
  icon = false,
  open,
  onOpenChange,
  onSelect,
}: {
  database: Database
  view: View
  icon?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (id: string) => void
}) {
  const { label, icon: Icon } = viewTypes[view.type]
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {icon ? (
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="View settings"
              title="View settings"
            />
          }
        >
          <Settings2Icon />
        </PopoverTrigger>
      ) : (
        <PopoverTrigger
          render={
            <Button
              variant="secondary"
              size="sm"
              aria-current="true"
              title="View settings"
              className={cn("max-w-48", onMarker)}
              onContextMenu={(event) => {
                if (isTouch(event)) return
                event.preventDefault()
                onOpenChange(true)
              }}
            />
          }
        >
          <Icon /> <span className="truncate">{view.name || label}</span>
          <ChevronDownIcon className="text-muted-foreground" />
        </PopoverTrigger>
      )}
      <PopoverContent align="start" className="w-60 gap-1 p-2">
        <ViewSettingsPanel
          database={database}
          view={view}
          onClose={() => onOpenChange(false)}
          onSelect={onSelect}
        />
      </PopoverContent>
    </Popover>
  )
}

/** Isi menu sebuah tampilan. */
function ViewSettingsPanel({
  database,
  view,
  stacked = false,
  onBack,
  onClose,
  onSelect,
}: {
  database: Database
  view: View
  /** Tampilannya tersusun ke bawah, bukan berderet ke samping. */
  stacked?: boolean
  /** Bila dibuka dari daftar tampilan. */
  onBack?: () => void
  onClose: () => void
  onSelect: (id: string) => void
}) {
  /** Sedang memilih wujudnya, di dalam menu yang sama. */
  const [typing, setTyping] = useState(false)
  const { views } = database
  const index = views.indexOf(view)
  const place = (before: string | null) => {
    onClose()
    updateDatabase(database.id, placeView(view.id, before))
  }
  const duplicate = () => {
    const copy = copyView({ ...view, name: view.name || label }, views)
    updateDatabase(database.id, addView(copy, view.id))
    onClose()
    onSelect(copy.id)
  }
  const { label, icon: Icon } = viewTypes[view.type]
  const choices = viewColumns(view, database.columns)
  const update = (patch: Partial<View>) =>
    updateDatabase(
      database.id,
      changeView(view.id, () => patch)
    )
  const remove = () => {
    updateDatabase(database.id, removeView(view.id))
    onBack?.()
    toastUndo(`View “${view.name || label}” deleted.`)
  }
  return typing ? (
    <>
      <MenuBack aria-label="Back to view menu" onClick={() => setTyping(false)}>
        View type
      </MenuBack>
      <TypePanel database={database} view={view} />
    </>
  ) : (
    <>
      {onBack && (
        <MenuBack aria-label="Back to views" onClick={onBack}>
          View settings
        </MenuBack>
      )}
      <LiveInput
        aria-label="View name"
        maxLength={100}
        value={view.name}
        onType={(name) => update({ name })}
        onKeyDown={(event) => {
          if (event.key === "Enter") onClose()
        }}
        className="mb-1"
      />
      <div>
        <MenuItem more detail={label} onClick={() => setTyping(true)}>
          <Icon /> View type
        </MenuItem>
        {choices.length > 0 && (
          <label className="flex items-center justify-between gap-2 py-0.5 pr-1 pl-2 text-muted-foreground">
            {view.type === "board" ? "Group by" : "Date by"}
            <Select
              size="sm"
              className="w-28 text-foreground"
              value={viewColumn(view, database.columns)!.id}
              onChange={(next) => update({ column: next })}
            >
              {choices.map((column) => (
                <Option key={column.id} value={column.id}>
                  {column.name || "Untitled"}
                </Option>
              ))}
            </Select>
          </label>
        )}
        {view.type === "timeline" && (
          <label className="flex items-center justify-between gap-2 py-0.5 pr-1 pl-2 text-muted-foreground">
            Color by
            <Select
              size="sm"
              className="w-28 text-foreground"
              value={colorColumn(view, database.columns)?.id ?? ""}
              onChange={(next) => update({ color: next })}
            >
              <Option value="">No color</Option>
              {database.columns
                .filter((c) => c.type === "select")
                .map((column) => (
                  <Option key={column.id} value={column.id}>
                    {column.name || "Untitled"}
                  </Option>
                ))}
            </Select>
          </label>
        )}
      </div>
      <MenuSeparator />
      <div>
        <MenuItem onClick={duplicate}>
          <CopyIcon /> Duplicate view
        </MenuItem>
        {views.length > 1 && (
          <>
            <MenuItem
              disabled={index === 0}
              onClick={() => place(views[index - 1].id)}
            >
              {stacked ? <ArrowUpIcon /> : <ArrowLeftIcon />}
              {stacked ? "Move up" : "Move left"}
            </MenuItem>
            <MenuItem
              disabled={index === views.length - 1}
              onClick={() => place(views[index + 2]?.id ?? null)}
            >
              {stacked ? <ArrowDownIcon /> : <ArrowRightIcon />}
              {stacked ? "Move down" : "Move right"}
            </MenuItem>
          </>
        )}
      </div>
      <MenuSeparator />
      <MenuItem
        disabled={views.length === 1}
        className="text-destructive"
        onClick={remove}
      >
        <Trash2Icon /> Delete view
      </MenuItem>
    </>
  )
}
