import { createContext, useContext, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  useDraggable,
  type CollisionDetection,
  type DragMoveEvent,
} from "@dnd-kit/core"
import {
  ArrowDownIcon,
  ArrowDownNarrowWideIcon,
  ArrowDownWideNarrowIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  UngroupIcon,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { groupKey, groupName, type RowGroup } from "@/lib/groups"
import type { GroupOrder } from "@/lib/table"
import { isTouch, pointOf, type Point } from "./row-menu"

type Head = { group: RowGroup; element: HTMLElement }
type Heads = Map<string, Head>
type Opened = {
  group: RowGroup
  anchor: HTMLElement | Point
  from: HTMLElement
  /** Kelompok tepat sebelum dan sesudahnya. */
  previous?: RowGroup
  next?: RowGroup
}
type Line = Record<"left" | "top" | "width" | "height", number>
type Target = { beside: RowGroup; after: boolean; line: Line }

const PREFIX = "head:"
/** Dua kelompok di kisi bisa bernama sama, jadi tingkatnya ikut ditulis. */
const idOf = (group: RowGroup) =>
  `${PREFIX}${group.by.level ?? 0}:${groupKey(group)}`

const GroupOrderContext = createContext<{
  movable: boolean
  register: (id: string, head: Head | null) => void
  open: (group: RowGroup, anchor: Opened["anchor"], from: HTMLElement) => void
}>({ movable: false, register: () => {}, open: () => {} })
export const GroupOrderProvider = GroupOrderContext.Provider

/** Kelompok yang memuat keduanya sama, dengan urutan di layar. */
function siblingsOf(heads: Heads, { by, within }: RowGroup): Head[] {
  const parent = within && groupKey(within)
  return [...heads.values()]
    .filter(
      ({ group }) =>
        group.by.level === by.level &&
        (group.within && groupKey(group.within)) === parent
    )
    .sort((a, b) =>
      a.element.compareDocumentPosition(b.element) &
      Node.DOCUMENT_POSITION_FOLLOWING
        ? -1
        : 1
    )
}

/** Garis di tepi awal `head`, atau di ujung kelompok terakhir. */
function lineAt(heads: Heads, head: Head, after: boolean): Line {
  const { element, group } = head
  const own = element.getBoundingClientRect()
  const box = (
    element.closest("[data-group-box]") ?? element
  ).getBoundingClientRect()
  const frame = element.closest("[data-tables]")!.getBoundingClientRect()
  if (group.by.side === "top") {
    const left = after ? box.right + 4 : own.left - 6
    return { left, top: own.top, width: 2, height: own.height }
  }
  let top = own.top - 1
  if (after) {
    // Judul berikutnya, juga yang tingkatnya lain, menandai ujungnya.
    const below = [...heads.values()]
      .map(({ element }) => element.getBoundingClientRect().top)
      .filter((other) => other > own.top + 1 && other < box.bottom)
    const inner = group.within ? below : []
    top = Math.min(...inner, box.bottom) - 1
  }
  const left = Math.max(own.left, frame.left)
  const right = Math.min(box.right, frame.right)
  return { left, top, width: right - left, height: 2 }
}

/** Menarik judul kelompok, dan menu di klik kanannya. */
export function useGroupOrder(
  movable: boolean,
  onPlace: (group: RowGroup, beside: RowGroup, after: boolean) => void
) {
  const heads = useRef<Heads>(new Map())
  const [dragged, setDragged] = useState<RowGroup | null>(null)
  const [line, setLine] = useState<Line | null>(null)
  const [opened, setOpened] = useState<Opened | null>(null)

  const detect: CollisionDetection = ({ active, pointerCoordinates }) => {
    const own = heads.current.get(String(active.id))
    if (!own || !pointerCoordinates) return []
    const sideways = own.group.by.side === "top"
    const at = sideways ? pointerCoordinates.x : pointerCoordinates.y
    const siblings = siblingsOf(heads.current, own.group)
    const past = siblings.findIndex(({ element }) => {
      const { left, right, top, bottom } = element.getBoundingClientRect()
      return at < (sideways ? left + right : top + bottom) / 2
    })
    const index = past < 0 ? siblings.length : past
    const from = siblings.indexOf(own)
    // Di kedua sisinya sendiri berarti tidak berpindah.
    if (index === from || index === from + 1) return []
    const after = index === siblings.length
    const beside = siblings[after ? index - 1 : index]
    const target: Target = {
      beside: beside.group,
      after,
      line: lineAt(heads.current, beside, after),
    }
    return [{ id: "group", data: target }]
  }
  const targetOf = ({ collisions }: DragMoveEvent) =>
    collisions?.[0]?.data as Target | undefined
  const reset = () => {
    setDragged(null)
    setLine(null)
  }

  return {
    opened,
    close: () => setOpened(null),
    context: {
      movable,
      register: (id: string, head: Head | null) => {
        if (head) heads.current.set(id, head)
        else heads.current.delete(id)
      },
      open: (group: RowGroup, anchor: Opened["anchor"], from: HTMLElement) => {
        const siblings = siblingsOf(heads.current, group)
        const id = idOf(group)
        const index = siblings.findIndex((head) => idOf(head.group) === id)
        setOpened({
          group,
          anchor,
          from,
          previous: siblings[index - 1]?.group,
          next: siblings[index + 1]?.group,
        })
      },
    },
    /** Untuk DndContext baris-barisnya, yang juga memuat judul ini. */
    drag: {
      owns: (id: unknown) => String(id).startsWith(PREFIX),
      detect,
      onStart: (id: unknown) =>
        setDragged(heads.current.get(String(id))?.group ?? null),
      onMove: (event: DragMoveEvent) => setLine(targetOf(event)?.line ?? null),
      onEnd: (event: DragMoveEvent) => {
        const target = targetOf(event)
        if (dragged && target) onPlace(dragged, target.beside, target.after)
        reset()
      },
      onCancel: reset,
      overlay: dragged && (
        <>
          <div className="w-fit max-w-64 truncate border bg-popover px-2 py-1 text-sm font-medium shadow-md">
            {dragged.label}
          </div>
          {line &&
            createPortal(
              <div
                data-group-line
                className="pointer-events-none fixed z-40 bg-ring"
                style={line}
              />,
              document.body
            )}
        </>
      ),
    },
  }
}
export type GroupDrag = ReturnType<typeof useGroupOrder>["drag"]

/** Judul kelompok yang bisa ditarik, dengan menu di klik kanannya. */
export function useGroupHead(group: RowGroup) {
  const { movable, register, open } = useContext(GroupOrderContext)
  const id = idOf(group)
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id,
    disabled: !movable,
  })
  return {
    isDragging,
    head: {
      ref: (element: HTMLElement | null) => {
        setNodeRef(element)
        register(id, element && { group, element })
      },
      ...listeners,
      onContextMenu: (event: React.MouseEvent<HTMLElement>) => {
        event.stopPropagation()
        if (!movable || isTouch(event)) return
        event.preventDefault()
        open(group, pointOf(event), event.currentTarget)
      },
    },
  }
}

/** `openMenu` kosong bila tabelnya terkunci. */
export function useGroupMenu(group: RowGroup) {
  const { movable, open } = useContext(GroupOrderContext)
  return {
    openMenu: movable
      ? (button: HTMLElement) => open(group, button, button)
      : undefined,
  }
}

export function GroupMenu({
  opened: { group, anchor, from, previous, next },
  order,
  onClose,
  onPlace,
  onOrder,
  onFold,
  onUngroup,
}: {
  opened: Opened
  order: GroupOrder
  onClose: () => void
  onPlace: (group: RowGroup, beside: RowGroup, after: boolean) => void
  onOrder: (order: "asc" | "desc") => void
  /** Semua kelompok di tingkatnya; kosong bila tidak bisa dilipat. */
  onFold?: (closed: boolean) => void
  onUngroup: () => void
}) {
  const sideways = group.by.side === "top"
  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuContent
        anchor={
          "x" in anchor
            ? { getBoundingClientRect: () => new DOMRect(anchor.x, anchor.y) }
            : anchor
        }
        sideOffset={"x" in anchor ? 0 : undefined}
        finalFocus={() => (from.isConnected ? from : false)}
        className="w-52"
        aria-label={`Actions for ${groupName(group)}`}
      >
        <DropdownMenuItem
          disabled={!previous}
          onClick={() => onPlace(group, previous!, false)}
        >
          {sideways ? <ArrowLeftIcon /> : <ArrowUpIcon />}
          {sideways ? "Move left" : "Move up"}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!next}
          onClick={() => onPlace(group, next!, true)}
        >
          {sideways ? <ArrowRightIcon /> : <ArrowDownIcon />}
          {sideways ? "Move right" : "Move down"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={order === "asc"}
          onClick={() => onOrder("asc")}
        >
          <ArrowDownNarrowWideIcon /> Sort groups ascending
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={order === "desc"}
          onClick={() => onOrder("desc")}
        >
          <ArrowDownWideNarrowIcon /> Sort groups descending
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {onFold && (
          <>
            <DropdownMenuItem onClick={() => onFold(false)}>
              <ChevronsUpDownIcon /> Expand all groups
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onFold(true)}>
              <ChevronsDownUpIcon /> Collapse all groups
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onClick={onUngroup}>
          <UngroupIcon /> Ungroup
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
