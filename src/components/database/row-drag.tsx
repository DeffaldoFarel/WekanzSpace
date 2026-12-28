import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  useDraggable,
  useDroppable,
  type CollisionDetection,
  type DragMoveEvent,
} from "@dnd-kit/core"
import { GripVerticalIcon } from "lucide-react"
import { gentleScroll, useDragSensors } from "@/lib/drag"
import { moveRow } from "@/lib/databases"
import { resolveDrop, type Page } from "@/lib/page-tree"
import { settleDrop } from "@/lib/settle"
import type { Row } from "@/lib/table"
import { cn } from "@/lib/utils"
import { RowTitle, rowName } from "./cards"
import type { GroupDrag } from "./group-order"
import { useRowMenu } from "./row-menu"
import { useTableLock } from "./table-lock"

export type Drop = { id: string; after: boolean }
type RowOrder = {
  /** Null bila urutannya ditentukan oleh "Urutkan". */
  move: ((id: string, by: -1 | 1) => void) | null
  /** Baris baru di atas atau di bawahnya. */
  insert?: (id: string, after: boolean) => void
  dragged: string | null
  drop: Drop | null
}
const RowOrderContext = createContext<RowOrder>({
  move: null,
  dragged: null,
  drop: null,
})

/** Sejauh ini di luar daftar masih dianggap menunjuk baris terdekat. */
const REACH = 60

/** Baris selebar daftar cukup dicocokkan tingginya; pegangannya di luar baris. */
const detectRow: CollisionDetection = ({
  droppableContainers,
  droppableRects,
  pointerCoordinates,
}) => {
  if (!pointerCoordinates) return []
  const { y } = pointerCoordinates
  return droppableContainers
    .flatMap(({ id }) => {
      const rect = droppableRects.get(id)
      if (!rect) return []
      const distance = Math.max(rect.top - y, y - rect.bottom, 0)
      const after = y > rect.top + rect.height / 2
      return distance > REACH ? [] : [{ id, data: { distance, after } }]
    })
    .sort((a, b) => a.data.distance - b.data.distance)
    .slice(0, 1)
}

/** Tabel yang berjajar: kelompok di kolom kursornya lebih dulu. */
const detectBeside: CollisionDetection = ({
  droppableContainers,
  droppableRects,
  pointerCoordinates,
}) => {
  if (!pointerCoordinates) return []
  const { x, y } = pointerCoordinates
  return droppableContainers
    .flatMap(({ id }) => {
      const rect = droppableRects.get(id)
      if (!rect) return []
      const beside = Math.max(rect.left - x, x - rect.right, 0)
      const distance = Math.max(rect.top - y, y - rect.bottom, 0)
      const after = y > rect.top + rect.height / 2
      return beside > REACH ? [] : [{ id, data: { beside, distance, after } }]
    })
    .sort(
      ({ data: a }, { data: b }) =>
        a.beside - b.beside || a.distance - b.distance
    )
    .slice(0, 1)
}

const detectTile: CollisionDetection = (args) => {
  const [hit] = pointerWithin(args)
  const rect = hit && args.droppableRects.get(hit.id)
  if (!rect) return []
  const after = args.pointerCoordinates!.x > rect.left + rect.width / 2
  return [{ id: hit.id, data: { after } }]
}

/** Baris di dalamnya bisa digeser, selama tidak sedang diurutkan. */
export function RowOrderArea({
  pages,
  rows,
  sorted,
  tiles = false,
  beside = false,
  groups,
  onPlace,
  onInsert,
  children,
}: {
  pages: Page[]
  rows: Row[]
  sorted: boolean
  /** Tersusun menyamping seperti galeri, bukan ke bawah. */
  tiles?: boolean
  /** Terbagi ke beberapa daftar yang berjajar ke samping. */
  beside?: boolean
  /** Judul kelompoknya juga bisa digeser. */
  groups?: GroupDrag
  /**
   * Dipanggil sebelum baris `id` dijatuhkan. Mengembalikan tempat jatuhnya,
   * `null` untuk membatalkan, dan `moved` bila barisnya berpindah induk atau
   * kelompok sehingga urutannya tetap harus disimpan.
   */
  onPlace?: (id: string, drop: Drop) => { drop: Drop; moved: boolean } | null
  onInsert?: RowOrder["insert"]
  children: React.ReactNode
}) {
  const sensors = useDragSensors()
  const [dragged, setDragged] = useState<Row | null>(null)
  const [target, setDrop] = useState<Drop | null>(null)
  // Gerakan terakhir bisa baru tercatat setelah tarikannya selesai.
  const drop = dragged && target

  const indexOf = (id: string) => rows.findIndex((r) => r.page.id === id)
  /** Mengembalikan false bila barisnya tidak bisa berada di sana. */
  const place = (id: string, wanted: Drop) => {
    if (wanted.id === id) return false
    const placed = onPlace
      ? onPlace(id, wanted)
      : { drop: wanted, moved: false }
    if (!placed) return false
    const { id: target, after } = placed.drop
    const neighbor = rows[indexOf(target) + (after ? 1 : -1)]
    if (!placed.moved && neighbor?.page.id === id) return true
    const position = resolveDrop(pages, id, target, after ? "after" : "before")
    if (position) void moveRow(id, position)
    return true
  }
  const dropFrom = ({ active, collisions }: DragMoveEvent): Drop | null => {
    const hit = collisions?.[0]
    if (!hit || hit.id === active.id) return null
    return { id: String(hit.id), after: Boolean(hit.data?.after) }
  }
  // Baris selebar daftarnya hanya bergerak ke atas dan ke bawah.
  const axis = tiles || beside ? undefined : "y"
  const reset = () => {
    setDragged(null)
    setDrop(null)
  }

  // Semua baris memakai isi konteksnya, jadi isinya hanya boleh berganti bila
  // memang ada yang berubah.
  const stepBy = (id: string, by: -1 | 1) => {
    // Lewati bagiannya sendiri, yang ikut berpindah bersamanya.
    for (let at = indexOf(id) + by; rows[at]; at += by) {
      if (place(id, { id: rows[at].page.id, after: by > 0 })) return
    }
  }
  const latest = useRef({ stepBy, onInsert })
  useEffect(() => {
    latest.current = { stepBy, onInsert }
  })
  const move = useCallback(
    (id: string, by: -1 | 1) => latest.current.stepBy(id, by),
    []
  )
  const insert = useCallback(
    (id: string, after: boolean) => latest.current.onInsert?.(id, after),
    []
  )
  const insertable = !sorted && onInsert !== undefined
  const draggedId = dragged?.page.id ?? null
  const order = useMemo<RowOrder>(
    () => ({
      drop,
      dragged: draggedId,
      insert: insertable ? insert : undefined,
      move: sorted ? null : move,
    }),
    [drop, draggedId, insertable, insert, sorted, move]
  )

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) =>
        groups?.owns(args.active.id)
          ? groups.detect(args)
          : (tiles ? detectTile : beside ? detectBeside : detectRow)(args)
      }
      autoScroll={gentleScroll}
      onDragStart={({ active }) => {
        if (groups?.owns(active.id)) groups.onStart(active.id)
        else setDragged(rows[indexOf(String(active.id))] ?? null)
      }}
      onDragMove={(event) => {
        if (groups?.owns(event.active.id)) return groups.onMove(event)
        const next = dropFrom(event)
        setDrop((current) =>
          current?.id === next?.id && current?.after === next?.after
            ? current
            : next
        )
      }}
      onDragCancel={(event) => {
        settleDrop(event, { axis })
        groups?.onCancel()
        reset()
      }}
      onDragEnd={(event) => {
        settleDrop(event, { axis })
        if (groups?.owns(event.active.id)) return groups.onEnd(event)
        const target = dropFrom(event)
        if (dragged && target) place(dragged.page.id, target)
        reset()
      }}
    >
      <RowOrderContext value={order}>{children}</RowOrderContext>
      <DragOverlay dropAnimation={null}>
        {groups?.overlay}
        {dragged && (
          <div className="w-fit max-w-64 truncate border bg-popover px-2 py-1 text-sm shadow-md">
            <RowTitle row={dragged} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

/** Baris sebagai tempat jatuh, di dalam RowOrderArea. */
export function useRowDrop(id: string) {
  const { dragged, drop } = useContext(RowOrderContext)
  const { setNodeRef } = useDroppable({ id })
  /** Sisi tempat baris yang ditarik akan jatuh. */
  const side = drop?.id === id ? (drop.after ? "after" : "before") : null
  return { setDropRef: setNodeRef, side, isDragging: dragged === id } as const
}

/** Bagian baris yang bisa ditarik. */
export function useRowDrag(id: string) {
  const { move } = useContext(RowOrderContext)
  const { setNodeRef, listeners } = useDraggable({
    id,
    disabled: move === null,
  })
  return { setDragRef: setNodeRef, listeners, move }
}

export const RowDropLine = ({ side }: { side: "before" | "after" | null }) =>
  side && (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-ring",
        side === "before" ? "-top-px" : "-bottom-px"
      )}
    />
  )

/**
 * Pegangan di kiri baris: ditarik, atau digeser dengan panah atas dan bawah.
 * Menekannya membuka menu barisnya, juga saat urutannya tidak bisa diubah.
 */
export function RowGrip({
  row,
  onSelect,
  className,
}: {
  row: Row
  /** Mencentang barisnya, bila tampilannya punya kotak centang. */
  onSelect?: () => void
  className?: string
}) {
  const { setDragRef, listeners, move } = useRowDrag(row.page.id)
  const { insert } = useContext(RowOrderContext)
  const button = useRef<HTMLButtonElement>(null)
  const { menu, button: opener } = useRowMenu(row, {
    onSelect,
    onInsert: insert && ((after) => insert(row.page.id, after)),
  })
  const locked = useTableLock().rows
  const { position } = row.page
  const refocus = useRef(false)
  // Elemen yang dipindahkan di halaman kehilangan fokusnya.
  useLayoutEffect(() => {
    if (refocus.current) button.current?.focus()
    refocus.current = false
  }, [position])

  if (locked) return null
  return (
    <>
      <button
        ref={(element) => {
          button.current = element
          setDragRef(element)
        }}
        type="button"
        {...listeners}
        aria-label={`${move ? "Move" : "Actions for"} ${rowName(row)}`}
        {...opener}
        data-tip={move ? "Drag to move, click for actions" : "Row actions"}
        onKeyDown={(event) => {
          if (!move) return
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
          event.preventDefault()
          refocus.current = true
          move(row.page.id, event.key === "ArrowUp" ? -1 : 1)
        }}
        className={cn(
          "flex w-5 items-center justify-center text-muted-foreground opacity-0 outline-none group-hover/row:opacity-100 focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring aria-expanded:opacity-100 pointer-coarse:z-10 pointer-coarse:opacity-100",
          // Di layar sentuh daerah tekannya lebih lebar dari gambarnya.
          "pointer-coarse:after:absolute pointer-coarse:after:inset-y-0 pointer-coarse:after:-right-2 pointer-coarse:after:left-0",
          move && "cursor-grab",
          className
        )}
      >
        <GripVerticalIcon className="size-3.5" />
      </button>
      {menu}
    </>
  )
}
