import { useCallback, useMemo, useState } from "react"
import { Link } from "@tanstack/react-router"
import { Maximize2Icon, PlusIcon } from "lucide-react"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/baseforge"
import { today } from "@/lib/calendar"
import {
  createRow,
  createRows,
  startRow,
  useNumbering,
  useTable,
  type Database,
} from "@/lib/databases"
import { dependencyColumn } from "@/lib/dependencies"
import { painter } from "@/lib/groups"
import type { Page } from "@/lib/page-tree"
import { useOpenRow } from "@/lib/row-panel"
import { createRowFromTemplate } from "@/lib/templates"
import {
  activeFilters,
  applyView,
  colorColumn,
  dataColumns,
  searchRows,
  showsColumns,
  valuesFromFilters,
  viewColumn,
  visibleColumns,
  columnOrder,
  orderedColumns,
  type Values,
} from "@/lib/table"
import { cn, plural } from "@/lib/utils"
import { BoardView } from "./board-view"
import { CalendarView } from "./calendar-view"
import { ChartView } from "./chart-view"
import { FormControl, FormView } from "./form-view"
import { PivotView } from "./pivot-view"
import { ListView } from "./list-view"
import { RowTemplates } from "./row-templates"
import { RulesControl } from "./rules-dialog"
import { TableView } from "./table-view"
import { TimelineView } from "./timeline-view"
import {
  ColorControl,
  ColumnsControl,
  DependencyControl,
  FilterControl,
  LayoutControl,
  SearchControl,
  SortControl,
} from "./view-controls"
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
  /** Judul tabel di tengah tulisan. Toolbarnya lebih ringkas di sana. */
  heading?: React.ReactNode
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
  const isForm = view.type === "form"
  const openRow = useOpenRow()
  const [adding, setAdding] = useState(false)
  /** Baris baru yang namanya langsung siap diketik. */
  const [naming, setNaming] = useState<string | null>(null)
  const [query, setQuery] = useState("")

  // Baris yang baru dibuat tidak langsung lenyap karena belum cocok dengan
  // filter; begitu filternya diubah, aturan biasa berlaku lagi.
  const filterKey = JSON.stringify([view.id, view.filters, view.match, query])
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
        applyView(rows, view, columns, fresh.ids, formulaTest),
        query,
        columns,
        fresh.ids
      ),
    [rows, view, columns, fresh, query, formulaTest]
  )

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
    () => painter(view, columns, formulaTest),
    [view, columns, formulaTest]
  )
  useNumbering(database.id, readRow && rows)

  const onNamed = useCallback(() => setNaming(null), [])
  const defaults = valuesFromFilters(view, columns)
  const keepShown = (...ids: string[]) =>
    setFresh((current) => ({
      ...current,
      ids: new Set([...current.ids, ...ids]),
    }))
  const addRow = async (template?: Page, values: Values = {}) => {
    if (adding) return
    if (!template && view.type === "table") {
      // Ketikan pertama tidak boleh hilang karena menunggu server.
      const id = startRow(database.id, { ...defaults, ...values })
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
  const addCard = async (extra: Values, title: string) => {
    const page = await createRow(database.id, { ...defaults, ...extra }, title)
    if (page) keepShown(page.id)
    return page !== null
  }

  const filtered =
    query.trim() !== "" || activeFilters(view, columns).length > 0
  const sorted = view.sorts.length > 0
  const tabs = { database, active: view, onSelect: onSelectView }
  const single = heading !== undefined && views.length === 1
  // Selama tidak ada yang diatur, ikonnya baru muncul saat tabelnya disorot.
  const quiet =
    heading !== undefined &&
    !filtered &&
    !sorted &&
    !view.filters.length &&
    !view.hidden?.length &&
    !view.colors?.length

  return (
    <div inert={!editable} className={cn("group/table", className)}>
      {!bare && (
        <div className="flex flex-wrap items-center gap-1 border-b pb-1.5">
          {heading !== undefined && (
            <div
              className={single ? "min-w-20 flex-1" : "w-full min-w-0 pb-0.5"}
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
                  {isForm ? (
                    <FormControl
                      databaseId={database.id}
                      view={view}
                      columns={ordered}
                    />
                  ) : (
                    <>
                      <SearchControl query={query} onChange={setQuery} />
                      <FilterControl
                        databaseId={database.id}
                        view={view}
                        columns={dataColumns(columns)}
                      />
                      <SortControl
                        databaseId={database.id}
                        view={view}
                        columns={dataColumns(columns)}
                      />
                    </>
                  )}
                  {showsColumns(view) && (
                    <ColumnsControl
                      databaseId={database.id}
                      view={view}
                      columns={ordered}
                    />
                  )}
                  {showsColumns(view) && (
                    <ColorControl
                      databaseId={database.id}
                      view={view}
                      columns={columns}
                    />
                  )}
                  {view.type === "table" && (
                    <LayoutControl
                      databaseId={database.id}
                      view={view}
                      columns={columns}
                    />
                  )}
                  {view.type === "timeline" && column && (
                    <DependencyControl
                      databaseId={database.id}
                      view={view}
                      columns={columns}
                    />
                  )}
                  <RulesControl database={database} />
                  {heading !== undefined && (
                    <Link
                      to="/p/$pageId"
                      params={{ pageId: database.id }}
                      draggable={false}
                      aria-label="Open as full page"
                      title="Open as full page"
                      className={buttonVariants({
                        variant: "ghost",
                        size: "icon-sm",
                      })}
                      // Tampilan yang sedang dilihat ikut terbuka di sana.
                      onClick={() =>
                        localStorage.setItem(lastViewKey(database.id), view.id)
                      }
                    >
                      <Maximize2Icon />
                    </Link>
                  )}
                </div>
                {!isForm && (
                  <div className="flex">
                    <Button
                      size="sm"
                      disabled={adding}
                      // Fokus yang lepas direbut menu sel yang sedang menutup.
                      focusableWhenDisabled
                      className="data-disabled:opacity-50"
                      title="Add row"
                      onClick={() => void addRow()}
                    >
                      <PlusIcon /> New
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
          paint={paint}
          selectable={!bare}
          naming={naming}
          onNamed={onNamed}
          adding={adding}
          onAdd={(values) => void addRow(undefined, values)}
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
          pages={pages}
          columns={visible}
          rows={shown}
          sorted={sorted}
          paint={paint}
          onAdd={bare ? undefined : () => void addRow()}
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
        />
      ) : view.type === "pivot" ? (
        <PivotView
          key={view.id}
          databaseId={database.id}
          view={view}
          columns={columns}
          rows={shown}
        />
      ) : !column ? (
        <div className="flex flex-col items-start gap-3 py-6 text-sm">
          <p>
            {view.type === "board"
              ? "A board view needs a select column to group cards by."
              : `${viewTypes[view.type].label} view needs a date column.`}
          </p>
          <Button
            variant="outline"
            onClick={() => addMissingColumn(database, view)}
          >
            <PlusIcon /> Add the column
          </Button>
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
          column={column}
          columns={visible}
          rows={shown}
          sorted={sorted}
          paint={paint}
          onAdd={addCard}
        />
      )}
      {!bare && readRow && !isForm && (
        <p className="py-2 text-xs text-muted-foreground">
          {filtered
            ? `${shown.length} of ${plural(rows.length, "row")}`
            : `${plural(rows.length, "row")}`}
        </p>
      )}
    </div>
  )
}
