import { memo, useState } from "react"
import { Trash2Icon } from "lucide-react"
import { PageIcon } from "@/components/page-icon"
import { CoverImage } from "@/components/page-look"
import { RowLink } from "@/components/row-link"
import { Button } from "@/components/ui/button"
import type { Page } from "@/lib/page-tree"
import type { Painter } from "@/lib/groups"
import { isImage } from "@/lib/file-ref"
import { getValue, type Column, type OptionColor, type Row } from "@/lib/table"
import { cn } from "@/lib/utils"
import { tintColors } from "./cell-class"
import { AddRowButton, CardValues, RowTitle, rowName, trashRow } from "./cards"
import {
  RowDropLine,
  RowGrip,
  RowOrderArea,
  useRowDrag,
  useRowDrop,
} from "./row-drag"
import { useTableLock } from "./table-lock"

const PAGE_SIZE = 50

type Props = {
  pages: Page[]
  columns: Column[]
  rows: Row[]
  sorted: boolean
  paint: Painter
  /** Kosong bila barisnya tidak ditambah dari sini. */
  onAdd?: () => void
}

/** Tampilan daftar, atau galeri bila `tiles`. */
export function ListView({
  tiles = false,
  ...props
}: Props & { tiles?: boolean }) {
  const { columns, rows, paint, onAdd } = props
  const [limit, setLimit] = useState(PAGE_SIZE)
  const Item = tiles ? Tile : ListRow
  return (
    <>
      <RowOrderArea {...props} tiles={tiles}>
        <ul
          className={cn(
            tiles
              ? "grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3 py-3"
              : "-ml-5 py-1 pl-5"
          )}
        >
          {rows.slice(0, limit).map((row) => (
            <Item
              key={row.page.id}
              row={row}
              columns={columns}
              tint={paint(row)?.[""]}
            />
          ))}
        </ul>
      </RowOrderArea>
      {onAdd && (
        <AddRowButton
          className={tiles ? "border" : undefined}
          onClick={onAdd}
        />
      )}
      {rows.length === 0 && (
        <p className="py-3 text-sm text-muted-foreground">No rows to show.</p>
      )}
      {rows.length > limit && (
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => setLimit((n) => n + PAGE_SIZE)}
        >
          Show {Math.min(PAGE_SIZE, rows.length - limit)} more rows
        </Button>
      )}
    </>
  )
}

function TrashButton({ row, className }: { row: Row; className: string }) {
  if (useTableLock().rows) return null
  return (
    <Button
      variant="outline"
      size="icon-xs"
      aria-label={`Delete ${rowName(row)}`}
      title="Move to Trash"
      className={cn(
        "absolute bg-background opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 dark:bg-background pointer-coarse:opacity-100",
        className
      )}
      onClick={() => void trashRow(row.page)}
    >
      <Trash2Icon />
    </Button>
  )
}

type ItemProps = { row: Row; columns: Column[]; tint?: OptionColor }

const ListRow = memo(function ListRow({ row, columns, tint }: ItemProps) {
  const { setDropRef, side, isDragging } = useRowDrop(row.page.id)
  return (
    <li
      ref={setDropRef}
      className={cn("group/row relative", isDragging && "opacity-40")}
    >
      <RowDropLine side={side} />
      <RowGrip row={row} className="absolute inset-y-0 -left-5" />
      <RowLink
        id={row.page.id}
        className={cn(
          "flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-1.5 outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:pr-9",
          tint ? cn("bg-(--tint)", tintColors[tint]) : "hover:bg-muted/60"
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
          <PageIcon page={row.page} />
          <span className="truncate">{rowName(row)}</span>
        </span>
        <CardValues row={row} columns={shownColumns(columns)} inline />
      </RowLink>
      <TrashButton row={row} className="top-1.5 right-1.5" />
    </li>
  )
})

const Tile = memo(function Tile({ row, columns, tint }: ItemProps) {
  const { setDropRef, side, isDragging } = useRowDrop(row.page.id)
  const { setDragRef, listeners } = useRowDrag(row.page.id)
  const { icon } = row.page
  const cover = row.page.cover || firstImage(row, columns)
  return (
    <li
      ref={setDropRef}
      className={cn("group/row relative", isDragging && "opacity-40")}
    >
      {side && (
        <div
          className={cn(
            "pointer-events-none absolute inset-y-0 w-0.5 bg-ring",
            side === "before" ? "-left-[7px]" : "-right-[7px]"
          )}
        />
      )}
      <RowLink
        ref={setDragRef}
        {...listeners}
        id={row.page.id}
        className={cn(
          "flex h-full flex-col border bg-background outline-none hover:border-ring/60 focus-visible:ring-1 focus-visible:ring-ring",
          tint && cn("bg-(--tint)", tintColors[tint])
        )}
      >
        <span className="flex h-28 shrink-0 items-center justify-center border-b bg-muted/60 text-4xl">
          {cover ? <CoverImage cover={cover} /> : icon}
        </span>
        <span className="block p-2.5">
          <span className="block text-sm font-medium wrap-break-word">
            <RowTitle row={row} />
          </span>
          <CardValues row={row} columns={shownColumns(columns)} />
        </span>
      </RowLink>
      <TrashButton row={row} className="top-1.5 right-1.5" />
    </li>
  )
})

/** Baris tanpa sampul memakai gambar pertama di kolom filenya. */
const firstImage = (row: Row, columns: Column[]) =>
  columns
    .filter((column) => column.type === "file")
    .flatMap((column) => (getValue(row, column) ?? []) as string[])
    .find(isImage)

const shownColumns = (columns: Column[]) =>
  columns.filter((c) => c.type !== "title")
