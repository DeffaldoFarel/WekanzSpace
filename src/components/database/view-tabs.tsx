import {
  ChevronDownIcon,
  PlusIcon,
  Settings2Icon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import { LiveInput } from "@/components/live-input"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { updateDatabase, type Database } from "@/lib/databases"
import {
  addColumn,
  addView,
  changeView,
  colorColumn,
  missingColumn,
  newView,
  removeView,
  viewColumn,
  viewColumns,
  type View,
  type ViewType,
} from "@/lib/table"
import { useTableLock } from "./table-lock"
import { viewTypes } from "./view-types"

/** Tambahkan kolom yang dibutuhkan tampilan, bila tabelnya belum punya. */
export function addMissingColumn(database: Database, view: View) {
  const column = missingColumn(view, database.columns)
  if (column) updateDatabase(database.id, addColumn(column))
}

type TabsProps = {
  database: Database
  active: View
  onSelect: (id: string) => void
}

export function ViewTabs(props: TabsProps) {
  const { database, active, onSelect } = props
  const lock = useTableLock()
  return (
    <div
      role="group"
      aria-label="Views"
      // Di ponsel tabnya sebaris dan digulir ke samping.
      className="mr-auto flex min-w-0 flex-wrap items-center gap-1 max-sm:no-scrollbar max-sm:w-full max-sm:flex-nowrap max-sm:overflow-x-auto"
    >
      {database.views.map((view) => {
        const Icon = viewTypes[view.type].icon
        const name = view.name || viewTypes[view.type].label
        if (view.id === active.id && !lock.setup) {
          return <ViewSettings key={view.id} database={database} view={view} />
        }
        return (
          <Button
            key={view.id}
            variant={view.id === active.id ? "secondary" : "ghost"}
            aria-current={view.id === active.id || undefined}
            size="sm"
            className={
              view.id === active.id
                ? "max-w-48"
                : "max-w-40 font-normal text-muted-foreground"
            }
            onClick={() => onSelect(view.id)}
          >
            <Icon /> <span className="truncate">{name}</span>
          </Button>
        )
      })}
      {!lock.setup && <AddView {...props} />}
    </div>
  )
}

/** Pengganti tab bila tampilannya hanya satu: cukup dua ikon. */
export function SingleView(props: TabsProps) {
  if (useTableLock().setup) return null
  return (
    <>
      <AddView {...props} />
      <ViewSettings icon database={props.database} view={props.active} />
    </>
  )
}

function AddView({ database, onSelect }: TabsProps) {
  const add = (type: ViewType) => {
    const view = newView(type, database)
    addMissingColumn(database, view)
    updateDatabase(database.id, addView(view))
    onSelect(view.id)
  }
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
}: {
  database: Database
  view: View
  icon?: boolean
}) {
  const { label, icon: Icon } = viewTypes[view.type]
  const choices = viewColumns(view, database.columns)
  const update = (patch: Partial<View>) =>
    updateDatabase(
      database.id,
      changeView(view.id, () => patch)
    )
  const remove = () => {
    updateDatabase(database.id, removeView(view.id))
    toast(`View “${view.name || label}” deleted.`, {
      action: {
        label: "Undo",
        onClick: () => updateDatabase(database.id, addView(view)),
      },
    })
  }
  return (
    <Popover>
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
              className="max-w-48"
            />
          }
        >
          <Icon /> <span className="truncate">{view.name || label}</span>
          <ChevronDownIcon className="text-muted-foreground" />
        </PopoverTrigger>
      )}
      <PopoverContent align="start" className="w-60 gap-2 p-2">
        <LiveInput
          aria-label="View name"
          maxLength={100}
          value={view.name}
          onType={(name) => update({ name })}
        />
        {choices.length > 0 && (
          <label className="flex items-center justify-between gap-2 text-muted-foreground">
            {view.type === "board" ? "Group by" : "Date by"}
            <NativeSelect
              size="sm"
              className="w-28 text-foreground"
              value={viewColumn(view, database.columns)!.id}
              onChange={(event) => update({ column: event.target.value })}
            >
              {choices.map((column) => (
                <NativeSelectOption key={column.id} value={column.id}>
                  {column.name || "Untitled"}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        )}
        {view.type === "timeline" && (
          <label className="flex items-center justify-between gap-2 text-muted-foreground">
            Color by
            <NativeSelect
              size="sm"
              className="w-28 text-foreground"
              value={colorColumn(view, database.columns)?.id ?? ""}
              onChange={(event) => update({ color: event.target.value })}
            >
              <NativeSelectOption value="">No color</NativeSelectOption>
              {database.columns
                .filter((c) => c.type === "select")
                .map((column) => (
                  <NativeSelectOption key={column.id} value={column.id}>
                    {column.name || "Untitled"}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
          </label>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={database.views.length === 1}
          className="w-full justify-start gap-2 font-normal text-destructive"
          onClick={remove}
        >
          <Trash2Icon /> Delete view
        </Button>
      </PopoverContent>
    </Popover>
  )
}
