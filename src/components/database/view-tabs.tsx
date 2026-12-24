import { ChevronDownIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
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
import { viewTypes } from "./view-types"

/** Tambahkan kolom yang dibutuhkan tampilan, bila tabelnya belum punya. */
export function addMissingColumn(database: Database, view: View) {
  const column = missingColumn(view, database.columns)
  if (column) updateDatabase(database.id, addColumn(column))
}

export function ViewTabs({
  database,
  active,
  onSelect,
}: {
  database: Database
  active: View
  onSelect: (id: string) => void
}) {
  const add = (type: ViewType) => {
    const view = newView(type, database)
    addMissingColumn(database, view)
    updateDatabase(database.id, addView(view))
    onSelect(view.id)
  }
  return (
    <div
      role="group"
      aria-label="Tampilan"
      className="mr-auto flex min-w-0 flex-wrap items-center gap-1"
    >
      {database.views.map((view) => {
        const Icon = viewTypes[view.type].icon
        const name = view.name || viewTypes[view.type].label
        if (view.id === active.id) {
          return <ActiveTab key={view.id} database={database} view={view} />
        }
        return (
          <Button
            key={view.id}
            variant="ghost"
            size="sm"
            className="max-w-40 font-normal text-muted-foreground"
            onClick={() => onSelect(view.id)}
          >
            <Icon /> <span className="truncate">{name}</span>
          </Button>
        )
      })}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Tambah tampilan"
              title="Tambah tampilan"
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
    </div>
  )
}

function ActiveTab({ database, view }: { database: Database; view: View }) {
  const { label, icon: Icon } = viewTypes[view.type]
  const choices = viewColumns(view, database.columns)
  const update = (patch: Partial<View>) =>
    updateDatabase(
      database.id,
      changeView(view.id, () => patch)
    )
  const remove = () => {
    updateDatabase(database.id, removeView(view.id))
    toast(`Tampilan “${view.name || label}” dihapus.`, {
      action: {
        label: "Urungkan",
        onClick: () => updateDatabase(database.id, addView(view)),
      },
    })
  }
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="secondary"
            size="sm"
            aria-current="true"
            title="Atur tampilan"
            className="max-w-48"
          />
        }
      >
        <Icon /> <span className="truncate">{view.name || label}</span>
        <ChevronDownIcon className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 gap-2 p-2">
        <Input
          aria-label="Nama tampilan"
          maxLength={100}
          value={view.name}
          onChange={(event) => update({ name: event.target.value })}
        />
        {choices.length > 0 && (
          <label className="flex items-center justify-between gap-2 text-muted-foreground">
            {view.type === "board" ? "Kelompokkan menurut" : "Tanggal dari"}
            <NativeSelect
              size="sm"
              className="w-28 text-foreground"
              value={viewColumn(view, database.columns)!.id}
              onChange={(event) => update({ column: event.target.value })}
            >
              {choices.map((column) => (
                <NativeSelectOption key={column.id} value={column.id}>
                  {column.name || "Tanpa nama"}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        )}
        {view.type === "timeline" && (
          <label className="flex items-center justify-between gap-2 text-muted-foreground">
            Warna dari
            <NativeSelect
              size="sm"
              className="w-28 text-foreground"
              value={colorColumn(view, database.columns)?.id ?? ""}
              onChange={(event) => update({ color: event.target.value })}
            >
              <NativeSelectOption value="">Tanpa warna</NativeSelectOption>
              {database.columns
                .filter((c) => c.type === "select")
                .map((column) => (
                  <NativeSelectOption key={column.id} value={column.id}>
                    {column.name || "Tanpa nama"}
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
          <Trash2Icon /> Hapus tampilan
        </Button>
      </PopoverContent>
    </Popover>
  )
}
