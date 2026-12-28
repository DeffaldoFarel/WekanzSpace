import { memo, useMemo, useRef, useState } from "react"
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  useDraggable,
  useDroppable,
  type CollisionDetection,
  type DragMoveEvent,
} from "@dnd-kit/core"
import {
  ChevronsLeftRightIcon,
  ChevronsRightLeftIcon,
  EllipsisIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
} from "lucide-react"
import { RowLink } from "@/components/row-link"
import { Shifts } from "@/components/shifts"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { moveRow, setValue, updateDatabase } from "@/lib/databases"
import { gentleScroll, useDragSensors } from "@/lib/drag"
import type { Painter } from "@/lib/groups"
import { resolveDrop, type Page } from "@/lib/page-tree"
import { settle, settleDrop } from "@/lib/settle"
import {
  cardColumns,
  addOption,
  boardKey,
  changeView,
  createOption,
  getValue,
  groupRows,
  type Column,
  type OptionColor,
  type Row,
  type SelectOption,
  type Values,
  type View,
} from "@/lib/table"
import { footerText } from "@/lib/summary"
import { cn } from "@/lib/utils"
import { tintColors } from "./cell-class"
import { CardValues, QuickAdd, RowTitle, rowName } from "./cards"
import { OptionTag } from "./option-tag"
import { useRowMenu } from "./row-menu"
import { useTableLock } from "./table-lock"

const PAGE_SIZE = 50
const NONE: Row[] = []

/** Tempat jatuh: sebelum kartu `before`, atau di akhir kelompok. */
type Drop = { group: string | null; before: string | null }

/** Celah antar kelompok dan ruang di bawahnya ikut kelompok terdekat. */
function nearestGroup({
  droppableContainers,
  droppableRects,
  pointerCoordinates,
}: Parameters<CollisionDetection>[0]) {
  if (!pointerCoordinates) return []
  const { x } = pointerCoordinates
  return droppableContainers
    .filter(({ id }) => String(id).startsWith("group:"))
    .flatMap(({ id }) => {
      const rect = droppableRects.get(id)
      if (!rect) return []
      return [{ id, distance: Math.max(rect.left - x, x - rect.right, 0) }]
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 1)
}

/** Kartu didahulukan dari kelompoknya, beserta sisi yang ditunjuk. */
const detectCard: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  const card = hits.find((hit) => String(hit.id).startsWith("card:"))
  if (!card) return hits.length > 0 ? hits : nearestGroup(args)
  const rect = args.droppableRects.get(card.id)
  const y = args.pointerCoordinates?.y ?? 0
  const lower = rect ? y > rect.top + rect.height / 2 : false
  return [{ ...card, data: { ...card.data, lower } }]
}

export function BoardView({
  databaseId,
  pages,
  view,
  column,
  columns,
  rows,
  sorted,
  paint,
  summed,
  onAdd,
}: {
  databaseId: string
  pages: Page[]
  view: View
  column: Column
  columns: Column[]
  rows: Row[]
  /** Urutan kartu ditentukan oleh "Urutkan", jadi tidak bisa digeser. */
  sorted: boolean
  paint: Painter
  /** Kolom yang jumlahnya ditulis di kepala tiap kelompok. */
  summed: Column[]
  onAdd: (values: Values, title: string) => Promise<boolean>
}) {
  const sensors = useDragSensors()
  const lock = useTableLock()
  const [dragged, setDragged] = useState<Row | null>(null)
  const [target, setDrop] = useState<Drop | null>(null)
  // Gerakan terakhir bisa baru tercatat setelah tarikannya selesai.
  const drop = dragged && target
  const board = useRef<HTMLDivElement>(null)
  const groups = useMemo(() => groupRows(rows, column), [rows, column])
  const shownColumns = useMemo(
    () => cardColumns(columns).filter((c) => c.id !== column.id),
    [columns, column.id]
  )
  const options = column.options ?? []
  const rowsIn = (group: string | null) => groups.get(group) ?? NONE
  const groupOf = (id: string) =>
    [null, ...options.map((o) => o.id)].find((group) =>
      rowsIn(group).some((r) => r.page.id === id)
    )

  const dropFrom = ({ over, collisions }: DragMoveEvent): Drop | null => {
    if (!over) return null
    const [kind, id] = String(over.id).split(":")
    if (kind === "group") return { group: id || null, before: null }
    const group = groupOf(id)
    if (group === undefined) return null
    if (sorted) return { group, before: null }
    const list = rowsIn(group)
    const index = list.findIndex((r) => r.page.id === id)
    const lower = Boolean(collisions?.[0]?.data?.lower)
    return { group, before: list[index + Number(lower)]?.page.id ?? null }
  }

  const all = [null, ...options]
  const order = all
    .map((option) =>
      rowsIn(option?.id ?? null)
        .map((row) => row.page.id)
        .join(" ")
    )
    .join("|")
  const has = (keys: string[] | undefined, option: SelectOption | null) =>
    keys?.includes(boardKey(column.id, option?.id ?? null)) ?? false
  const hidden = all.filter((option) => has(view.hiddenGroups, option))
  /** Masukkan atau keluarkan sebuah kelompok dari `list`. */
  const mark = (
    list: "collapsed" | "hiddenGroups",
    option: SelectOption | null,
    on: boolean
  ) => {
    const key = boardKey(column.id, option?.id ?? null)
    settle(board.current, {
      items: "[data-board-group]",
      reveal: "[data-settle]",
    })
    updateDatabase(
      databaseId,
      changeView(view.id, ({ [list]: keys = [] }) => ({
        [list]: [
          ...keys.filter((other) => other !== key),
          ...(on ? [key] : []),
        ],
      }))
    )
  }

  const reset = () => {
    setDragged(null)
    setDrop(null)
  }

  const place = (id: string, { group, before }: Drop) => {
    const from = groupOf(id)
    if (from === undefined) return
    if (from !== group) setValue(databaseId, id, column.id, group)
    if (sorted || before === id) return
    const list = rowsIn(group)
    const others = list.filter((r) => r.page.id !== id)
    const found = others.findIndex((r) => r.page.id === before)
    const index = found < 0 ? others.length : found
    if (from === group && list[index]?.page.id === id) return
    const target =
      found >= 0
        ? resolveDrop(pages, id, others[found].page.id, "before")
        : others.length > 0
          ? resolveDrop(pages, id, others.at(-1)!.page.id, "after")
          : null
    if (target) void moveRow(id, target)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detectCard}
      autoScroll={gentleScroll}
      onDragStart={({ active }) =>
        setDragged(rows.find((r) => `card:${r.page.id}` === active.id) ?? null)
      }
      onDragMove={(event) => {
        const next = dropFrom(event)
        setDrop((current) =>
          current?.group === next?.group && current?.before === next?.before
            ? current
            : next
        )
      }}
      onDragCancel={(event) => {
        settleDrop(event)
        reset()
      }}
      onDragEnd={(event) => {
        settleDrop(event)
        const target = dropFrom(event)
        if (dragged && target) place(dragged.page.id, target)
        reset()
      }}
    >
      <div
        ref={board}
        data-settle-area
        className="flex min-h-64 gap-3 overflow-x-auto py-3"
      >
        <Shifts area={board} order={order} rows={rows.length}>
          {all
            .filter((option) => !hidden.includes(option))
            .map((option) => (
              <Group
                key={option?.id ?? ""}
                databaseId={databaseId}
                column={column}
                option={option}
                folded={has(view.collapsed, option)}
                onFold={(folded) => mark("collapsed", option, folded)}
                onHide={() => mark("hiddenGroups", option, true)}
                rows={rowsIn(option?.id ?? null)}
                shownColumns={shownColumns}
                drop={drop?.group === (option?.id ?? null) ? drop : null}
                showLine={!sorted}
                paint={paint}
                summed={summed}
                onAdd={(title) =>
                  onAdd({ [column.id]: option?.id ?? null }, title)
                }
              />
            ))}
        </Shifts>
        {!lock.setup && (
          <div data-board-group className="w-44 shrink-0">
            <QuickAdd
              label="Add group"
              className="h-8 w-full px-2 pointer-coarse:h-10"
              onAdd={(name) => {
                updateDatabase(
                  databaseId,
                  addOption(column.id, createOption(name, options))
                )
                return Promise.resolve(true)
              }}
            >
              <PlusIcon className="size-3.5" /> Add group
            </QuickAdd>
          </div>
        )}
        {hidden.length > 0 && (
          <section
            data-board-group
            aria-label="Hidden groups"
            className="w-44 shrink-0 text-sm"
          >
            <h2 className="flex h-8 items-center px-2 text-muted-foreground">
              Hidden groups
            </h2>
            {hidden.map((option) => (
              <Button
                key={option?.id ?? ""}
                variant="ghost"
                size="sm"
                disabled={lock.setup}
                aria-label={`Show group ${groupName(column, option)}`}
                className="w-full justify-start gap-2 px-2 font-normal"
                onClick={() => mark("hiddenGroups", option, false)}
              >
                <GroupLabel column={column} option={option} />
                <span className="text-muted-foreground tabular-nums">
                  {rowsIn(option?.id ?? null).length}
                </span>
                <EyeIcon className="ml-auto text-muted-foreground" />
              </Button>
            ))}
          </section>
        )}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div className="w-64 border bg-popover p-2.5 shadow-md">
            <p className="text-sm font-medium wrap-break-word">
              <RowTitle row={dragged} />
            </p>
            <CardValues row={dragged} columns={shownColumns} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

const groupName = (column: Column, option: SelectOption | null) =>
  option ? option.name || "Untitled" : `No ${column.name || "group"}`

const GroupLabel = ({
  column,
  option,
}: {
  column: Column
  option: SelectOption | null
}) =>
  option ? (
    <OptionTag option={option} />
  ) : (
    <span className="truncate text-muted-foreground">
      {groupName(column, option)}
    </span>
  )

function Group({
  databaseId,
  column,
  option,
  folded,
  onFold,
  onHide,
  rows,
  shownColumns,
  drop,
  showLine,
  paint,
  summed,
  onAdd,
}: {
  databaseId: string
  column: Column
  option: SelectOption | null
  /** Hanya judulnya; kartu masih bisa dijatuhkan ke sini. */
  folded: boolean
  onFold: (folded: boolean) => void
  onHide: () => void
  rows: Row[]
  shownColumns: Column[]
  drop: Drop | null
  showLine: boolean
  paint: Painter
  summed: Column[]
  onAdd: (title: string) => Promise<boolean>
}) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const { setNodeRef } = useDroppable({ id: `group:${option?.id ?? ""}` })
  const lock = useTableLock()
  const name = groupName(column, option)
  if (folded) {
    return (
      <section
        ref={setNodeRef}
        data-board-group
        aria-label={name}
        className={cn(
          "flex w-10 shrink-0 bg-muted/40",
          drop && "ring-1 ring-ring ring-inset"
        )}
      >
        <button
          type="button"
          aria-expanded={false}
          aria-label={`Expand group ${name}`}
          data-tip="Expand group"
          onClick={() => onFold(false)}
          className="flex w-full flex-col items-center gap-2 py-3 text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <ChevronsLeftRightIcon className="size-3.5 shrink-0" />
          <span className="tabular-nums">{rows.length}</span>
          <span className="flex max-h-60 min-h-0 overflow-hidden [writing-mode:vertical-rl]">
            <GroupLabel column={column} option={option} />
          </span>
        </button>
      </section>
    )
  }
  return (
    <section
      ref={setNodeRef}
      data-board-group
      aria-label={name}
      className={cn(
        "group/column flex shrink-0 flex-col bg-muted/40 p-2",
        // Yang tanpa kelompok jarang dipakai, tetapi tetap bisa dijatuhi kartu.
        option || rows.length > 0 ? "w-68" : "w-36",
        drop && "ring-1 ring-ring ring-inset"
      )}
    >
      <h2 className="flex h-6 items-center gap-2 px-0.5 text-sm">
        <GroupLabel column={column} option={option} />
        <span className="text-muted-foreground tabular-nums">
          {rows.length}
        </span>
        {rows.length > 0 &&
          summed.map((total) => (
            <span
              key={total.id}
              data-tip={`Sum of ${total.name || "Untitled"}`}
              className="ml-auto truncate text-muted-foreground tabular-nums"
            >
              {
                footerText(
                  "sum",
                  total,
                  rows.map((row) => getValue(row, total))
                )?.text
              }
            </span>
          ))}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-xs" />}
            aria-label={`Group ${name} menu`}
            className={cn(
              "shrink-0 opacity-0 group-hover/column:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100",
              (rows.length === 0 || summed.length === 0) && "ml-auto"
            )}
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => onFold(true)}>
              <ChevronsRightLeftIcon /> Collapse
            </DropdownMenuItem>
            {!lock.setup && (
              <DropdownMenuItem onClick={onHide}>
                <EyeOffIcon /> Hide group
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </h2>
      <ul>
        {rows.slice(0, limit).map((row) => (
          <Card
            key={row.page.id}
            databaseId={databaseId}
            column={column}
            row={row}
            shownColumns={shownColumns}
            tint={paint(row)?.[""]}
            line={showLine && drop?.before === row.page.id}
          />
        ))}
      </ul>
      <div data-settle="" className="relative pt-2">
        {drop && showLine && drop.before === null && <DropLine />}
        {rows.length > limit && (
          <Button
            variant="outline"
            size="sm"
            className="mb-1 w-full"
            onClick={() => setLimit((n) => n + PAGE_SIZE)}
          >
            Show {Math.min(PAGE_SIZE, rows.length - limit)} more cards
          </Button>
        )}
        <QuickAdd
          label={`Add card to ${name}`}
          className="h-7 w-full px-1.5 pointer-coarse:h-10"
          onAdd={onAdd}
        >
          <PlusIcon className="size-3.5" /> New card
        </QuickAdd>
      </div>
    </section>
  )
}

const DropLine = () => (
  <div className="pointer-events-none absolute inset-x-0 top-[3px] h-0.5 bg-ring" />
)

const Card = memo(function Card({
  databaseId,
  column,
  row,
  shownColumns,
  tint,
  line,
}: {
  databaseId: string
  column: Column
  row: Row
  shownColumns: Column[]
  tint?: OptionColor
  line: boolean
}) {
  const id = `card:${row.page.id}`
  const locked = useTableLock().rows
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id,
    disabled: locked,
  })
  const { setNodeRef: setDropRef } = useDroppable({ id })
  const name = rowName(row)
  const current = column.options?.find((o) => o.id === row.values[column.id])
  const moveTo = (option: string | null) =>
    setValue(databaseId, row.page.id, column.id, option)
  const { onContextMenu, menu, button } = useRowMenu(row, {
    children: (
      <DropdownMenuGroup>
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        {(column.options ?? [])
          .filter((option) => option !== current)
          .map((option) => (
            <DropdownMenuItem key={option.id} onClick={() => moveTo(option.id)}>
              <OptionTag option={option} />
            </DropdownMenuItem>
          ))}
        {current && (
          <DropdownMenuItem onClick={() => moveTo(null)}>
            No {column.name || "group"}
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
    ),
  })
  return (
    // Jaraknya bagian dari kartu, supaya tidak ada celah saat menjatuhkan.
    <li
      ref={setDropRef}
      data-settle={row.page.id}
      onContextMenu={onContextMenu}
      className="group/card relative pt-2"
    >
      {menu}
      {line && <DropLine />}
      <div
        ref={setNodeRef}
        {...listeners}
        className={cn(
          "relative border bg-background hover:border-ring/60",
          tint && cn("bg-(--tint)", tintColors[tint]),
          isDragging && "opacity-40"
        )}
      >
        <RowLink
          id={row.page.id}
          className="block p-2.5 outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <span className="block pr-5 text-sm font-medium wrap-break-word">
            <RowTitle row={row} />
          </span>
          <CardValues row={row} columns={shownColumns} />
        </RowLink>
        {!locked && (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`${name} menu`}
            className="absolute top-1.5 right-1.5 opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
            {...button}
          >
            <EllipsisIcon />
          </Button>
        )}
      </div>
    </li>
  )
})
