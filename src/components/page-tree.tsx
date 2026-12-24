import { useEffect, useRef, useState } from "react"
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  useDraggable,
  useDroppable,
  type DragMoveEvent,
} from "@dnd-kit/core"
import { Link } from "@tanstack/react-router"
import { useDragSensors } from "@/lib/drag"
import {
  ChevronRightIcon,
  EllipsisIcon,
  LayoutTemplateIcon,
  PlusIcon,
  TableIcon,
  Trash2Icon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { PageActions } from "@/components/page-actions"
import { PageIcon } from "@/components/page-icon"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { movePage } from "@/lib/pages"
import {
  ancestors,
  buildTree,
  resolveDrop,
  type DropZone,
  type Page,
  type PageNode,
} from "@/lib/page-tree"

const EXPANDED_KEY = "ws-expanded"

function useExpanded(pages: Page[], activeId?: string) {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]"))
    } catch {
      return new Set()
    }
  })
  useEffect(() => {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]))
  }, [expanded])

  // Buka induk-induknya sekali saat berpindah halaman, supaya pengguna tetap
  // bisa melipatnya lagi setelah itu.
  const parents = activeId
    ? ancestors(pages, activeId)
        .slice(1)
        .map((p) => p.id)
        .join(" ")
    : ""
  const [revealed, setRevealed] = useState("")
  const key = `${activeId}:${parents}`
  if (key !== revealed) {
    setRevealed(key)
    if (parents) {
      setExpanded((current) => new Set([...current, ...parents.split(" ")]))
    }
  }

  const toggle = (id: string, open?: boolean) =>
    setExpanded((current) => {
      const next = new Set(current)
      if (open ?? !next.has(id)) next.add(id)
      else next.delete(id)
      return next
    })
  return { expanded, toggle }
}

type Drop = { id: string; zone: DropZone } | null

function dropFrom(event: DragMoveEvent): Drop {
  const { active, over, activatorEvent, delta } = event
  if (!over || over.id === active.id) return null
  const start =
    activatorEvent instanceof MouseEvent
      ? activatorEvent.clientY
      : ((activatorEvent as TouchEvent).touches?.[0]?.clientY ?? 0)
  const ratio = (start + delta.y - over.rect.top) / over.rect.height
  return {
    id: String(over.id),
    zone: ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "inside",
  }
}

type Actions = {
  activeId?: string
  databases: ReadonlySet<string>
  onCreateTable: (parent: string) => void
  onUseTemplate: (parent: string) => void
  onCreate: (parent: string) => void
  onTrash: (page: Page) => void
}

export function PageTree({ pages, ...actions }: Actions & { pages: Page[] }) {
  const { expanded, toggle } = useExpanded(pages, actions.activeId)
  const [dragged, setDragged] = useState<Page | null>(null)
  const [drop, setDrop] = useState<Drop>(null)
  const sensors = useDragSensors()
  const reset = () => {
    setDragged(null)
    setDrop(null)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={({ active }) =>
        setDragged(pages.find((p) => p.id === active.id) ?? null)
      }
      onDragMove={(event) => {
        const next = dropFrom(event)
        const valid =
          next &&
          resolveDrop(pages, String(event.active.id), next.id, next.zone)
        setDrop(valid ? next : null)
      }}
      onDragCancel={reset}
      onDragEnd={({ active }) => {
        const id = String(active.id)
        const target = drop && resolveDrop(pages, id, drop.id, drop.zone)
        if (drop && target) {
          if (drop.zone === "inside") toggle(drop.id, true)
          void movePage(id, target)
        }
        reset()
      }}
    >
      <ul>
        {buildTree(pages, actions.databases).map((node) => (
          <TreeItem
            key={node.id}
            node={node}
            depth={0}
            expanded={expanded}
            onToggle={toggle}
            drop={drop}
            {...actions}
          />
        ))}
      </ul>
      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div className="flex h-7 w-fit max-w-56 items-center gap-1.5 bg-popover px-2 text-xs shadow-md ring-1 ring-foreground/10">
            <PageIcon page={dragged} />
            <span className="truncate">{dragged.title || "Tanpa judul"}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

function TreeItem({
  node,
  depth,
  expanded,
  onToggle,
  drop,
  activeId,
  databases,
  onCreate,
  onCreateTable,
  onUseTemplate,
  onTrash,
}: Actions & {
  node: PageNode
  depth: number
  expanded: Set<string>
  onToggle: (id: string, open?: boolean) => void
  drop: Drop
}) {
  const row = useRef<HTMLDivElement>(null)
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: node.id })
  const droppable = useDroppable({ id: node.id })
  const open = expanded.has(node.id)
  const active = activeId === node.id
  const zone = drop?.id === node.id ? drop.zone : null
  const title = node.title || "Tanpa judul"
  const isTable = databases.has(node.id)

  useEffect(() => {
    if (active) row.current?.scrollIntoView({ block: "nearest" })
  }, [active])

  return (
    <li>
      <div
        ref={(element) => {
          row.current = element
          droppable.setNodeRef(element)
        }}
        style={{ paddingLeft: depth * 14 }}
        className={cn(
          "group relative flex h-7 items-center pr-1 text-xs text-sidebar-foreground/80 hover:bg-sidebar-accent",
          active && "bg-sidebar-accent font-medium text-sidebar-foreground",
          isDragging && "opacity-40",
          zone === "inside" && "bg-sidebar-accent ring-1 ring-ring ring-inset",
          zone === "before" &&
            "before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-ring",
          zone === "after" &&
            "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-ring"
        )}
      >
        <button
          type="button"
          aria-label={open ? `Lipat ${title}` : `Buka ${title}`}
          aria-expanded={open}
          onClick={() => onToggle(node.id)}
          className={cn(
            "flex size-6 shrink-0 items-center justify-center text-muted-foreground",
            node.children.length === 0 && "invisible"
          )}
        >
          <ChevronRightIcon
            className={cn("size-3.5 transition-transform", open && "rotate-90")}
          />
        </button>
        <Link
          ref={setNodeRef}
          {...listeners}
          to="/p/$pageId"
          params={{ pageId: node.id }}
          aria-current={active ? "page" : undefined}
          draggable={false}
          className="flex h-full min-w-0 flex-1 items-center gap-1.5 outline-none focus-visible:underline"
        >
          <PageIcon page={node} />
          <span className="truncate">{title}</span>
        </Link>
        <div className="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-xs" />}
              aria-label={`Menu ${title}`}
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-48">
              <PageActions page={node} />
              <DropdownMenuSeparator />
              {!isTable && (
                <DropdownMenuItem
                  onClick={() => {
                    onToggle(node.id, true)
                    onCreateTable(node.id)
                  }}
                >
                  <TableIcon />
                  Tambah tabel di dalam
                </DropdownMenuItem>
              )}
              {!isTable && (
                <DropdownMenuItem onClick={() => onUseTemplate(node.id)}>
                  <LayoutTemplateIcon />
                  Tambah dari template
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onTrash(node)}
              >
                <Trash2Icon />
                Pindahkan ke sampah
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`${isTable ? "Tambah baris" : "Tambah sub-halaman"} di ${title}`}
            onClick={() => {
              onToggle(node.id, true)
              onCreate(node.id)
            }}
          >
            <PlusIcon />
          </Button>
        </div>
      </div>
      {open && node.children.length > 0 && (
        <ul>
          {node.children.map((child) => (
            <TreeItem
              key={child.id}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              onToggle={onToggle}
              drop={drop}
              activeId={activeId}
              databases={databases}
              onCreateTable={onCreateTable}
              onUseTemplate={onUseTemplate}
              onCreate={onCreate}
              onTrash={onTrash}
            />
          ))}
        </ul>
      )}
    </li>
  )
}
