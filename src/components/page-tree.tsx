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
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Fold } from "@/components/fold"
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
import { movePage, renamePage } from "@/lib/pages"
import { settleDrop } from "@/lib/settle"
import {
  nameOf,
  ancestors,
  buildTree,
  outsideTree,
  resolveDrop,
  type DropZone,
  type Page,
  type PageNode,
} from "@/lib/page-tree"

/** Setinggi barisnya, supaya dua tombol yang bersebelahan tidak tertukar. */
const rowButton = "pointer-coarse:h-11 pointer-coarse:w-10"

const EXPANDED_KEY = "ws-expanded"

function useExpanded(pages: Page[], activeId?: string) {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]"))
    } catch {
      return new Set()
    }
  })
  /** Yang baru dilipat atau dibuka dengan panahnya; hanya ini yang bergerak. */
  const [folding, setFolding] = useState<string | null>(null)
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
    setFolding(null)
    if (parents) {
      setExpanded((current) => new Set([...current, ...parents.split(" ")]))
    }
  }

  const toggle = (id: string, open?: boolean) => {
    setFolding(open === undefined ? id : null)
    setExpanded((current) => {
      const next = new Set(current)
      if (open ?? !next.has(id)) next.add(id)
      else next.delete(id)
      return next
    })
  }
  return { expanded, folding, toggle }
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
  onUseTemplate: (parent: string) => void
  onCreate: (parent: string) => void
  onTrash: (page: Page) => void
}

export function PageTree({
  pages,
  activeId: openId,
  ...others
}: Actions & { pages: Page[] }) {
  const { databases } = others
  // Tabel dan baris tidak ada di sini, jadi halaman tempatnya yang disorot.
  const outside = outsideTree(pages, databases)
  const activeId =
    openId && ancestors(pages, openId).find((p) => !outside.has(p.id))?.id
  const actions = { ...others, activeId, openId }
  const { expanded, folding, toggle } = useExpanded(pages, activeId)
  const [dragged, setDragged] = useState<Page | null>(null)
  const [target, setDrop] = useState<Drop>(null)
  // Gerakan terakhir bisa baru tercatat setelah tarikannya selesai.
  const drop = dragged && target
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
      onDragCancel={(event) => {
        settleDrop(event)
        reset()
      }}
      onDragEnd={(event) => {
        settleDrop(event)
        const id = String(event.active.id)
        const place = drop && resolveDrop(pages, id, drop.id, drop.zone)
        if (drop && place) {
          if (drop.zone === "inside") toggle(drop.id, true)
          void movePage(id, place)
        }
        reset()
      }}
    >
      <ul data-settle-area>
        {buildTree(pages, actions.databases).map((node) => (
          <TreeItem
            key={node.id}
            node={node}
            depth={0}
            expanded={expanded}
            folding={folding}
            onToggle={toggle}
            drop={drop}
            {...actions}
          />
        ))}
      </ul>
      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div className="flex h-7 w-fit max-w-56 items-center gap-1.5 bg-popover px-2 text-sm shadow-md ring-1 ring-foreground/10">
            <PageIcon page={dragged} />
            <span className="truncate">{nameOf(dragged)}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

/** Nama halaman yang sedang diganti di tempatnya. */
function RenameInput({
  page,
  onDone,
}: {
  page: Page
  /** `byKey` bila diakhiri dari papan ketik. */
  onDone: (byKey: boolean) => void
}) {
  const [name, setName] = useState(page.title ?? "")
  const save = () => {
    const next = name.trim()
    if (next && next !== page.title) renamePage(page.id, next)
  }
  return (
    <input
      autoFocus
      aria-label="Page name"
      maxLength={500}
      value={name}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setName(event.target.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === "Enter") save()
        else if (event.key !== "Escape") return
        event.preventDefault()
        onDone(true)
      }}
      onBlur={() => {
        save()
        onDone(false)
      }}
      className="h-6 min-w-0 flex-1 border border-ring bg-background px-1 text-sm font-normal text-foreground outline-none"
    />
  )
}

function TreeItem({
  node,
  depth,
  expanded,
  folding,
  onToggle,
  drop,
  activeId,
  openId,
  databases,
  onCreate,
  onUseTemplate,
  onTrash,
}: Actions & {
  /** Halaman yang terbuka, juga bila ia tidak ada di sini. */
  openId?: string
  node: PageNode
  depth: number
  expanded: Set<string>
  folding: string | null
  onToggle: (id: string, open?: boolean) => void
  drop: Drop
}) {
  const row = useRef<HTMLDivElement>(null)
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: node.id })
  const droppable = useDroppable({ id: node.id })
  const open = expanded.has(node.id)
  const hasChildren = node.children.length > 0
  const indent = 2 + depth * 20
  const icon = (
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center",
        hasChildren &&
          "group-focus-within:invisible group-hover:invisible pointer-coarse:invisible"
      )}
    >
      <PageIcon page={node} />
    </span>
  )
  const active = activeId === node.id
  const zone = drop?.id === node.id ? drop.zone : null
  const title = nameOf(node)
  const isTable = databases.has(node.id)
  const [renaming, setRenaming] = useState(false)
  const rename = () => !node.locked && setRenaming(true)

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
        data-settle={node.id}
        style={{ paddingLeft: indent }}
        className={cn(
          "group relative flex h-7 items-center pr-1 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent pointer-coarse:h-11",
          active && "active-page",
          isDragging && "opacity-40",
          zone === "inside" && "bg-sidebar-accent ring-1 ring-ring ring-inset",
          zone === "before" &&
            "before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-ring",
          zone === "after" &&
            "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-ring"
        )}
      >
        {/* Panahnya menimpa ikon: muncul saat barisnya disorot, dan selalu
            tampak di layar sentuh. */}
        {hasChildren && (
          <button
            type="button"
            aria-label={open ? `Collapse ${title}` : `Expand ${title}`}
            aria-expanded={open}
            onClick={() => onToggle(node.id)}
            style={{ left: indent }}
            className="absolute z-10 flex size-6 items-center justify-center text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:-ml-1 pointer-coarse:h-11 pointer-coarse:w-8 pointer-coarse:opacity-100"
          >
            <ChevronRightIcon
              className={cn(
                "size-3.5 transition-transform",
                open && "rotate-90"
              )}
            />
          </button>
        )}
        {renaming ? (
          <div className="flex min-w-0 flex-1 items-center gap-0.5">
            {icon}
            <RenameInput
              page={node}
              onDone={(byKey) => {
                setRenaming(false)
                if (!byKey) return
                requestAnimationFrame(() =>
                  row.current?.querySelector("a")?.focus()
                )
              }}
            />
          </div>
        ) : (
          <Link
            ref={setNodeRef}
            {...listeners}
            to="/p/$pageId"
            params={{ pageId: node.id }}
            aria-current={openId === node.id ? "page" : undefined}
            draggable={false}
            onDoubleClick={rename}
            onKeyDown={(event) => event.key === "F2" && rename()}
            className="flex h-full min-w-0 flex-1 items-center gap-0.5 outline-none focus-visible:underline"
          >
            {icon}
            <span className="truncate">{title}</span>
          </Link>
        )}
        <div className="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon-xs" className={rowButton} />
              }
              aria-label={`${title} menu`}
              title="Page menu"
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-48">
              {!node.locked && (
                <DropdownMenuItem onClick={rename}>
                  <PencilIcon />
                  Rename
                </DropdownMenuItem>
              )}
              <PageActions page={node} />
              <DropdownMenuSeparator />
              {!isTable && (
                <DropdownMenuItem onClick={() => onUseTemplate(node.id)}>
                  <LayoutTemplateIcon />
                  Add from template
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                variant="destructive"
                disabled={Boolean(node.locked)}
                onClick={() => onTrash(node)}
              >
                <Trash2Icon />
                Move to Trash
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="icon-xs"
            className={rowButton}
            aria-label={`${isTable ? "Add row" : "Add sub-page"} to ${title}`}
            title={isTable ? "Add row" : "Add sub-page"}
            onClick={() => {
              onToggle(node.id, true)
              onCreate(node.id)
            }}
          >
            <PlusIcon />
          </Button>
        </div>
      </div>
      <Fold open={open && hasChildren} animated={folding === node.id}>
        <ul>
          {node.children.map((child) => (
            <TreeItem
              key={child.id}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              folding={folding}
              onToggle={onToggle}
              drop={drop}
              activeId={activeId}
              openId={openId}
              databases={databases}
              onUseTemplate={onUseTemplate}
              onCreate={onCreate}
              onTrash={onTrash}
            />
          ))}
        </ul>
      </Fold>
    </li>
  )
}
