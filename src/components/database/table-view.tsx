import {
  Fragment,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { ChevronRightIcon, PanelRightOpenIcon, PlusIcon } from "lucide-react"
import { toast } from "sonner"
import { RowLink } from "@/components/row-link"
import { Button, buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { IconView } from "@/components/page-icon"
import { today } from "@/lib/calendar"
import { setCell, updateDatabase } from "@/lib/databases"
import {
  acrossGroups,
  drawnGroupings,
  groupName,
  movedGroup,
  orderGroups,
  orderOf,
  rowGroups,
  ungroup,
  groupBlocks,
  groupKey,
  groupValues,
  besideDepth,
  besideSpans,
  loadItems,
  rowsIn,
  nestRows,
  rowKey,
  tableItems,
  withParents,
  type Painter,
  type RowGroup,
  type TableItem,
  type Tints,
} from "@/lib/groups"
import { moveInGrid } from "@/lib/grid"
import { renamePage } from "@/lib/pages"
import { nameOf, resolveDrop, type Page } from "@/lib/page-tree"
import {
  RowListContext,
  useOpenedRow,
  useOpenRow,
  useRowList,
  hasRoom,
} from "@/lib/row-panel"
import {
  addOption,
  changeColumn,
  changeView,
  getValue,
  isStored,
  loadLimit,
  narrowView,
  placeColumn,
  sameValue,
  showsPart,
  valueFilters,
  valueType,
  type Column,
  type ColumnType,
  type Row,
  type Values,
  type View,
  isOff,
} from "@/lib/table"
import { settleFold } from "@/lib/settle"
import { Shifts } from "@/components/shifts"
import { useWidth } from "@/lib/use-width"
import { cn, plural } from "@/lib/utils"
import { ButtonCell } from "./button-cell"
import { tintColors } from "./cell-class"
import { CellSummary } from "./cell-summary"
import { Cell, InputCell } from "./cells"
import { fitWidth } from "./fit-width"
import { ColumnHead, ColumnOrderArea } from "./column-drag"
import { AddColumnButton, ColumnHeader } from "./column-header"
import { AddRowButton } from "./cards"
import { ColumnIcon } from "./column-icon"
import { GroupBar, GroupButtons, GroupToggle, GroupTotals } from "./group-heads"
import { GroupMenu, GroupOrderProvider, useGroupOrder } from "./group-order"
import { stickyHead } from "./sticky-head"
import { GRIP, GUTTER, cellLayers, pinned, pinnedGutter, type Pin } from "./pin"
import { RowSelection } from "./row-selection"
import { TableFooter, columnTotal } from "./table-footer"
import { RowMenu, isTouch, pointOf, type Point } from "./row-menu"
import { isTyping, spotOf, useCellRange, type RowPick } from "./use-cell-range"
import { SubItemsContext } from "./sub-items"
import { useTableLock } from "./table-lock"
import { CHUNK, useRowWindow } from "./use-row-window"
import {
  RowDropLine,
  RowGrip,
  RowOrderArea,
  useRowDrop,
  type Drop,
} from "./row-drag"

const MIN_WIDTH = 80
/** Tempat yang cukup untuk judul sebuah kelompok. */
const LABEL_WIDTH = 200
const defaultWidths: Record<ColumnType, number> = {
  title: 280,
  text: 200,
  number: 120,
  date: 140,
  select: 150,
  multi: 200,
  checkbox: 110,
  url: 200,
  file: 180,
  relation: 200,
  rollup: 150,
  formula: 150,
  button: 150,
  email: 200,
  phone: 150,
  created: 180,
  updated: 180,
  serial: 100,
}

/** Di layar ponsel nama barisnya disempitkan, supaya kolom lain ikut terlihat. */
const compact = window.matchMedia("(max-width: 640px)")
const widthOf = (column: Column) =>
  column.width ??
  (column.type === "title" && compact.matches
    ? 160
    : defaultWidths[column.type])

/** Angka rata kanan, supaya satuannya sejajar dari baris ke baris. */
const isNumber = (column: Column) =>
  !["rating", "slider"].includes(column.format?.style ?? "") &&
  valueType(column) === "number"
const totalWidth = (columns: Column[]) =>
  columns.reduce((sum, column) => sum + widthOf(column), 0)

/** Banyaknya kolom yang dibekukan, dihitung dari kiri. */
function countFrozen(view: View, columns: Column[], allColumns: Column[]) {
  // Di ponsel namanya selalu diam, supaya tetap jelas ini baris yang mana.
  if (!view.frozen && compact.matches)
    return columns[0]?.type === "title" ? 1 : 0
  // Kolom batasnya bisa sedang disembunyikan; yang di kirinya tetap beku.
  const end = allColumns.findIndex((c) => c.id === view.frozen)
  return columns.filter((c) => allColumns.indexOf(c) <= end).length
}

/** Letak sel kolom ke `index`, bila termasuk `frozen` kolom yang dibekukan. */
const pinOf = (
  columns: Column[],
  frozen: number,
  index: number,
  space: number
): Pin =>
  index < frozen
    ? pinned(
        space + totalWidth(columns.slice(0, index)),
        index === frozen - 1,
        space === 0 && index === 0
      )
    : {}

const NONE: ReadonlySet<string> = new Set()

export function TableView({
  databaseId,
  pages,
  view,
  columns,
  allColumns,
  rows,
  unfiltered,
  count,
  paint,
  selectable,
  naming,
  onNamed,
  adding,
  onAdd,
  onCreate,
}: {
  databaseId: string
  pages: Page[]
  view: View
  /** Hanya yang tampil. */
  columns: Column[]
  allColumns: Column[]
  /** Semua yang lolos filter, juga yang kelompoknya sedang dilipat. */
  rows: Row[]
  /** Semua baris tabelnya, dengan urutan yang sama. */
  unfiltered: Row[]
  /** Jumlah barisnya, untuk kaki tabel. */
  count?: string
  paint: Painter
  /** Kartu di halaman ringkasan terlalu sempit untuk memilih baris. */
  selectable: boolean
  /** Baris baru yang namanya langsung siap diketik. */
  naming: string | null
  onNamed: () => void
  /** Baris sebelumnya masih dibuat. */
  adding: boolean
  onAdd: (values?: Values, position?: string) => void
  /** Banyak baris sekaligus, misalnya dari tempelan. */
  onCreate: (rows: { title: string; values: Values }[]) => Promise<string[]>
}) {
  const lock = useTableLock()
  const size = loadLimit(view)
  // Baris yang baru ditambah tetap tampil walau melewati batasnya.
  const [shown, setShown] = useState({ size, batches: 1, added: NONE })
  if (shown.size !== size) {
    // Batas yang baru dipilih berlaku dari awal lagi.
    setShown({ size, batches: 1, added: NONE })
  } else if (naming && !shown.added.has(naming)) {
    setShown({ ...shown, added: new Set(shown.added).add(naming) })
  }
  /** `at` adalah tabelnya, karena tiap kelompok bisa punya judul kolom. */
  const [openColumn, setOpenColumn] = useState<{
    id: string
    at: string
  } | null>(null)
  const [marked, setMarked] = useState(NONE)
  const [area, areaWidth] = useWidth()
  const body = useRef<HTMLDivElement>(null)
  const frame = useCallback(
    (element: HTMLDivElement | null) => {
      body.current = element
      return area(element)
    },
    [area]
  )
  const openedRow = useOpenedRow()
  const openRow = useOpenRow("side")

  const nest = allColumns.find((c) => c.id === view.nest && !c.error)?.id
  const tree = useMemo(
    () => withParents(rows, unfiltered, nest),
    [rows, unfiltered, nest]
  )
  const nesting = useMemo(() => nestRows(tree.rows, nest), [tree, nest])
  const items = useMemo(
    () => tableItems(nesting, view, allColumns, tree.context),
    [nesting, view, allColumns, tree]
  )
  const visible = useMemo(() => rowsIn(items), [items])
  const listed = useMemo(() => visible.map((row) => row.page.id), [visible])
  useRowList(useContext(RowListContext), listed)
  const limit = size * shown.batches
  // Tanpa baris tidak ada kelompoknya, jadi tabelnya digambar seperti biasa.
  const layout = useMemo(
    () => (items.length > 0 ? drawnGroupings(view, allColumns) : []),
    [items, view, allColumns]
  )
  const sides = layout.map(({ side }) => side)
  const isBeside = besideDepth(layout) >= 0
  const loaded = useMemo(
    () => loadItems(items, limit, shown.added, besideDepth(layout)),
    [items, limit, shown.added, layout]
  )
  const loadedRows = useMemo(() => rowsIn(loaded), [loaded])
  const drawnOrder = useMemo(
    () =>
      loaded
        .map((item) =>
          "group" in item ? groupKey(item.group) : item.row.page.id
        )
        .join(" "),
    [loaded]
  )
  const indexes = useMemo(
    () => new Map(loadedRows.map((row, index) => [row.page.id, index])),
    [loadedRows]
  )
  const parts = useMemo(
    () => besideSpans(loaded, besideDepth(layout)),
    [loaded, layout]
  )
  const rest = visible.length - loadedRows.length
  const near = useRowWindow(body, loaded.length)
  const more = !isBeside
    ? Math.min(size, rest)
    : rest > 0
      ? rowsIn(loadItems(items, limit + size, shown.added, besideDepth(layout)))
          .length - loadedRows.length
      : 0
  const groupedBy = layout.map(({ column }) => column)
  const fold = useCallback(
    (key: string, closed: boolean) =>
      updateDatabase(
        databaseId,
        changeView(view.id, ({ collapsed = [] }) => ({
          collapsed: [
            ...collapsed.filter((other) => other !== key),
            ...(closed ? [key] : []),
          ],
        }))
      ),
    [databaseId, view.id]
  )

  const latestAdd = useRef(onAdd)
  useEffect(() => {
    latestAdd.current = onAdd
  })
  const addPart = useCallback(
    (parent: string) => latestAdd.current({ [nest!]: [parent] }),
    [nest]
  )

  const canAdd = selectable && nest !== undefined
  const subItems = useMemo(() => {
    if (!nest) return null
    const parents = tree.rows.filter(
      (row) => nesting.parts(row.page.id).length > 0
    )
    const foldAll = (closed: boolean) => {
      settleFold(body.current)
      updateDatabase(
        databaseId,
        changeView(view.id, ({ collapsed = [] }) => ({
          collapsed: [
            ...collapsed.filter((key) => !key.startsWith(rowKey(""))),
            ...(closed ? parents.map((row) => rowKey(row.page.id)) : []),
          ],
        }))
      )
    }
    return {
      add: canAdd ? addPart : undefined,
      foldAll: parents.length > 0 ? foldAll : undefined,
    }
  }, [nest, tree, nesting, canAdd, addPart, databaseId, view.id])

  // Kelompok atau induk baris yang baru bisa sedang dilipat.
  let unfold: string | null = null
  if (naming && !visible.some((row) => row.page.id === naming)) {
    for (const item of items) {
      if ("group" in item) {
        if (item.open) continue
        if (item.group.rows.some((row) => row.page.id === naming)) {
          unfold = groupKey(item.group)
        }
      } else if (item.branch === "closed") {
        const inside = nesting.branch(item.row)
        if (inside.some((row) => row.page.id === naming)) {
          unfold = rowKey(item.row.page.id)
        }
      }
    }
  }
  useEffect(() => {
    if (unfold) fold(unfold, false)
  }, [unfold, fold])
  useEffect(() => {
    if (!naming) return
    const name = body.current?.querySelector<HTMLElement>(
      `[data-row="${naming}"] [data-name] [data-cell]`
    )
    if (!name) return
    name.click()
    onNamed()
  }, [naming, onNamed, loaded])

  /** Baris baru ikut induk dan kelompok baris di sebelahnya. */
  const insertRow = (id: string, after: boolean) => {
    const near = tree.rows.find((row) => row.page.id === id)
    const spot = resolveDrop(pages, "", id, after ? "after" : "before")
    if (!near || !spot) return
    const parent = nesting.parentOf(id)
    onAdd(
      {
        ...groupValuesOf(near),
        ...(nest && parent && { [nest]: [parent] }),
      },
      spot.position
    )
  }
  const [menu, setMenu] = useState<{
    row: Row
    column?: Column
    point: Point
    from: HTMLElement | null
  } | null>(null)
  const openMenu = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as Element
    // Isi sel yang sedang terbuka ada di luar tabel, tetapi sampai ke sini.
    if (!event.currentTarget.contains(target) || lock.rows) return
    if (event.defaultPrevented || isTouch(event)) return
    // Kotak isian dan tautan punya menu browsernya sendiri.
    if (isTyping(target) || target.closest("a")) return
    const id = target.closest<HTMLElement>("tr[data-row]")?.dataset.row
    const row = loadedRows.find((r) => r.page.id === id)
    if (!row) return
    event.preventDefault()
    const spot = spotOf(target)
    setMenu({
      row,
      column: columns.find((c) => c.id === spot?.column),
      point: pointOf(event),
      from:
        target.closest("td")?.querySelector<HTMLElement>("[data-cell]") ?? null,
    })
  }
  const filterBy = ({ row, column }: { row: Row; column: Column }) =>
    updateDatabase(
      databaseId,
      changeView(view.id, (current) =>
        narrowView(current, valueFilters(column, getValue(row, column)))
      )
    )
  const cellActions = () => {
    if (!menu?.column || menu.column.type === "button") return
    const { row, column } = menu
    const actions = cells.actionsAt({ row: row.page.id, column: column.id })
    if (!actions || actions.count > 1 || lock.setup || column.error) {
      return actions
    }
    return { ...actions, filter: () => filterBy({ row, column }) }
  }

  /** Isi kolom kelompoknya, supaya baris baru masuk ke kelompok yang sama. */
  const groupValuesOf = (row: Row): Values =>
    Object.fromEntries(
      groupedBy
        .filter(isStored)
        .map((column) => [column.id, getValue(row, column)])
    )
  const cells = useCellRange({
    databaseId,
    body,
    rows: loadedRows,
    parts,
    columns,
    onOpen: (row) => void openRow(row),
    onCreate:
      // Selama masih ada baris yang belum tampil, tempelannya tidak berlanjut
      // ke bawah semuanya.
      selectable && rest === 0
        ? (added, after) =>
            onCreate(
              after
                ? added.map((row) => ({
                    ...row,
                    values: {
                      ...groupValuesOf(after),
                      ...row.values,
                    },
                  }))
                : added
            )
        : undefined,
  })

  // Yang sudah tidak tampil tidak ikut diubah atau dihapus.
  const selected =
    selectable && marked.size > 0
      ? tree.rows.filter((r) => marked.has(r.page.id))
      : []
  const select = useCallback(
    (id: string, on: boolean) =>
      setMarked((current) => {
        const next = new Set(current)
        if (on) next.add(id)
        else next.delete(id)
        return next
      }),
    []
  )
  const clear = () => setMarked(NONE)

  // Kolom beku dari tabel yang berjajar akan saling menutupi.
  const wanted =
    (selectable || compact.matches) && !isBeside
      ? countFrozen(view, columns, allColumns)
      : 0
  const frozenWidth = totalWidth(columns.slice(0, wanted))
  // Di layar sempit kolom beku akan menutupi kolom lainnya.
  const frozen = frozenWidth < areaWidth * 0.7 ? wanted : 0
  const space = selectable ? GUTTER : 0
  const pin = (index: number) => pinOf(columns, frozen, index, space)
  const gutter = frozen > 0 ? pinnedGutter : {}

  /**
   * Baris yang dijatuhkan mendapat induk dan kelompok yang sama dengan baris di
   * sebelahnya.
   */
  const onPlace = (id: string, wanted: Drop) => {
    const { parentOf, parts } = nesting
    const moving = tree.rows.find((r) => r.page.id === id)
    // Kelompoknya hanya bisa berganti bila kotak centangnya boleh diubah.
    const off = groupedBy.find((column) => {
      const near = tree.rows.find((r) => r.page.id === wanted.id)
      return (
        moving &&
        near &&
        isOff(moving, column) &&
        getValue(moving, column) !== getValue(near, column)
      )
    })
    if (off) {
      toast.error(`“${off.name}” is disabled in this row.`)
      return null
    }
    for (let up: string | undefined = wanted.id; up; up = parentOf(up)) {
      if (up === id) return null
    }
    let drop = wanted
    let moved = false
    const [firstPart] = parts(wanted.id)
    if (nest) {
      const opened =
        firstPart &&
        !view.collapsed?.includes(rowKey(wanted.id)) &&
        wanted.after
      // Tepat di bawah induk yang terbuka berarti menjadi bagian pertamanya.
      if (opened && firstPart.page.id !== id) {
        drop = { id: firstPart.page.id, after: false }
      }
      const parent = opened ? wanted.id : parentOf(wanted.id)
      if (parent !== parentOf(id)) {
        moved = true
        setCell(
          databaseId,
          id,
          allColumns.find((c) => c.id === nest)!,
          parent ? [parent] : null
        )
      }
    }
    const row = tree.rows.find((r) => r.page.id === wanted.id)
    if (!row) return { drop, moved }
    // Kelompok kedua baru sama bila kelompok yang memuatnya juga sama.
    for (const item of items) {
      if (!("group" in item)) continue
      const { column } = item.group.by
      const inside = (row: string) =>
        item.group.rows.some((r) => r.page.id === row)
      if (!inside(wanted.id) || inside(id)) continue
      if (!isStored(column) && !column.relation) continue
      moved = true
      setCell(databaseId, id, column, getValue(row, column))
    }
    return { drop, moved }
  }
  // ── Urutan kelompok ────────────────────────────────────────────────────────

  const placeGroup = (group: RowGroup, beside: RowGroup, after: boolean) =>
    updateDatabase(
      databaseId,
      orderGroups(
        view.id,
        group.by,
        movedGroup(nesting.roots, view, group.by, group.key, beside.key, after)
      )
    )
  const groupOrder = useGroupOrder(!lock.setup, placeGroup)
  /** Semua kelompok yang setingkat dengan `group`. */
  const foldGroups = ({ within }: RowGroup, closed: boolean) => {
    const outer = rowGroups(nesting.roots, view, layout[0])
    const level = within
      ? outer.flatMap((g) => rowGroups(g.rows, view, layout[1], g))
      : outer
    const keys = level.map(groupKey)
    settleFold(body.current)
    updateDatabase(
      databaseId,
      changeView(view.id, ({ collapsed = [] }) => ({
        collapsed: [
          ...collapsed.filter((key) => !keys.includes(key)),
          ...(closed ? keys : []),
        ],
      }))
    )
  }
  const growable = !lock.setup && showsPart(view, "newColumn")
  const addable = selectable && showsPart(view, "newRow")

  /** Baris baru di kelompok ini; undefined bila isinya tidak bisa ditentukan. */
  const adderOf = (...groups: RowGroup[]) => {
    if (!addable || lock.rows) return undefined
    const values = groups.map((group) => groupValues(group, today()))
    if (values.includes(undefined)) return undefined
    return () => onAdd(Object.assign({}, ...values) as Values)
  }

  // ── Menggambar tabelnya ────────────────────────────────────────────────────
  // Biasanya satu tabel. Kelompok di atas dan di kiri masing-masing memakai
  // tabel sendiri dengan kolom yang sama lebarnya.

  /** Lebar judul kelompok di kiri baris-barisnya. */
  const sideWidth = compact.matches ? 112 : 160
  const ownWidth = totalWidth(columns) + space
  const lefts = layout.filter(({ side }) => side === "left")
  const isGrid = lefts.length > 0 && isBeside
  const minWidth =
    lefts.length === 0
      ? "100%"
      : areaWidth - space - lefts.length * (sideWidth + GRIP)
  const gutterCell = selectable && (
    <td style={gutter.style} className={gutter.className} />
  )

  const drawTable = ({
    key,
    items,
    head,
    foot,
    totals,
    add,
    last = true,
  }: {
    key: string
    items?: TableItem[]
    /** Baris di bawah judul kolomnya; `first` letak baris pertamanya. */
    head?: { rows: Row[]; first: number; name?: string }
    foot?: { rows: Row[]; count?: string }
    /** Kelompok yang hitungannya ditulis di bawah baris-barisnya. */
    totals?: RowGroup
    add?: () => void
    /** Yang paling kanan, tempat tombol kolom baru. */
    last?: boolean
  }) => {
    const grows = growable && last
    return (
      <table
        key={key}
        ref={stickyHead}
        style={{
          width: ownWidth + (grows ? 48 : 0),
          minWidth: isBeside ? undefined : minWidth,
        }}
        className={cn(
          "table-fixed border-separate border-spacing-0 text-left",
          // Garisnya tembus pandang, supaya ukuran selnya tidak berubah.
          !showsPart(view, "rowLines") &&
            "[&>tbody>tr>td]:border-b-transparent",
          // Batas kolom yang dibekukan tetap terlihat.
          !showsPart(view, "columnLines") &&
            "[&_:is(td,th):not(.pin-edge)]:border-r-transparent",
          cells.many && "select-none"
        )}
      >
        <colgroup>
          {selectable && <col style={{ width: GUTTER }} />}
          {columns.map((column) => (
            <col key={column.id} style={{ width: widthOf(column) }} />
          ))}
          <col />
        </colgroup>
        {head && (
          <thead>
            <ColumnOrderArea
              columns={columns}
              onPlace={(id, before) =>
                updateDatabase(databaseId, placeColumn(view.id, id, before))
              }
            >
              <tr className="group/head">
                {selectable && (
                  <th
                    style={gutter.style}
                    className={cn("p-0", gutter.className)}
                  >
                    <SelectBox
                      label={
                        head.name
                          ? `Select all rows in ${head.name}`
                          : "Select all rows"
                      }
                      checked={
                        head.rows.length > 0 &&
                        head.rows.every((row) => marked.has(row.page.id))
                      }
                      shown={selected.length > 0}
                      className="group-hover/head:opacity-100"
                      onChange={(on) =>
                        setMarked((current) => {
                          const next = new Set(current)
                          for (const { page } of head.rows) {
                            if (on) next.add(page.id)
                            else next.delete(page.id)
                          }
                          return next
                        })
                      }
                    />
                  </th>
                )}
                {columns.map((column, index) => (
                  <ColumnHead
                    key={column.id}
                    id={column.id}
                    style={pin(index).style}
                    className={cn(
                      "group/column relative h-px border-r border-b p-0",
                      pin(index).className
                    )}
                  >
                    <ColumnHeader
                      databaseId={databaseId}
                      view={view}
                      column={column}
                      columns={columns}
                      allColumns={allColumns}
                      onInserted={(id) => setOpenColumn({ id, at: key })}
                      picked={cells.isColumnPicked(index, head.first)}
                      onSelect={(extend) =>
                        cells.selectColumn(column.id, extend, head.first)
                      }
                      open={
                        openColumn?.id === column.id && openColumn.at === key
                      }
                      onOpenChange={(open) =>
                        setOpenColumn(open ? { id: column.id, at: key } : null)
                      }
                    />
                    {!lock.setup && (
                      <ResizeHandle
                        index={index + (selectable ? 1 : 0)}
                        fit={(area) => fitWidth(area, column, loadedRows)}
                        onResize={(width) =>
                          updateDatabase(
                            databaseId,
                            changeColumn(column.id, () => ({ width }))
                          )
                        }
                      />
                    )}
                  </ColumnHead>
                ))}
                <th className="border-b p-0 align-top">
                  {grows && (
                    <AddColumnButton
                      databaseId={databaseId}
                      columns={allColumns}
                      onAdded={(id) => setOpenColumn({ id, at: key })}
                    />
                  )}
                </th>
              </tr>
            </ColumnOrderArea>
          </thead>
        )}
        {(items || add) && (
          <tbody
            data-group-box
            {...cells.handlers}
            onContextMenu={openMenu}
            onKeyDown={(event) => {
              cells.onKeyDown(event)
              moveInGrid(event)
            }}
          >
            {items?.map((item, index) => {
              const start = index - (index % CHUNK)
              const at = `${totals ? groupKey(totals) : key}:${start}`
              const first = near.isLong && index === start
              if (near.isLong && !near.isNear(at)) {
                const part = items.slice(start, start + CHUNK)
                const isNamed =
                  naming !== null &&
                  part.some((i) => "row" in i && i.row.page.id === naming)
                if (!isNamed) {
                  return (
                    first && (
                      <tr key={at} data-chunk={at} data-rest aria-hidden>
                        <td
                          colSpan={columns.length + 2}
                          className="p-0"
                          style={{ height: near.heightOf(at, part.length) }}
                        />
                      </tr>
                    )
                  )
                }
              }
              const chunk = first ? at : undefined
              if ("group" in item) {
                const { group, open } = item
                return (
                  <GroupRow
                    key={groupKey(group)}
                    chunk={chunk}
                    group={group}
                    open={open}
                    view={view}
                    columns={columns}
                    pin={pin}
                    gutter={gutterCell}
                    onFold={() => fold(groupKey(group), open)}
                    onAdd={adderOf(group)}
                  />
                )
              }
              const { row, depth, branch } = item
              const pick = cells.pickOf(indexes.get(row.page.id)!)
              return (
                <TableRow
                  key={row.page.id}
                  chunk={chunk}
                  databaseId={databaseId}
                  columns={columns}
                  page={row.page}
                  values={row.values}
                  lines={view.lines ?? 1}
                  openButton={view.openButton ?? false}
                  frozen={frozen}
                  selectable={selectable}
                  selected={marked.has(row.page.id)}
                  selecting={selected.length > 0}
                  opened={openedRow === row.page.id}
                  tints={paint(row)}
                  {...pick}
                  nested={nest !== undefined}
                  context={tree.context.has(row.page.id)}
                  depth={depth}
                  branch={branch}
                  onFold={fold}
                  onAddPart={selectable && nest ? addPart : undefined}
                  onSelect={select}
                />
              )
            })}
            {totals && (
              <TotalsRow
                view={view}
                columns={columns}
                rows={totals.rows}
                name={groupName(totals)}
                pin={pin}
                gutter={gutterCell}
              />
            )}
            {add && (
              <tr>
                <td style={gutter.style} className={gutter.className} />
                <td colSpan={columns.length + 1} className="border-b p-0">
                  <AddRowButton
                    data-cell
                    data-new-row
                    // Bukan `disabled`, yang melepas fokusnya: menu sel yang
                    // sedang menutup akan merebutnya dari nama baris baru.
                    aria-disabled={adding}
                    // Tetap terlihat walau tabelnya digulir ke samping.
                    className="sticky w-fit min-w-40"
                    style={{ left: GUTTER }}
                    onClick={add}
                  />
                </td>
              </tr>
            )}
          </tbody>
        )}
        {foot && (
          <TableFooter
            databaseId={databaseId}
            view={view}
            columns={columns}
            rows={foot.rows}
            count={foot.count}
            pin={pin}
            gutter={gutterCell}
          />
        )}
      </table>
    )
  }

  /** Garis di bawah sebuah deret, dari nama kelompoknya sampai ujung kanan. */
  const lineFrom = (left: number, always = false) =>
    (always || showsPart(view, "rowLines")) && (
      <div
        aria-hidden
        className="pointer-events-none absolute right-0 bottom-0 border-b"
        style={{ left }}
      />
    )
  const atSide = (index: number): React.CSSProperties => ({
    width: sideWidth,
    marginLeft: index === 0 ? space : 0,
    marginRight: GRIP,
  })
  const across = isGrid
    ? acrossGroups(nesting, view, layout[1], tree.context)
    : []

  /** Isi sebuah kelompok, mulai dari kelompok di tingkat `depth`. */
  const drawGroups = (
    items: TableItem[],
    depth: number,
    group: RowGroup | undefined,
    last: boolean
  ): React.ReactNode => {
    if (!sides.slice(depth).some(Boolean)) {
      if (!group || lefts.length > 0) {
        return drawTable({ key: "rows", items, totals: group, last })
      }
      const [row] = rowsIn(items)
      return drawTable({
        key: groupKey(group),
        items,
        head: {
          rows: group.rows,
          first: row ? indexes.get(row.page.id)! : -1,
          name: groupName(group),
        },
        foot: { rows: group.rows },
        add: adderOf(group),
        last,
      })
    }
    const blocks = groupBlocks(items, depth)
    if (sides[depth] === "top" && isGrid) {
      return across.map((top, index) => {
        const cell = blocks.find((block) => block.group.key === top.key)
        const add = !cell && group && adderOf(group, top)
        const isLast = index === across.length - 1
        return (
          <div
            key={top.key}
            className="shrink-0"
            style={{
              width: ownWidth + (growable && isLast ? 48 : 0),
              marginRight: isLast ? 0 : GRIP,
            }}
          >
            {cell
              ? drawTable({
                  key: "rows",
                  items: cell.items,
                  totals: cell.group,
                  last: isLast,
                })
              : add && (
                  <Button
                    variant="ghost"
                    aria-label={`Add row to ${group.label}, ${top.label}`}
                    className="h-full min-h-9 w-full opacity-0 hover:opacity-100 focus-visible:opacity-100"
                    onClick={add}
                  >
                    <PlusIcon />
                  </Button>
                )}
          </div>
        )
      })
    }
    if (sides[depth] === "top") {
      return (
        <div className="flex w-max items-start" style={{ gap: GRIP }}>
          {blocks.map(({ group, open, items }, index) => (
            <section
              key={group.key}
              data-group-box
              aria-label={groupName(group)}
              style={open ? undefined : { width: sideWidth + space }}
            >
              <div style={{ marginLeft: space }}>
                <GroupBar
                  group={group}
                  open={open}
                  onFold={() => fold(groupKey(group), open)}
                  onAdd={adderOf(group)}
                />
                {sides[depth + 1] && (
                  <GroupTotals
                    view={view}
                    columns={columns}
                    rows={group.rows}
                    className="px-2 py-1"
                  />
                )}
              </div>
              {open &&
                drawGroups(
                  items,
                  depth + 1,
                  group,
                  last && index === blocks.length - 1
                )}
            </section>
          ))}
        </div>
      )
    }
    if (sides[depth] === "left") {
      return (
        <div className="min-w-0 grow">
          {blocks.map(({ group, open, items }) => (
            <section
              key={group.key}
              data-group-box
              aria-label={groupName(group)}
              className="relative flex"
            >
              <div
                data-settle=""
                className="group/group shrink-0"
                style={atSide(depth === sides.indexOf("left") ? 0 : 1)}
              >
                <div className="relative flex h-9 items-center gap-1">
                  <GroupToggle
                    group={group}
                    open={open}
                    onFold={() => fold(groupKey(group), open)}
                  />
                  <GroupButtons group={group} onAdd={adderOf(group)} floating />
                </div>
                {sides[depth + 1] && (
                  <GroupTotals
                    view={view}
                    columns={columns}
                    rows={group.rows}
                    className="px-1 pb-2"
                  />
                )}
              </div>
              {open && drawGroups(items, depth + 1, group, last)}
              {lineFrom(depth === sides.indexOf("left") ? space : 0)}
            </section>
          ))}
        </div>
      )
    }
    return blocks.map(({ group, open, items }) => (
      <section
        key={group.key}
        data-group-box
        aria-label={groupName(group)}
        className="pb-3"
      >
        <div
          data-settle=""
          className={cn(
            "group/group flex h-9 items-center gap-1 border-b pr-1",
            sides[depth + 1] === "top" && "mb-2"
          )}
          style={{ marginLeft: space }}
        >
          <GroupToggle
            group={group}
            open={open}
            onFold={() => fold(groupKey(group), open)}
          />
          <GroupTotals view={view} columns={columns} rows={group.rows} />
          <GroupButtons group={group} onAdd={adderOf(group)} />
        </div>
        {open && drawGroups(items, depth + 1, group, last)}
      </section>
    ))
  }

  const summary = isBeside && (
    <div
      className="flex flex-wrap items-center gap-x-4 px-2 pt-3 text-xs text-muted-foreground"
      style={{ marginLeft: space }}
    >
      {count}
      <GroupTotals view={view} columns={columns} rows={rows} />
    </div>
  )
  const newRow = addable ? () => onAdd() : undefined
  let content: React.ReactNode
  if (!sides.some(Boolean)) {
    content = drawTable({
      key: "all",
      items: loaded,
      head: { rows, first: 0 },
      foot: { rows, count },
      add: newRow,
    })
  } else if (lefts.length === 0) {
    content = (
      <>
        {drawGroups(loaded, 0, undefined, true)}
        {summary}
      </>
    )
  } else {
    const beside = (draw: (top: RowGroup, last: boolean) => React.ReactNode) =>
      across.map((top, index) => {
        const last = index === across.length - 1
        return (
          <div
            key={top.key}
            data-group-box
            className="shrink-0"
            style={{ marginRight: last ? 0 : GRIP }}
          >
            {draw(top, last)}
          </div>
        )
      })
    content = (
      <div className="w-max min-w-full">
        <div className="relative flex items-end">
          {lineFrom(space, true)}
          {lefts.map(({ column }, index) => (
            <div
              key={column.id + index}
              className="flex h-8 shrink-0 items-center gap-1.5 px-1 text-xs text-muted-foreground"
              style={atSide(index)}
            >
              <ColumnIcon {...column} />
              <span className="truncate">{column.name || "Untitled"}</span>
            </div>
          ))}
          {isGrid
            ? beside((top, last) => (
                <>
                  <div style={{ marginLeft: space }}>
                    <GroupBar group={top} open onAdd={adderOf(top)} />
                  </div>
                  {drawTable({
                    key: `head:${top.key}`,
                    head: { rows: top.rows, first: -1, name: top.label },
                    last,
                  })}
                </>
              ))
            : drawTable({ key: "head", head: { rows, first: 0 } })}
        </div>
        {drawGroups(loaded, 0, undefined, true)}
        <div
          className="flex"
          style={{
            paddingLeft: space + lefts.length * (sideWidth + GRIP),
          }}
        >
          {isGrid
            ? beside((top, last) =>
                drawTable({ key: "foot", foot: { rows: top.rows }, last })
              )
            : drawTable({ key: "foot", add: newRow, foot: { rows, count } })}
        </div>
        {summary}
      </div>
    )
  }

  const { opened } = groupOrder
  return (
    <SubItemsContext value={subItems}>
      <RowOrderArea
        groups={groupOrder.drag}
        pages={pages}
        rows={visible}
        beside={isBeside}
        sorted={view.sorts.length > 0 || lock.rows}
        onPlace={onPlace}
        onInsert={selectable ? insertRow : undefined}
      >
        <div
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.defaultPrevented) return
            if (!event.currentTarget.contains(event.target as Node)) return
            if (selected.length === 0) return
            event.preventDefault()
            clear()
          }}
        >
          {/* Pegangan dan kotak centang baris ada di ruang kosong di kiri tabel. */}
          <div
            ref={frame}
            data-tables
            data-settle-area
            className={cn(
              "-ml-5 overflow-x-auto pl-5",
              selectable && "sm:-ml-12 pointer-coarse:pl-0"
            )}
            style={
              frozen > 0
                ? { scrollPaddingLeft: GRIP + space + frozenWidth }
                : undefined
            }
          >
            <GroupOrderProvider value={groupOrder.context}>
              <Shifts area={body} order={drawnOrder} rows={loaded.length}>
                {content}
              </Shifts>
            </GroupOrderProvider>
          </div>
          {opened && (
            <GroupMenu
              opened={opened}
              order={orderOf(view, opened.group.by)}
              onClose={groupOrder.close}
              onPlace={placeGroup}
              onOrder={(order) =>
                updateDatabase(
                  databaseId,
                  orderGroups(view.id, opened.group.by, order)
                )
              }
              onFold={
                isGrid && opened.group.by.side === "top"
                  ? undefined
                  : (closed) => foldGroups(opened.group, closed)
              }
              onUngroup={() =>
                updateDatabase(databaseId, ungroup(view.id, opened.group.by))
              }
            />
          )}
          {menu && (
            <RowMenu
              row={menu.row}
              anchor={menu.point}
              focusBack={menu.from}
              onClose={() => setMenu(null)}
              onSelect={
                selectable ? () => select(menu.row.page.id, true) : undefined
              }
              onInsert={
                selectable && view.sorts.length === 0
                  ? (after) => insertRow(menu.row.page.id, after)
                  : undefined
              }
              cell={cellActions()}
            />
          )}
          {cells.picked && selected.length === 0 && (
            <CellSummary {...cells.picked} />
          )}
          {selected.length > 0 && (
            <RowSelection
              databaseId={databaseId}
              title={pages.find((p) => p.id === databaseId)?.title ?? ""}
              columns={allColumns}
              shown={columns}
              rows={selected}
              onClear={clear}
            />
          )}
        </div>

        {rest > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => setShown({ ...shown, batches: shown.batches + 1 })}
          >
            Show {plural(more, "more row")}
          </Button>
        )}
      </RowOrderArea>
    </SubItemsContext>
  )
}

/** Judul kelompok, dengan hitungan kolomnya untuk baris di dalamnya saja. */
function GroupRow({
  chunk,
  group,
  open,
  view,
  columns,
  pin,
  gutter,
  onFold,
  onAdd,
}: {
  /** Awal sebuah potongan; lihat use-row-window.ts. */
  chunk?: string
  group: RowGroup
  open: boolean
  view: View
  columns: Column[]
  pin: (index: number) => Pin
  gutter: React.ReactNode
  onFold: () => void
  /** Kosong bila isi kolom kelompoknya tidak bisa ditentukan. */
  onAdd?: () => void
}) {
  const { rows } = group
  const name = groupName(group)
  const totals = columns.map(
    (column) => column.type !== "title" && columnTotal(view, column, rows)
  )
  const totalAt = (index: number) => {
    const total = totals[index]
    return (
      total && (
        <p
          aria-label={`${columns[index].name} in ${name}: ${total.label} ${total.text}`}
          className="flex h-9 items-center justify-end gap-1.5 px-2 text-xs text-muted-foreground"
        >
          <span className="truncate">{total.label}</span>
          <span className="shrink-0 text-foreground tabular-nums">
            {total.text}
          </span>
        </p>
      )
    )
  }
  // Kolom paling kiri bisa sempit, jadi judulnya memakai tempat sampai kolom
  // nama atau batas kolom beku. Hitungan di antaranya menghentikannya bila
  // judulnya sudah cukup lebar, dan selain itu ditulis di ujung kanannya.
  const isPinned = (index: number) => pin(index).style !== undefined
  const last = columns.findIndex((c) => c.type === "title")
  let span = 1
  while (
    span <= last &&
    isPinned(span) === isPinned(0) &&
    (!totals[span] || totalWidth(columns.slice(0, span)) < LABEL_WIDTH)
  ) {
    span++
  }
  return (
    <tr data-group data-chunk={chunk} className="group/group">
      {gutter}
      {columns.map((column, index) => {
        if (index > 0 && index < span) return null
        return (
          <td
            key={column.id}
            colSpan={index === 0 ? span : undefined}
            style={pin(index).style}
            className={cn(
              "border-b p-0",
              !group.within && "pt-3",
              pin(index === 0 ? span - 1 : index).className
            )}
          >
            {index === 0 ? (
              <div
                className={cn(
                  "flex h-9 items-center gap-1",
                  // Hitungan di ujungnya sejajar dengan isi kolomnya.
                  !totals.slice(0, span).some(Boolean) && "pr-1",
                  group.within && "pl-5"
                )}
              >
                <GroupToggle group={group} open={open} onFold={onFold} />
                <GroupButtons group={group} onAdd={onAdd} />
                {columns.slice(0, span).map(({ id }, at) => (
                  <Fragment key={id}>{totalAt(at)}</Fragment>
                ))}
              </div>
            ) : (
              totalAt(index)
            )}
          </td>
        )
      })}
      <td className="border-b" />
    </tr>
  )
}

/** Hitungan sebuah kelompok di bawah baris-barisnya, bila ada. */
function TotalsRow({
  view,
  columns,
  rows,
  name,
  pin,
  gutter,
}: {
  view: View
  columns: Column[]
  rows: Row[]
  name: string
  pin: (index: number) => Pin
  gutter: React.ReactNode
}) {
  const totals = columns.map((column) => columnTotal(view, column, rows))
  if (!totals.some(Boolean)) return null
  return (
    <tr data-group>
      {gutter}
      {totals.map((total, index) => (
        <td
          key={columns[index].id}
          style={pin(index).style}
          className={cn("border-b p-0", pin(index).className)}
        >
          {total && (
            <p
              aria-label={`${columns[index].name} in ${name}: ${total.label} ${total.text}`}
              className="flex h-8 items-center justify-end gap-1.5 px-2 text-xs text-muted-foreground"
            >
              <span className="truncate">{total.label}</span>
              <span className="shrink-0 text-foreground tabular-nums">
                {total.text}
              </span>
            </p>
          )}
        </td>
      ))}
      <td className="border-b" />
    </tr>
  )
}

/** Kotak centang di ruang kiri tabel. Muncul saat barisnya disorot. */
const SelectBox = ({
  label,
  checked,
  shown,
  className,
  onChange,
}: {
  label: string
  checked: boolean
  shown: boolean
  className: string
  onChange: (checked: boolean) => void
}) => (
  <Checkbox
    data-cell
    aria-label={label}
    checked={checked}
    onCheckedChange={onChange}
    className={cn(
      "mx-auto after:-inset-x-1.5 focus-visible:opacity-100",
      // Di layar sentuh barisnya dicentang dari menunya.
      !shown && "opacity-0 pointer-coarse:hidden",
      className
    )}
  />
)

/** Ditarik, atau diklik dua kali supaya selebar isinya. */
function ResizeHandle({
  index,
  fit,
  onResize,
}: {
  index: number
  fit: (area: Element) => number
  onResize: (width: number) => void
}) {
  const drag = useRef<{
    start: number
    width: number
    /** Semua tabelnya, karena kelompok bisa punya tabel sendiri. */
    tables: { table: HTMLTableElement; width: number }[]
  } | null>(null)
  const widthAt = (x: number) =>
    Math.max(
      MIN_WIDTH,
      Math.round(drag.current!.width + x - drag.current!.start)
    )
  return (
    <div
      aria-hidden
      className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none hover:bg-ring/50"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {
          start: event.clientX,
          width: event.currentTarget.parentElement!.offsetWidth,
          tables: [
            ...event.currentTarget
              .closest("[data-tables]")!
              .querySelectorAll("table"),
          ].map((table) => ({ table, width: parseFloat(table.style.width) })),
        }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        // Langsung ke elemen: menggambar ulang tabel tiap piksel terlalu berat.
        const width = widthAt(event.clientX)
        for (const { table, width: before } of drag.current.tables) {
          table.querySelectorAll("col")[index].style.width = `${width}px`
          table.style.width = `${before + width - drag.current.width}px`
        }
      }}
      onPointerUp={(event) => {
        if (!drag.current) return
        const width = widthAt(event.clientX)
        const changed = width !== drag.current.width
        drag.current = null
        if (changed) onResize(width)
      }}
      onDoubleClick={({ currentTarget }) => {
        const wanted = fit(currentTarget.closest("[data-tables]")!)
        onResize(Math.max(MIN_WIDTH, wanted))
      }}
    />
  )
}

const sameTints = (a: Tints = {}, b: Tints = {}) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([key, color]) => b[key] === color)

/** Hasil hitungan selalu objek baru, jadi yang dibandingkan isinya. */
function sameRow(a: RowProps, b: RowProps) {
  return (
    a.chunk === b.chunk &&
    a.databaseId === b.databaseId &&
    a.columns === b.columns &&
    a.page === b.page &&
    a.lines === b.lines &&
    a.openButton === b.openButton &&
    a.frozen === b.frozen &&
    a.selectable === b.selectable &&
    a.selected === b.selected &&
    a.selecting === b.selecting &&
    a.opened === b.opened &&
    a.pickFrom === b.pickFrom &&
    a.pickTo === b.pickTo &&
    a.handle === b.handle &&
    a.nested === b.nested &&
    a.context === b.context &&
    a.depth === b.depth &&
    a.branch === b.branch &&
    a.onAddPart === b.onAddPart &&
    sameTints(a.tints, b.tints) &&
    (a.values === b.values ||
      a.columns.every(
        (column) =>
          sameValue(a.values[column.id], b.values[column.id]) &&
          isOff(a, column) === isOff(b, column)
      ))
  )
}

type RowProps = RowPick & {
  /** Awal sebuah potongan; lihat use-row-window.ts. */
  chunk?: string
  databaseId: string
  columns: Column[]
  page: Page
  values: Values
  lines: number
  /** Tombol bukanya selalu terlihat. */
  openButton: boolean
  frozen: number
  selectable: boolean
  selected: boolean
  /** Ada baris yang dipilih, jadi semua kotak centang diperlihatkan. */
  selecting: boolean
  /** Sedang terbuka di panel samping. */
  opened: boolean
  tints?: Tints
  onSelect: (id: string, selected: boolean) => void
  /** Tampilannya menyusun baris menurut induknya. */
  nested: boolean
  /** Hanya tampil sebagai induk dari baris yang cocok. */
  context: boolean
  depth: number
  branch?: "open" | "closed"
  onFold: (key: string, closed: boolean) => void
  onAddPart?: (parent: string) => void
}

/**
 * Sel yang sedang dipilih dibingkai utuh, juga setelah diklik mouse. Penunjuk
 * mouse-nya biasa, karena klik pertama hanya memilih.
 */
const selectedCell =
  "has-[[data-cell]:focus]:shadow-[inset_0_0_0_2px_var(--ring)] has-[[data-cell][aria-expanded=true]]:shadow-[inset_0_0_0_2px_var(--ring)] [&_[data-cell]]:ring-0! [&_button[data-cell]:not([data-press])]:cursor-default"

/** Tombol di ujung nama barisnya, yang muncul saat disorot. */
const rowAction =
  "bg-background opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 dark:bg-background pointer-coarse:border-transparent! pointer-coarse:bg-transparent! pointer-coarse:text-muted-foreground pointer-coarse:opacity-100"

const TableRow = memo(function TableRow({
  chunk,
  databaseId,
  columns,
  page,
  values,
  lines,
  openButton,
  frozen,
  selectable,
  selected,
  selecting,
  opened,
  tints,
  pickFrom,
  pickTo,
  handle,
  onSelect,
  nested,
  context,
  depth,
  branch,
  onFold,
  onAddPart,
}: RowProps) {
  const name = nameOf(page)
  // Di layar ponsel kolomnya sempit, jadi nama yang panjang dilipat.
  const nameLines = lines === 1 && compact.matches ? 4 : lines
  const { setDropRef, side, isDragging } = useRowDrop(page.id)
  return (
    <tr
      ref={setDropRef}
      data-row={page.id}
      data-chunk={chunk}
      data-dragging={isDragging || undefined}
      data-tinted={tints?.[""]}
      data-context={context || undefined}
      aria-selected={selectable ? selected : undefined}
      className={cn(
        "group/row relative",
        selected || opened
          ? "[--row:color-mix(in_oklab,var(--ring)_18%,transparent)]"
          : "hover:[--row:color-mix(in_oklab,var(--muted)_45%,transparent)]",
        tints?.[""] && tintColors[tints[""]],
        isDragging && "opacity-40",
        context && "[&>td>*]:opacity-45"
      )}
    >
      {selectable && (
        <td
          style={frozen > 0 ? pinnedGutter.style : undefined}
          className={cn("p-0", frozen > 0 && pinnedGutter.className)}
        >
          <SelectBox
            label={`Select ${name}`}
            checked={selected}
            shown={selecting}
            className="group-hover/row:opacity-100"
            onChange={(on) => onSelect(page.id, on)}
          />
        </td>
      )}
      {columns.map((column, index) => {
        const value = getValue({ page, values }, column)
        const pin = pinOf(columns, frozen, index, selectable ? GUTTER : 0)
        const picked = index >= pickFrom && index <= pickTo
        return (
          <td
            key={column.id}
            data-column={column.id}
            data-picked={picked || undefined}
            data-tinted={tints?.[column.id]}
            data-name={column.type === "title" ? "" : undefined}
            style={pin.style}
            className={cn(
              "border-r border-b p-0",
              selectedCell,
              // Isi selnya hanya bisa setinggi barisnya bila tingginya ditulis.
              (column.type === "title" ? nameLines : lines) !== 1 && "h-px",
              pin.className ?? cellLayers,
              isNumber(column) &&
                "[&>[data-cell]]:justify-end [&>input]:text-right",
              tints?.[column.id] && tintColors[tints[column.id]],
              picked &&
                "[--pick:color-mix(in_oklab,var(--color-blue-500)_16%,transparent)]",
              (index === handle || index === 0) && !pin.className && "relative",
              index === handle && "group/fill"
            )}
          >
            {index === handle && (
              <span
                data-fill
                aria-hidden
                data-tip="Drag to fill"
                className={cn(
                  "absolute -right-1 -bottom-1 z-10 size-2 cursor-crosshair touch-none border border-background bg-blue-500 after:absolute after:-inset-1.5",
                  !picked && "opacity-0 group-focus-within/fill:opacity-100"
                )}
              />
            )}
            {index === 0 && (
              // Tanpa kotak sendiri, supaya tidak ikut diredupkan bersama isinya.
              <div className="contents">
                <RowGrip
                  row={{ page, values }}
                  onSelect={
                    selectable ? () => onSelect(page.id, true) : undefined
                  }
                  className={cn(
                    "absolute inset-y-0",
                    selectable
                      ? // Di layar sentuh pegangannya menempati ruang centang.
                        "-left-12 pointer-coarse:-left-7 pointer-coarse:w-7"
                      : "-left-5",
                    selecting && "pointer-coarse:hidden"
                  )}
                />
              </div>
            )}
            {column.type === "title" ? (
              <div
                className={cn(
                  "relative flex",
                  openButton ? "pr-7" : "pointer-coarse:pr-7",
                  nameLines === 1 ? "items-center" : "h-full items-start"
                )}
                style={{ paddingLeft: depth * 20 || undefined }}
              >
                {nested && (
                  <button
                    type="button"
                    aria-label={`Sub-items of ${name}`}
                    aria-expanded={branch === "open"}
                    data-tip={branch === "open" ? "Collapse" : "Expand"}
                    onClick={({ currentTarget }) => {
                      settleFold(currentTarget)
                      onFold(rowKey(page.id), branch === "open")
                    }}
                    className={cn(
                      "ml-1 flex h-9 w-5 shrink-0 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
                      // Tempatnya tetap ada, supaya namanya sejajar.
                      !branch && "invisible"
                    )}
                  >
                    <ChevronRightIcon
                      className={cn(
                        "size-3.5 transition-transform",
                        branch === "open" && "rotate-90"
                      )}
                    />
                  </button>
                )}
                {page.icon && (
                  <span
                    aria-hidden
                    className={cn("pl-2 text-sm", nameLines !== 1 && "pt-2")}
                  >
                    <IconView icon={page.icon} />
                  </span>
                )}
                <InputCell
                  lines={nameLines}
                  column={column}
                  value={value}
                  rowName={name}
                  onChange={(next) => renamePage(page.id, String(next ?? ""))}
                />
                <div className="absolute top-0 right-1 flex h-9 items-center gap-1 pointer-coarse:right-0 pointer-coarse:gap-0">
                  {onAddPart && (
                    <Button
                      variant="outline"
                      size="icon-xs"
                      aria-label={`Add sub-item to ${name}`}
                      title="Add sub-item"
                      className={rowAction}
                      onClick={() => onAddPart(page.id)}
                    >
                      <PlusIcon />
                    </Button>
                  )}
                  <RowLink
                    id={page.id}
                    aria-label={`Open ${name}`}
                    data-tip={hasRoom() ? "Open in side peek" : "Open"}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "icon-xs" }),
                      rowAction,
                      openButton && "order-last opacity-100"
                    )}
                  >
                    <PanelRightOpenIcon />
                  </RowLink>
                </div>
              </div>
            ) : column.type === "button" ? (
              <ButtonCell
                databaseId={databaseId}
                row={page}
                column={column}
                value={values[column.id]}
                rowName={name}
              />
            ) : (
              <Cell
                lines={lines}
                column={column}
                value={value}
                rowName={name}
                rowId={page.id}
                off={isOff({ values }, column)}
                onChange={(next) => setCell(databaseId, page.id, column, next)}
                onCreateOption={(option) =>
                  updateDatabase(databaseId, addOption(column.id, option))
                }
              />
            )}
          </td>
        )
      })}
      <td className={cn("border-b", cellLayers)}>
        <RowDropLine side={side} />
      </td>
    </tr>
  )
}, sameRow)
