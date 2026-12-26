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
  groupKey,
  groupValues,
  groupings,
  limitItems,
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
import { RowListContext, useOpenedRow, useRowList } from "@/lib/row-panel"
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
import { useWidth } from "@/lib/use-width"
import { cn, plural } from "@/lib/utils"
import { ButtonCell } from "./button-cell"
import { tintColors } from "./cell-class"
import { Cell, InputCell } from "./cells"
import { ColumnHead, ColumnOrderArea } from "./column-drag"
import { AddColumnButton, ColumnHeader } from "./column-header"
import { AddRowButton } from "./cards"
import { OptionTag } from "./option-tag"
import { GRIP, GUTTER, cellLayers, pinned, pinnedGutter, type Pin } from "./pin"
import { RowSelection } from "./row-selection"
import { TableFooter, columnTotal } from "./table-footer"
import { RowMenu, isTouch, pointOf, type Point } from "./row-menu"
import { isTyping, spotOf, useCellRange, type RowPick } from "./use-cell-range"
import { SubItemsContext } from "./sub-items"
import { useTableLock } from "./table-lock"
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

const rowsIn = (items: TableItem[]) =>
  items.flatMap((item) => ("row" in item ? [item.row] : []))

/** Di layar ponsel nama barisnya disempitkan, supaya kolom lain ikut terlihat. */
const compact = window.matchMedia("(max-width: 640px)")
const widthOf = (column: Column) =>
  column.width ??
  (column.type === "title" && compact.matches
    ? 180
    : defaultWidths[column.type])

/** Angka rata kanan, supaya satuannya sejajar dari baris ke baris. */
const isNumber = (column: Column) =>
  !["rating", "slider"].includes(column.format?.style ?? "") &&
  valueType(column) === "number"
const totalWidth = (columns: Column[]) =>
  columns.reduce((sum, column) => sum + widthOf(column), 0)

/** Banyaknya kolom yang dibekukan, dihitung dari kiri. */
function countFrozen(view: View, columns: Column[], allColumns: Column[]) {
  // Kolom batasnya bisa sedang disembunyikan; yang di kirinya tetap beku.
  const end = allColumns.findIndex((c) => c.id === view.frozen)
  return columns.filter((c) => allColumns.indexOf(c) <= end).length
}

/** Letak sel kolom ke `index`, bila termasuk `frozen` kolom yang dibekukan. */
const pinOf = (columns: Column[], frozen: number, index: number): Pin =>
  index < frozen
    ? pinned(GUTTER + totalWidth(columns.slice(0, index)), index === frozen - 1)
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
  const [openColumn, setOpenColumn] = useState<string | null>(null)
  const [marked, setMarked] = useState(NONE)
  const [area, areaWidth] = useWidth()
  const table = useRef<HTMLTableElement>(null)
  const body = useRef<HTMLTableSectionElement>(null)
  const openedRow = useOpenedRow()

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
  const loaded = useMemo(
    () => limitItems(items, limit, shown.added),
    [items, limit, shown.added]
  )
  const loadedRows = useMemo(() => rowsIn(loaded), [loaded])
  const rest = visible.length - loadedRows.length
  const groupedBy = groupings(view, allColumns).map(({ column }) => column)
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
    const foldAll = (closed: boolean) =>
      updateDatabase(
        databaseId,
        changeView(view.id, ({ collapsed = [] }) => ({
          collapsed: [
            ...collapsed.filter((key) => !key.startsWith(rowKey(""))),
            ...(closed ? parents.map((row) => rowKey(row.page.id)) : []),
          ],
        }))
      )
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
    const name = table.current?.querySelector<HTMLElement>(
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

  const last = visible.at(-1)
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
    columns,
    onCreate:
      // Selama masih ada baris yang belum tampil, tempelannya tidak berlanjut
      // ke bawah semuanya.
      selectable && rest === 0
        ? (added) =>
            onCreate(
              last
                ? added.map((row) => ({
                    ...row,
                    values: {
                      ...groupValuesOf(last),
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

  const wanted = selectable ? countFrozen(view, columns, allColumns) : 0
  const frozenWidth = totalWidth(columns.slice(0, wanted))
  // Di layar sempit kolom beku akan menutupi kolom lainnya.
  const frozen = frozenWidth < areaWidth * 0.7 ? wanted : 0
  const pin = (index: number) => pinOf(columns, frozen, index)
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
  let shownRows = 0
  const growable = !lock.setup && showsPart(view, "newColumn")
  const addable = selectable && showsPart(view, "newRow")

  return (
    <SubItemsContext value={subItems}>
      <RowOrderArea
        pages={pages}
        rows={visible}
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
            ref={area}
            className={cn(
              "-ml-5 overflow-x-auto pl-5",
              selectable && "sm:-ml-12 pointer-coarse:pl-0"
            )}
            style={
              frozen > 0
                ? { scrollPaddingLeft: GRIP + GUTTER + frozenWidth }
                : undefined
            }
          >
            <table
              ref={table}
              style={{
                width:
                  totalWidth(columns) +
                  (selectable ? GUTTER : 0) +
                  (growable ? 48 : 0),
              }}
              className={cn(
                "min-w-full table-fixed border-separate border-spacing-0 text-left",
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
                          label="Select all rows"
                          checked={
                            rows.length > 0 && selected.length === rows.length
                          }
                          shown={selected.length > 0}
                          className="group-hover/head:opacity-100"
                          onChange={(on) =>
                            setMarked(
                              on ? new Set(rows.map((r) => r.page.id)) : NONE
                            )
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
                          onInserted={setOpenColumn}
                          picked={cells.isColumnPicked(index)}
                          onSelect={(extend) =>
                            cells.selectColumn(column.id, extend)
                          }
                          open={openColumn === column.id}
                          onOpenChange={(open) =>
                            setOpenColumn(open ? column.id : null)
                          }
                        />
                        {!lock.setup && (
                          <ResizeHandle
                            index={index + (selectable ? 1 : 0)}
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
                      {growable && (
                        <AddColumnButton
                          databaseId={databaseId}
                          columns={allColumns}
                          onAdded={setOpenColumn}
                        />
                      )}
                    </th>
                  </tr>
                </ColumnOrderArea>
              </thead>
              <tbody
                ref={body}
                {...cells.handlers}
                onContextMenu={openMenu}
                onKeyDown={(event) => {
                  cells.onKeyDown(event)
                  moveInGrid(event)
                }}
              >
                {loaded.map((item) => {
                  if ("group" in item) {
                    const { group, open } = item
                    const values = addable && groupValues(group, today())
                    return (
                      <GroupRow
                        key={groupKey(group)}
                        group={group}
                        open={open}
                        view={view}
                        columns={columns}
                        pin={pin}
                        gutter={
                          selectable && (
                            <td
                              style={gutter.style}
                              className={gutter.className}
                            />
                          )
                        }
                        onFold={() => fold(groupKey(group), open)}
                        onAdd={
                          values && !lock.rows ? () => onAdd(values) : undefined
                        }
                      />
                    )
                  }
                  const { row, depth, branch } = item
                  const pick = cells.pickOf(shownRows)
                  shownRows++
                  return (
                    <TableRow
                      key={row.page.id}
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
                {addable && (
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
                        onClick={() => onAdd()}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
              <TableFooter
                databaseId={databaseId}
                view={view}
                columns={columns}
                rows={rows}
                count={count}
                pin={pin}
                gutter={
                  selectable && (
                    <td style={gutter.style} className={gutter.className} />
                  )
                }
              />
            </table>
          </div>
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
          {selected.length > 0 && (
            <RowSelection
              databaseId={databaseId}
              columns={allColumns}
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
            Show {plural(Math.min(size, rest), "more row")}
          </Button>
        )}
      </RowOrderArea>
    </SubItemsContext>
  )
}

/** Judul kelompok, dengan hitungan kolomnya untuk baris di dalamnya saja. */
function GroupRow({
  group,
  open,
  view,
  columns,
  pin,
  gutter,
  onFold,
  onAdd,
}: {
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
  const { label, options, rows, within } = group
  const name = within ? `${within.label}, ${label}` : label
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
    <tr data-group className="group/group">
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
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${name}, ${plural(rows.length, "row")}`}
                  onClick={onFold}
                  className="flex h-full min-w-0 flex-1 items-center gap-1.5 px-1 text-left text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <ChevronRightIcon
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform",
                      open && "rotate-90"
                    )}
                  />
                  {options.length > 0 ? (
                    options.map((option) => (
                      <OptionTag key={option.id} option={option} />
                    ))
                  ) : (
                    <span className="truncate">{label}</span>
                  )}
                  <span className="text-xs font-normal text-muted-foreground tabular-nums">
                    {rows.length}
                  </span>
                </button>
                {onAdd && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Add row to ${name}`}
                    title="Add row"
                    className="opacity-0 group-hover/group:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                    onClick={onAdd}
                  >
                    <PlusIcon />
                  </Button>
                )}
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

function ResizeHandle({
  index,
  onResize,
}: {
  index: number
  onResize: (width: number) => void
}) {
  const drag = useRef<{ start: number; width: number; table: number } | null>(
    null
  )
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
          table: parseFloat(event.currentTarget.closest("table")!.style.width),
        }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        // Langsung ke elemen: menggambar ulang tabel tiap piksel terlalu berat.
        const table = event.currentTarget.closest("table")!
        const col = table.querySelectorAll("col")[index]
        const width = widthAt(event.clientX)
        col.style.width = `${width}px`
        table.style.width = `${drag.current.table + width - drag.current.width}px`
      }}
      onPointerUp={(event) => {
        if (!drag.current) return
        const width = widthAt(event.clientX)
        const changed = width !== drag.current.width
        drag.current = null
        if (changed) onResize(width)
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
  "bg-background opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 dark:bg-background pointer-coarse:opacity-100"

const TableRow = memo(function TableRow({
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
  const { setDropRef, side, isDragging } = useRowDrop(page.id)
  return (
    <tr
      ref={setDropRef}
      data-row={page.id}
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
        const pin = pinOf(columns, frozen, index)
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
              lines !== 1 && "h-px",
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
                  openButton ? "pr-7" : "pointer-coarse:pr-8",
                  lines === 1 ? "items-center" : "h-full items-start"
                )}
                style={{ paddingLeft: depth * 20 || undefined }}
              >
                {nested && (
                  <button
                    type="button"
                    aria-label={`Sub-items of ${name}`}
                    aria-expanded={branch === "open"}
                    data-tip={branch === "open" ? "Collapse" : "Expand"}
                    onClick={() => onFold(rowKey(page.id), branch === "open")}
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
                    className={cn("pl-2 text-sm", lines !== 1 && "pt-2")}
                  >
                    <IconView icon={page.icon} />
                  </span>
                )}
                <InputCell
                  lines={lines}
                  column={column}
                  value={value}
                  rowName={name}
                  onChange={(next) => renamePage(page.id, String(next ?? ""))}
                />
                <div className="absolute top-0 right-1 flex h-9 items-center gap-1">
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
                    data-tip="Open in side peek"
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
