import { useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  DndContext,
  DragOverlay,
  useDraggable,
  type CollisionDetection,
} from "@dnd-kit/core"
import { CheckIcon, GripVerticalIcon, XIcon } from "lucide-react"
import { LiveInput } from "@/components/live-input"
import { Option } from "@/components/select"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { updateDatabase } from "@/lib/databases"
import { gentleScroll, useDragSensors } from "@/lib/drag"
import { settleDrop } from "@/lib/settle"
import {
  OPTION_COLORS,
  STATUS_GROUPS,
  addOption,
  changeOption,
  createOption,
  groupOf,
  placeOption,
  removeOption,
  settleOptions,
  sortOptions,
  type Column,
  type SelectOption,
  type StatusGroup,
} from "@/lib/table"
import { cn } from "@/lib/utils"
import { colorName, optionColors } from "./cell-class"
import { Setting } from "./column-settings"
import { groupNames } from "./column-types"
import { OptionTag } from "./option-tag"

/** Jatuh sebelum pilihan `before`, atau di akhir tahap `group`. */
type Target = { before: string | null; group?: StatusGroup }

/** Pilihan sebuah kolom: nama, warna, urutan, dan tahapnya. */
export function OptionList({
  databaseId,
  column,
}: {
  databaseId: string
  column: Column
}) {
  const options = column.options ?? []
  const update = (change: Parameters<typeof updateDatabase>[1]) =>
    updateDatabase(databaseId, change)
  const list = useRef<HTMLDivElement>(null)
  const sensors = useDragSensors()
  const [dragged, setDragged] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const lifted = options.find((o) => o.id === dragged)
  const sections = column.status
    ? STATUS_GROUPS.map((group) => ({
        group,
        items: options.filter((o) => groupOf(o) === group),
      }))
    : [{ group: undefined, items: options }]

  // Barisnya sama tinggi, jadi cukup dicari batas yang terdekat dari kursornya.
  const detect: CollisionDetection = ({ pointerCoordinates: at }) => {
    if (!at || !list.current) return []
    let nearest: Target | null = null
    let distance = Infinity
    for (const slot of list.current.querySelectorAll<HTMLElement>(
      "[data-slot-before]"
    )) {
      const box = slot.getBoundingClientRect()
      const away = Math.abs(box.top - at.y)
      if (away >= distance) continue
      distance = away
      nearest = {
        before: slot.dataset.slotBefore || null,
        group: slot.dataset.group as StatusGroup | undefined,
      }
    }
    return nearest ? [{ id: "option", data: nearest }] : []
  }
  const reset = () => {
    setDragged(null)
    setTarget(null)
  }
  const isTarget = (before: string | null, group?: StatusGroup) =>
    dragged !== null &&
    target !== null &&
    target.before === before &&
    target.group === group

  /** Dengan papan ketik: satu tempat ke atas atau ke bawah. */
  const step = (option: SelectOption, by: 1 | -1) => {
    const index = options.indexOf(option)
    const beside = options.at(index + by)
    if (index + by < 0 || !beside) return
    const group = column.status ? groupOf(beside) : undefined
    // Melewati batas tahap berarti pindah ke tahap sebelahnya dulu.
    if (group && group !== groupOf(option)) {
      const next = by > 0 ? beside.id : null
      return update(placeOption(column.id, option.id, next, group))
    }
    const before = by > 0 ? (options.at(index + 2)?.id ?? null) : beside.id
    update(placeOption(column.id, option.id, before, group))
  }

  return (
    <div className="mb-1 flex flex-col gap-1 border-b pb-2">
      <Setting
        label="Options"
        aria-label="Sort options"
        value={column.sorted ?? ""}
        onChange={(sorted) =>
          update(
            sortOptions(column.id, (sorted || undefined) as Column["sorted"])
          )
        }
      >
        <Option value="">Manual order</Option>
        <Option value="asc">A to Z</Option>
        <Option value="desc">Z to A</Option>
      </Setting>
      <DndContext
        sensors={sensors}
        collisionDetection={detect}
        autoScroll={gentleScroll}
        accessibility={{ container: document.body }}
        onDragStart={({ active }) => setDragged(String(active.id))}
        onDragMove={({ collisions }) => {
          const next = (collisions?.[0]?.data as Target | undefined) ?? null
          setTarget((now) =>
            now?.before === next?.before && now?.group === next?.group
              ? now
              : next
          )
        }}
        onDragCancel={(event) => {
          settleDrop(event, { axis: "y" })
          reset()
        }}
        onDragEnd={(event) => {
          const { active, collisions } = event
          settleDrop(event, { axis: "y" })
          const to = collisions?.[0]?.data as Target | undefined
          if (to) {
            update(
              placeOption(column.id, String(active.id), to.before, to.group)
            )
          }
          reset()
        }}
      >
        <div
          ref={list}
          data-settle-area
          className="flex max-h-72 flex-col overflow-y-auto"
        >
          {sections.map(({ group, items }) => (
            <div
              key={group ?? ""}
              role="group"
              aria-label={group && groupNames[group]}
            >
              {group && (
                <p className="px-1 pt-1.5 pb-1 text-muted-foreground">
                  {groupNames[group]}
                </p>
              )}
              {items.map((option) => (
                <div key={option.id} data-settle={option.id}>
                  <Slot
                    before={option.id}
                    group={group}
                    shown={isTarget(option.id, group)}
                  />
                  <OptionRow
                    option={option}
                    lifted={option.id === dragged}
                    onStep={(by) => step(option, by)}
                    onRename={(name) =>
                      update(changeOption(column.id, option.id, { name }))
                    }
                    onRenamed={() =>
                      column.sorted && update(settleOptions(column.id))
                    }
                    onColor={(color) =>
                      update(changeOption(column.id, option.id, { color }))
                    }
                    onRemove={() => update(removeOption(column.id, option.id))}
                  />
                </div>
              ))}
              <Slot before={null} group={group} shown={isTarget(null, group)} />
              {group && (
                <NewOption column={column} group={group} add={update} />
              )}
            </div>
          ))}
        </div>
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {lifted && (
              <div className="flex h-7 w-fit items-center gap-1.5 border bg-popover px-1.5 text-sm shadow-md">
                <GripVerticalIcon className="size-3.5 text-muted-foreground" />
                <OptionTag option={lifted} />
              </div>
            )}
          </DragOverlay>,
          document.body
        )}
      </DndContext>
      {!column.status && <NewOption column={column} add={update} />}
    </div>
  )
}

/** Garis tempat jatuhnya, di antara dua pilihan. */
const Slot = ({
  before,
  group,
  shown,
}: {
  before: string | null
  group?: StatusGroup
  shown: boolean
}) => (
  <div
    data-slot-before={before ?? ""}
    data-group={group}
    className="relative h-0"
  >
    {shown && (
      <span className="absolute inset-x-0 -top-px z-10 h-0.5 bg-blue-500" />
    )}
  </div>
)

function OptionRow({
  option,
  lifted,
  onStep,
  onRename,
  onRenamed,
  onColor,
  onRemove,
}: {
  option: SelectOption
  lifted: boolean
  onStep: (by: 1 | -1) => void
  onRename: (name: string) => void
  onRenamed: () => void
  onColor: (color: SelectOption["color"]) => void
  onRemove: () => void
}) {
  const { setNodeRef, listeners } = useDraggable({ id: option.id })
  return (
    <div
      className={cn("flex items-center gap-1 py-0.5", lifted && "opacity-40")}
    >
      <button
        ref={setNodeRef}
        {...listeners}
        type="button"
        aria-label={`Move ${option.name}`}
        data-tip="Drag to move, or press the arrow keys"
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
          event.preventDefault()
          onStep(event.key === "ArrowUp" ? -1 : 1)
        }}
        className="flex h-6 w-4 shrink-0 cursor-grab items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
      >
        <GripVerticalIcon className="size-3.5" />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Color of ${option.name}`}
          data-tip="Color"
          className={cn(
            "size-6 shrink-0 outline-none focus-visible:ring-1 focus-visible:ring-ring",
            optionColors[option.color]
          )}
        />
        <DropdownMenuContent align="start" className="w-36">
          {OPTION_COLORS.map((color) => (
            <DropdownMenuItem key={color} onClick={() => onColor(color)}>
              <span
                aria-hidden
                className={cn("size-4 shrink-0", optionColors[color])}
              />
              {colorName(color)}
              {color === option.color && <CheckIcon className="ml-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <LiveInput
        aria-label={`Name of option ${option.name}`}
        maxLength={100}
        value={option.name}
        onType={onRename}
        onBlur={onRenamed}
        className="h-6"
      />
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Delete option ${option.name}`}
        onClick={onRemove}
      >
        <XIcon />
      </Button>
    </div>
  )
}

function NewOption({
  column: { id, options = [] },
  group,
  add,
}: {
  column: Column
  group?: StatusGroup
  add: (change: ReturnType<typeof addOption>) => void
}) {
  const [name, setName] = useState("")
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!name.trim()) return
        const option = createOption(name.trim(), options)
        add(addOption(id, group ? { ...option, group } : option))
        setName("")
      }}
    >
      <Input
        aria-label={group ? `New option in ${groupNames[group]}` : "New option"}
        placeholder="Add an option, then Enter"
        maxLength={100}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className={cn(
          "h-6 pointer-coarse:h-9",
          group && "ml-5 w-[calc(100%-1.25rem)]"
        )}
      />
    </form>
  )
}
