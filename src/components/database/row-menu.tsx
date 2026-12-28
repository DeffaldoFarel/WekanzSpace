import { useContext, useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import {
  ArrowDownToLineIcon,
  ArrowUpToLineIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ClipboardCopyIcon,
  CopyIcon,
  CornerDownRightIcon,
  EraserIcon,
  LinkIcon,
  ListFilterIcon,
  Maximize2Icon,
  PanelRightOpenIcon,
  SquareArrowOutUpRightIcon,
  SquareCheckIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import { errorMessage } from "@/lib/baseforge"
import { copyLink } from "@/lib/copy-link"
import { duplicatePage } from "@/lib/copy-pages"
import { rowCreated } from "@/lib/databases"
import { hasRoom, useOpenRow } from "@/lib/row-panel"
import type { Row } from "@/lib/table"
import { plural } from "@/lib/utils"
import { trashRow } from "./cards"
import { SubItemsContext } from "./sub-items"
import { useTableLock } from "./table-lock"
import { nameOf } from "@/lib/page-tree"

/** Yang bisa dilakukan atas sel yang diklik, atau seluruh blok pilihannya. */
export type CellActions = {
  count: number
  copy: () => void
  /** Kosong bila tidak ada isinya yang bisa dihapus. */
  clear?: () => void
  /** Hanya untuk satu sel. */
  filter?: () => void
}

/** Titik di layar sebagai tempat munculnya menu. */
export type Point = { x: number; y: number }
export const pointOf = ({ clientX, clientY }: React.MouseEvent): Point => ({
  x: clientX,
  y: clientY,
})

/** Tindakan atas satu baris, dari pegangan, tombol, atau klik kanannya. */
export function RowMenu({
  row: { page },
  anchor,
  focusBack,
  onClose,
  onSelect,
  onInsert,
  cell,
  children,
}: {
  row: Row
  anchor: HTMLElement | Point
  /** Yang mendapat fokus lagi setelah menunya ditutup. */
  focusBack: HTMLElement | null
  onClose: () => void
  onSelect?: () => void
  /** Baris baru di sebelahnya; kosong bila urutannya tidak bisa ditentukan. */
  onInsert?: (after: boolean) => void
  cell?: CellActions
  /** Pilihan milik tampilannya sendiri, di paling atas. */
  children?: React.ReactNode
}) {
  const navigate = useNavigate()
  const subItems = useContext(SubItemsContext)
  const openRow = useOpenRow("side")
  // Nama baris yang baru disisipkan langsung diketik; fokusnya jangan direbut.
  const inserted = useRef(false)
  const insert = (after: boolean) => {
    inserted.current = true
    onInsert?.(after)
  }
  const duplicate = async () => {
    try {
      rowCreated(await duplicatePage(page.id))
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }
  const many = cell && cell.count > 1 ? plural(cell.count, "cell") : "cell"
  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuContent
        anchor={
          "x" in anchor
            ? { getBoundingClientRect: () => new DOMRect(anchor.x, anchor.y) }
            : anchor
        }
        sideOffset={"x" in anchor ? 0 : undefined}
        finalFocus={() => (inserted.current ? false : focusBack)}
        className="w-52"
        aria-label={`Actions for ${nameOf(page)}`}
      >
        {children && (
          <>
            {children}
            <DropdownMenuSeparator />
          </>
        )}
        {hasRoom() && (
          <DropdownMenuItem onClick={() => void openRow(page.id)}>
            <PanelRightOpenIcon /> Open in side peek
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() =>
            void navigate({ to: "/p/$pageId", params: { pageId: page.id } })
          }
        >
          <Maximize2Icon /> Open as full page
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => window.open(`/p/${page.id}`)}>
          <SquareArrowOutUpRightIcon /> Open in new tab
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {cell && (
          <>
            <DropdownMenuItem onClick={cell.copy}>
              <ClipboardCopyIcon /> Copy {many}
              <DropdownMenuShortcut>Ctrl C</DropdownMenuShortcut>
            </DropdownMenuItem>
            {cell.clear && (
              <DropdownMenuItem onClick={cell.clear}>
                <EraserIcon /> Clear {many}
                <DropdownMenuShortcut>Del</DropdownMenuShortcut>
              </DropdownMenuItem>
            )}
            {cell.filter && (
              <DropdownMenuItem onClick={cell.filter}>
                <ListFilterIcon /> Filter by this value
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
          </>
        )}
        {subItems?.add && (
          <DropdownMenuItem
            onClick={() => {
              inserted.current = true
              subItems.add?.(page.id)
            }}
          >
            <CornerDownRightIcon /> Add sub-item
          </DropdownMenuItem>
        )}
        {onInsert && (
          <>
            <DropdownMenuItem onClick={() => insert(false)}>
              <ArrowUpToLineIcon /> Insert above
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => insert(true)}>
              <ArrowDownToLineIcon /> Insert below
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem onClick={() => void duplicate()}>
          <CopyIcon /> Duplicate
        </DropdownMenuItem>
        {onSelect && (
          <DropdownMenuItem onClick={onSelect}>
            <SquareCheckIcon /> Select
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => void copyLink(page.id)}>
          <LinkIcon /> Copy link
        </DropdownMenuItem>
        {subItems?.foldAll && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => subItems.foldAll?.(false)}>
              <ChevronsUpDownIcon /> Expand all sub-items
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => subItems.foldAll?.(true)}>
              <ChevronsDownUpIcon /> Collapse all sub-items
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={Boolean(page.locked)}
          onClick={() => void trashRow(page)}
        >
          <Trash2Icon /> Move to Trash
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Tekan lama di layar sentuh dipakai untuk menarik, bukan membuka menu. */
export const isTouch = ({ nativeEvent }: React.MouseEvent) =>
  (nativeEvent as PointerEvent).pointerType === "touch"

/** Menu sebuah kartu atau baris: dari klik kanan, dan dari tombolnya. */
export function useRowMenu(
  row: Row,
  options: Pick<
    React.ComponentProps<typeof RowMenu>,
    "onSelect" | "onInsert" | "children"
  > = {}
) {
  const [at, setAt] = useState<{
    anchor: HTMLElement | Point
    from: HTMLElement | null
  } | null>(null)
  const locked = useTableLock().rows
  return {
    onContextMenu: (event: React.MouseEvent<HTMLElement>) => {
      // Isi menunya sendiri ada di luar kartu, tetapi peristiwanya sampai sini.
      if (!event.currentTarget.contains(event.target as Node)) return
      if (locked || event.defaultPrevented || isTouch(event)) return
      event.preventDefault()
      setAt({
        anchor: pointOf(event),
        from: event.currentTarget.querySelector("a"),
      })
    },
    button: {
      "aria-haspopup": "menu",
      "aria-expanded": at !== null,
      onClick: ({ currentTarget }: React.MouseEvent<HTMLElement>) =>
        setAt({ anchor: currentTarget, from: currentTarget }),
    } as const,
    menu: at && (
      <RowMenu
        {...options}
        row={row}
        anchor={at.anchor}
        focusBack={at.from}
        onClose={() => setAt(null)}
      />
    ),
  }
}
