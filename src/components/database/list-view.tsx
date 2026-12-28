import { memo, useMemo, useRef, useState } from "react"
import { EllipsisIcon } from "lucide-react"
import { IconView, PageIcon } from "@/components/page-icon"
import { RowLink } from "@/components/row-link"
import { Shifts } from "@/components/shifts"
import { Button } from "@/components/ui/button"
import type { Page } from "@/lib/page-tree"
import type { Painter } from "@/lib/groups"
import { isImage } from "@/lib/file-ref"
import {
  cardColumns,
  getValue,
  type CardSettings,
  type Column,
  type OptionColor,
  type Row,
} from "@/lib/table"
import { cn, plural } from "@/lib/utils"
import { CardContent, CardCover } from "./card-preview"
import { tintColors } from "./cell-class"
import { AddRowButton, CardValues, RowTitle, rowName } from "./cards"
import { previewSource } from "./gallery-panel"
import {
  RowDropLine,
  RowGrip,
  RowOrderArea,
  useRowDrag,
  useRowDrop,
} from "./row-drag"
import { useRowMenu } from "./row-menu"
import { useTableLock } from "./table-lock"

const PAGE_SIZE = 50

/** Lebar kartu paling kecil, dan tinggi pratinjaunya. */
const SIZES = {
  small: ["grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]", "h-20"],
  medium: ["grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]", "h-28"],
  large: ["grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))]", "h-52"],
}
const NO_SETTINGS: CardSettings = {}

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
  cards = NO_SETTINGS,
  allColumns,
  size = PAGE_SIZE,
  kept,
  ...props
}: Props & {
  tiles?: boolean
  /** Banyaknya baris yang dimuat sekaligus. */
  size?: number
  /** Baris yang baru ditambah tetap tampil walau melewati batasnya. */
  kept: ReadonlySet<string>
  cards?: CardSettings
  /** Juga yang disembunyikan, karena gambarnya bisa menjadi pratinjau. */
  allColumns: Column[]
}) {
  const { columns, rows, paint, onAdd } = props
  // Batas yang baru dipilih berlaku dari awal lagi.
  const [batch, setBatch] = useState({ size, count: 1 })
  const limit = size * (batch.size === size ? batch.count : 1)
  const loaded = rows.filter(
    (row, index) => index < limit || kept.has(row.page.id)
  )
  const rest = rows.length - loaded.length
  const source = previewSource(cards, allColumns)
  const files = useMemo(
    () =>
      source === "cover"
        ? columns.filter((c) => c.type === "file")
        : allColumns.filter((c) => c.id === source),
    [source, columns, allColumns]
  )
  // Tanpa satu gambar pun, kotak gambarnya hanya ruang kosong.
  const pictured =
    tiles &&
    source !== "none" &&
    (source === "content" ||
      rows.some(
        (row) =>
          coverOf(row, files, source) || (source === "cover" && row.page.icon)
      ))
  const area = useRef<HTMLDivElement>(null)
  const [grid] = SIZES[cards.size ?? "medium"]
  return (
    <>
      <RowOrderArea {...props} tiles={tiles}>
        <div
          ref={area}
          data-settle-area
          className={cn(tiles && cn("grid gap-3 py-3", grid))}
        >
          <Shifts
            area={area}
            order={loaded.map((row) => row.page.id).join(" ")}
            rows={loaded.length}
          >
            <ul className={tiles ? "contents" : "-ml-5 py-1 pl-5"}>
              {loaded.map((row) => {
                const item = { row, columns, tint: paint(row)?.[""] }
                return tiles ? (
                  <Tile
                    key={row.page.id}
                    {...item}
                    pictured={pictured}
                    cards={cards}
                    source={source}
                    files={files}
                  />
                ) : (
                  <ListRow key={row.page.id} {...item} />
                )
              })}
            </ul>
          </Shifts>
          {tiles && onAdd && (
            <AddRowButton
              data-settle=""
              className="h-full min-h-20 justify-center border"
              onClick={onAdd}
            />
          )}
        </div>
      </RowOrderArea>
      {!tiles && onAdd && <AddRowButton onClick={onAdd} />}
      {rows.length === 0 && (
        <p className="py-3 text-sm text-muted-foreground">No rows to show.</p>
      )}
      {rest > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => setBatch({ size, count: limit / size + 1 })}
        >
          Show {plural(Math.min(size, rest), "more row")}
        </Button>
      )}
    </>
  )
}

type ItemProps = { row: Row; columns: Column[]; tint?: OptionColor }

const ListRow = memo(function ListRow({ row, columns, tint }: ItemProps) {
  const { onContextMenu, menu } = useRowMenu(row)
  const { setDropRef, side, isDragging } = useRowDrop(row.page.id)
  return (
    <li
      ref={setDropRef}
      data-settle={row.page.id}
      onContextMenu={onContextMenu}
      data-tinted={tint}
      className={cn("group/row relative", isDragging && "opacity-40")}
    >
      {menu}
      <RowDropLine side={side} />
      <RowGrip row={row} className="absolute inset-y-0 -left-5" />
      <RowLink
        id={row.page.id}
        className={cn(
          "flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-1.5 outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset",
          tint ? cn("bg-(--tint)", tintColors[tint]) : "hover:bg-muted/60"
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
          <PageIcon page={row.page} />
          <span className="truncate">{rowName(row)}</span>
        </span>
        <CardValues row={row} columns={cardColumns(columns)} inline />
      </RowLink>
    </li>
  )
})

const Tile = memo(function Tile({
  row,
  columns,
  tint,
  pictured,
  cards,
  source,
  files,
}: ItemProps & {
  cards: CardSettings
  /** Lihat previewSource. */
  source: string
  files: Column[]
  /** Semua kartu punya ruang gambar, supaya judulnya sejajar. */
  pictured: boolean
}) {
  const { setDropRef, side, isDragging } = useRowDrop(row.page.id)
  const { setDragRef, listeners } = useRowDrag(row.page.id)
  const { onContextMenu, menu, button } = useRowMenu(row)
  const locked = useTableLock().rows
  const { icon } = row.page
  const cover = coverOf(row, files, source)
  const fit = cards.fit ?? false
  return (
    <li
      ref={setDropRef}
      data-settle={row.page.id}
      onContextMenu={onContextMenu}
      data-tinted={tint}
      className={cn("group/row relative", isDragging && "opacity-40")}
    >
      {menu}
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
        {pictured && (
          <span
            className={cn(
              "flex shrink-0 items-center justify-center overflow-hidden border-b bg-muted/60 text-4xl",
              SIZES[cards.size ?? "medium"][1]
            )}
          >
            {source === "content" ? (
              <CardContent page={row.page.id} fit={fit} />
            ) : cover ? (
              <CardCover cover={cover} fit={fit} />
            ) : (
              source === "cover" && icon && <IconView icon={icon} />
            )}
          </span>
        )}
        <span className="block p-2.5">
          <span className="block text-sm font-medium wrap-break-word">
            {cards.noIcon ? rowName(row) : <RowTitle row={row} />}
          </span>
          <CardValues
            row={row}
            columns={cardColumns(columns)}
            compact={cards.compact ?? true}
            wrap={cards.wrap}
          />
        </span>
      </RowLink>
      {!locked && (
        <Button
          variant="outline"
          size="icon-xs"
          aria-label={`Actions for ${rowName(row)}`}
          title="Row actions"
          className="absolute top-1.5 right-1.5 bg-background opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 dark:bg-background pointer-coarse:opacity-100"
          {...button}
        >
          <EllipsisIcon />
        </Button>
      )}
    </li>
  )
})

/** Baris tanpa sampul memakai gambar pertama di kolom `files`. */
const coverOf = (row: Row, files: Column[], source: string) =>
  (source === "cover" && row.page.cover) ||
  files
    .flatMap((column) => (getValue(row, column) ?? []) as string[])
    .find(isImage)
