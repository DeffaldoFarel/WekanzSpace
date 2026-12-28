import { useCallback, useId, useMemo, useState } from "react"
import { Link } from "@tanstack/react-router"
import { Maximize2Icon, PlusIcon } from "lucide-react"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/baseforge"
import { useToday } from "@/lib/clock"
import { today } from "@/lib/calendar"
import { controlFilters, controlName, type Control } from "@/lib/controls"
import {
  createRow,
  createRows,
  rowCreated,
  startRow,
  useNumbering,
  useTable,
  type Database,
} from "@/lib/databases"
import { dependencyColumn } from "@/lib/dependencies"
import { painter } from "@/lib/groups"
import type { Page } from "@/lib/page-tree"
import {
  OpenInContext,
  RowListContext,
  useOpenRow,
  useRowList,
} from "@/lib/row-panel"
import { createRowFromTemplate } from "@/lib/templates"
import {
  namedValues,
  loadLimit,
  activeFilters,
  applyView,
  boardKey,
  colorColumn,
  getValue,
  groupRows,
  narrowView,
  searchRows,
  showsPart,
  valuesFromFilters,
  viewColumn,
  visibleColumns,
  columnOrder,
  dataColumns,
  orderedColumns,
  type Column,
  type Row,
  type Values,
  type View,
} from "@/lib/table"
import { useArrival } from "@/lib/use-arrival"
import { cn, plural } from "@/lib/utils"
import { BoardView } from "./board-view"
import { CalendarView } from "./calendar-view"
import { ChartView } from "./chart-view"
import { countInFooter } from "./table-footer"
import { FormView } from "./form-view"
import { ListView } from "./list-view"
import { OptionsMenu } from "./options-menu"
import { PivotView } from "./pivot-view"
import { RowTemplates } from "./row-templates"
import { LockContext } from "./table-lock"
import { TableView } from "./table-view"
import { ViewChips } from "./view-chips"
import { TimelineView } from "./timeline-view"
import { SearchControl } from "./view-controls"
import { SingleView, ViewTabs, addMissingColumn } from "./view-tabs"
import { viewTypes } from "./view-types"

const lastViewKey = (databaseId: string) => `wekanzspace_view:${databaseId}`

/** Tabel sebagai halamannya sendiri. Tampilan terakhir diingat di perangkat. */
export function DatabasePage(
  props: Pick<DatabaseViewProps, "database" | "pages" | "editable">
) {
  const key = lastViewKey(props.database.id)
  const [viewId, setViewId] = useState(() => localStorage.getItem(key))
  return (
    <DatabaseView
      {...props}
      viewId={viewId}
      onSelectView={(view) => {
        localStorage.setItem(key, view)
        setViewId(view)
      }}
      className="px-5 sm:px-14"
    />
  )
}

/**
 * ID barisnya, sesuai urutan yang terlihat. Tabel mencatat urutannya sendiri,
 * karena bisa berkelompok dan bertingkat.
 */
function listedRows(
  rows: Row[],
  { type, hiddenGroups }: View,
  column?: Column
) {
  if (["table", "chart", "pivot", "form"].includes(type)) return undefined
  const ids = (list: Row[]) => list.map((row) => row.page.id)
  if (column && type === "board") {
    const groups = groupRows(rows, column)
    const options = (column.options ?? []).map(({ id }) => id)
    return [null, ...options].flatMap((group) =>
      hiddenGroups?.includes(boardKey(column.id, group))
        ? []
        : ids(groups.get(group) ?? [])
    )
  }
  if (column && type === "calendar") {
    const dateOf = (row: Row) => String(getValue(row, column) ?? "9999")
    return ids(rows.toSorted((a, b) => dateOf(a).localeCompare(dateOf(b))))
  }
  return ids(rows)
}

/**
 * Kolom angka yang dijumlahkan di tiap kelompok papan: yang dihitung "sum" di
 * tampilan ini, atau bila tidak ada, di tampilan lain tabelnya.
 */
function summedColumns(database: Database, view: View, columns: Column[]) {
  const summed = (from: View) =>
    columns.filter((c) => !c.error && from.calculations?.[c.id] === "sum")
  const own = summed(view)
  if (own.length > 0) return own.slice(0, 1)
  return database.views.flatMap(summed).slice(0, 1)
}

const NO_CONTROLS: Control[] = []

export type DatabaseViewProps = {
  database: Database
  pages: Page[]
  editable: boolean
  /** Bila kosong atau sudah dihapus, tampilan pertama yang dipakai. */
  viewId: string | null
  onSelectView: (id: string) => void
  className: string
  /** Isinya saja, untuk kartu di halaman ringkasan. */
  bare?: boolean
  /**
   * Judul tabel di tengah tulisan; null bila judulnya tidak perlu diulang.
   * Toolbarnya lebih ringkas di sana.
   */
  heading?: React.ReactNode
  /** Kontrol di halamannya; yang diarahkan ke tabel ini ikut menyaringnya. */
  controls?: Control[]
}

export function DatabaseView({
  database,
  pages,
  editable,
  viewId,
  onSelectView,
  className,
  bare = false,
  heading,
  controls = NO_CONTROLS,
}: DatabaseViewProps) {
  const { views } = database
  const view = views.find((v) => v.id === viewId) ?? views[0]
  const {
    columns,
    pages: rowPages,
    readRow,
    formulaTest,
    error,
    retry,
  } = useTable(database.id, view)
  const column = viewColumn(view, columns)
  // "Today" dan "Last 7 days" ikut bergeser saat hari berganti.
  const day = useToday()
  const narrowing = useMemo(
    () => controlFilters(controls, database.id, columns, day),
    [controls, database.id, columns, day]
  )
  /** Tampilannya dengan syarat dari kontrol; hanya untuk memilih barisnya. */
  const narrowed = useMemo(
    () =>
      narrowing.length === 0
        ? view
        : {
            ...view,
            ...narrowView(
              view,
              narrowing.map((n) => n.filter)
            ),
          },
    [view, narrowing]
  )
  const arrival = useArrival(!readRow && !error)
  /** Tampilan yang dibuka pertama ikut animasi halamannya. */
  const drawing = `${view.id}:${view.type}`
  const [first, setFirst] = useState<string | null>(drawing)
  if (first !== null && first !== drawing) setFirst(null)
  const isForm = view.type === "form"
  const listId = useId()
  const openIn = view.type === "gallery" ? (view.openIn ?? "side") : undefined
  const openRow = useOpenRow(openIn)
  const [adding, setAdding] = useState(false)
  /** Baris baru yang namanya langsung siap diketik. */
  const [naming, setNaming] = useState<string | null>(null)
  const [query, setQuery] = useState("")

  // Baris yang baru dibuat tidak langsung lenyap karena belum cocok dengan
  // filter; begitu filternya diubah, aturan biasa berlaku lagi.
  const filterKey = JSON.stringify([
    view.id,
    view.filters,
    view.match,
    narrowing.map((n) => n.filter),
    query,
  ])
  const [fresh, setFresh] = useState({ filterKey, ids: new Set<string>() })
  if (fresh.filterKey !== filterKey) setFresh({ filterKey, ids: new Set() })

  const templates = useMemo(
    () =>
      pages.filter(
        (p) => p.parent === database.id && p.template && !p.trashedAt
      ),
    [pages, database.id]
  )
  const rows = useMemo(
    () => (readRow ? rowPages.map(readRow) : []),
    [rowPages, readRow]
  )
  const shown = useMemo(
    () =>
      searchRows(
        applyView(rows, narrowed, columns, fresh.ids, formulaTest, day),
        query,
        // Kolom induk dan bagian hanya mengulang nama baris lain.
        view.nest
          ? columns.filter(
              (c) => c.id !== view.nest && c.relation?.column !== view.nest
            )
          : columns,
        fresh.ids
      ),
    [rows, narrowed, columns, view.nest, fresh, query, formulaTest, day]
  )

  // Untuk induk dari baris yang cocok: semua baris, dengan urutan tampilannya.
  const unfiltered = useMemo(
    () =>
      view.nest
        ? applyView(
            rows,
            { ...narrowed, filters: [] },
            columns,
            fresh.ids,
            formulaTest,
            day
          )
        : shown,
    [view.nest, rows, shown, narrowed, columns, fresh, formulaTest, day]
  )

  const listed = useMemo(
    () => listedRows(shown, view, column),
    [shown, view, column]
  )
  useRowList(listId, listed)

  const order = columnOrder(views, view)
  const ordered = useMemo(
    () => orderedColumns(columns, order),
    [columns, order]
  )
  const visible = useMemo(
    () => visibleColumns(ordered, view.hidden),
    [ordered, view.hidden]
  )

  const paint = useMemo(
    () => painter(view, columns, formulaTest, day),
    [view, columns, formulaTest, day]
  )
  useNumbering(database.id, readRow && rows)

  const onNamed = useCallback(() => setNaming(null), [])
  const defaults = valuesFromFilters(narrowed, columns, false, day)
  const keepShown = (...ids: string[]) =>
    setFresh((current) => ({
      ...current,
      ids: new Set([...current.ids, ...ids]),
    }))
  const addRow = async (
    template?: Page,
    values: Values = {},
    position?: string
  ) => {
    if (adding) return
    if (!template && view.type === "table") {
      // Ketikan pertama tidak boleh hilang karena menunggu server.
      const id = startRow(database.id, { ...defaults, ...values }, position)
      keepShown(id)
      return setNaming(id)
    }
    const dated = view.type === "calendar" || view.type === "timeline"
    const extra = dated && column ? { [column.id]: today() } : {}
    setAdding(true)
    try {
      const id = template
        ? await createRowFromTemplate(database.id, template.id, {
            ...defaults,
            ...extra,
          })
        : (await createRow(database.id, { ...defaults, ...extra }))?.id
      if (!id) return
      if (template) rowCreated(id)
      keepShown(id)
      // Di luar tabel, nama dan kolomnya diisi di halaman barisnya.
      if (view.type !== "table") await openRow(id)
      else if (!template?.title) setNaming(id)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setAdding(false)
    }
  }
  const addCard = async (extra: Values, name: string) => {
    const { title, values } = namedValues(columns, name)
    const page = await createRow(
      database.id,
      { ...defaults, ...extra, ...values },
      title
    )
    if (page) keepShown(page.id)
    return page !== null
  }

  const filtered =
    query.trim() !== "" || activeFilters(narrowed, columns).length > 0
  const by = [...new Set(narrowing.map((n) => controlName(n.control)))]
  const count = filtered
    ? `${shown.length} of ${plural(rows.length, "row")}${by.length > 0 ? `, filtered by ${by.join(", ")}` : ""}`
    : plural(rows.length, "row")
  // Kaki tabelnya sudah menuliskan jumlah yang sama.
  const [firstColumn] = visible
  const counted =
    view.type === "table" &&
    (countInFooter(view, visible) ||
      (!filtered &&
        firstColumn &&
        view.calculations?.[firstColumn.id] === "count"))
  const sorted = view.sorts.length > 0
  const tabs = { database, active: view, onSelect: onSelectView }
  const single = heading !== undefined && views.length === 1
  // Selama tidak ada yang diatur, ikonnya baru muncul saat tabelnya disorot.
  const quiet = heading !== undefined && !filtered && !sorted
  const titled = Boolean(heading) && showsPart(view, "title")
  // Pencarian yang sedang berjalan harus tetap bisa dihapus.
  const searching = !isForm && (showsPart(view, "search") || query !== "")
  const lock = database.automations?.lock
  const creating = !isForm && lock !== "rows" && showsPart(view, "new")

  return (
    <RowListContext value={listId}>
      <OpenInContext value={openIn}>
        <LockContext value={lock}>
          <div inert={!editable} className={cn("group/table", className)}>
            {!bare && (
              <div
                className={cn(
                  "flex flex-wrap items-center gap-1 border-b pb-1.5",
                  single && !titled && "border-b-transparent"
                )}
              >
                {titled && (
                  <div
                    className={
                      single ? "min-w-20 flex-1" : "w-full min-w-0 pb-0.5"
                    }
                  >
                    {heading}
                  </div>
                )}
                {readRow && (
                  <>
                    {!single && <ViewTabs {...tabs} />}
                    <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
                      <div
                        className={cn(
                          "flex flex-wrap items-center justify-end gap-0.5",
                          quiet &&
                            "opacity-0 group-focus-within/table:opacity-100 group-hover/table:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100"
                        )}
                      >
                        {single && <SingleView {...tabs} />}
                        {searching && (
                          <SearchControl query={query} onChange={setQuery} />
                        )}
                        <OptionsMenu
                          key={view.id}
                          database={database}
                          view={view}
                          columns={columns}
                          ordered={ordered}
                          rows={shown}
                          title={
                            pages.find((p) => p.id === database.id)?.title ?? ""
                          }
                          templates={templates}
                          embedded={heading !== undefined}
                        />
                        {heading !== undefined && (
                          <Link
                            to="/p/$pageId"
                            params={{ pageId: database.id }}
                            draggable={false}
                            aria-label="Open as full page"
                            data-tip="Open as full page"
                            className={buttonVariants({
                              variant: "ghost",
                              size: "icon-sm",
                            })}
                            // Tampilan yang sedang dilihat ikut terbuka di sana.
                            onClick={() =>
                              localStorage.setItem(
                                lastViewKey(database.id),
                                view.id
                              )
                            }
                          >
                            <Maximize2Icon />
                          </Link>
                        )}
                      </div>
                      {creating && (
                        <div className="flex">
                          <Button
                            size="sm"
                            disabled={adding}
                            // Fokus yang lepas direbut menu sel yang sedang menutup.
                            focusableWhenDisabled
                            className="max-sm:w-9 max-sm:px-0 data-disabled:opacity-50"
                            title="Add row"
                            onClick={() => void addRow()}
                          >
                            <PlusIcon />
                            {/* Di ponsel cukup ikonnya. */}
                            <span className="max-sm:sr-only">New</span>
                          </Button>
                          <RowTemplates
                            database={database}
                            templates={templates}
                            disabled={adding}
                            onUse={(template) => void addRow(template)}
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            <div
              // Yang baru dimuat dan yang baru dipilih memudar masuk.
              key={readRow ? drawing : "waiting"}
              className={arrival ?? (first === null ? "arrive" : undefined)}
            >
              {!bare && readRow && !isForm && showsPart(view, "chips") && (
                <ViewChips
                  key={`chips-${view.id}`}
                  databaseId={database.id}
                  view={view}
                  columns={dataColumns(columns)}
                  locked={lock !== undefined}
                />
              )}
              {!readRow ? (
                error ? (
                  <div className="flex flex-col items-start gap-3 py-3 text-sm">
                    <p>Couldn’t load the table. {errorMessage(error)}</p>
                    <Button variant="outline" onClick={retry}>
                      Try again
                    </Button>
                  </div>
                ) : (
                  <Skeleton className="mt-2 h-24 w-full" />
                )
              ) : view.type === "table" ? (
                <TableView
                  key={view.id}
                  databaseId={database.id}
                  pages={pages}
                  view={view}
                  columns={visible}
                  allColumns={ordered}
                  rows={shown}
                  unfiltered={unfiltered}
                  count={bare ? undefined : count}
                  paint={paint}
                  selectable={!bare && lock !== "rows"}
                  naming={naming}
                  onNamed={onNamed}
                  adding={adding}
                  onAdd={(values, position) =>
                    void addRow(undefined, values, position)
                  }
                  onCreate={async (added) => {
                    const ids = await createRows(
                      database.id,
                      added.map(({ title, values }) => ({
                        title,
                        values: { ...defaults, ...values },
                      }))
                    )
                    keepShown(...ids)
                    return ids
                  }}
                />
              ) : view.type === "list" || view.type === "gallery" ? (
                <ListView
                  key={view.id}
                  tiles={view.type === "gallery"}
                  cards={view.cards}
                  size={view.type === "gallery" ? loadLimit(view) : undefined}
                  kept={fresh.ids}
                  allColumns={columns}
                  pages={pages}
                  columns={visible}
                  rows={shown}
                  sorted={sorted || lock === "rows"}
                  paint={paint}
                  onAdd={
                    bare || lock === "rows" || !showsPart(view, "newRow")
                      ? undefined
                      : () => void addRow()
                  }
                />
              ) : isForm ? (
                <FormView
                  key={view.id}
                  databaseId={database.id}
                  view={view}
                  columns={ordered}
                />
              ) : view.type === "chart" ? (
                <ChartView
                  key={view.id}
                  databaseId={database.id}
                  view={view}
                  columns={columns}
                  rows={shown}
                  quiet={bare}
                />
              ) : view.type === "pivot" ? (
                <PivotView
                  key={view.id}
                  databaseId={database.id}
                  view={view}
                  columns={columns}
                  rows={shown}
                  quiet={bare}
                />
              ) : !column ? (
                <div className="flex flex-col items-start gap-3 py-6 text-sm">
                  <p>
                    {view.type === "board"
                      ? "A board view needs a select column to group cards by."
                      : `${viewTypes[view.type].label} view needs a date column.`}
                  </p>
                  {!lock && (
                    <Button
                      variant="outline"
                      onClick={() => addMissingColumn(database, view)}
                    >
                      <PlusIcon /> Add the column
                    </Button>
                  )}
                </div>
              ) : view.type === "timeline" ? (
                <TimelineView
                  key={view.id}
                  databaseId={database.id}
                  view={view}
                  column={column}
                  color={colorColumn(view, columns)}
                  dependency={dependencyColumn(view, columns)}
                  rows={shown}
                  onAdd={addCard}
                />
              ) : view.type === "calendar" ? (
                <CalendarView
                  key={view.id}
                  databaseId={database.id}
                  viewId={view.id}
                  column={column}
                  rows={shown}
                  onAdd={addCard}
                />
              ) : (
                <BoardView
                  key={view.id}
                  databaseId={database.id}
                  pages={pages}
                  view={view}
                  column={column}
                  columns={visible}
                  rows={shown}
                  sorted={sorted}
                  paint={paint}
                  summed={summedColumns(database, view, columns)}
                  onAdd={addCard}
                />
              )}
              {!bare && readRow && !isForm && !counted && (
                <p className="py-2 text-xs text-muted-foreground">{count}</p>
              )}
            </div>
          </div>
        </LockContext>
      </OpenInContext>
    </RowListContext>
  )
}
