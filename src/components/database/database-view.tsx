import { useMemo, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { PlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/baseforge"
import { today } from "@/lib/calendar"
import { createRow, useRowValues, type Database } from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import {
  activeFilters,
  applyView,
  valuesFromFilters,
  viewColumn,
  type Values,
} from "@/lib/table"
import { BoardView } from "./board-view"
import { CalendarView } from "./calendar-view"
import { TableView } from "./table-view"
import { FilterControl, SortControl } from "./view-controls"
import { ViewTabs, addMissingColumn } from "./view-tabs"

const EMPTY: Values = {}

/** Tabel sebagai halamannya sendiri. Tampilan terakhir diingat di perangkat. */
export function DatabasePage(
  props: Pick<DatabaseViewProps, "database" | "pages" | "editable">
) {
  const key = `wekanzspace_view:${props.database.id}`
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
}

export function DatabaseView({
  database,
  pages,
  editable,
  viewId,
  onSelectView,
  className,
}: DatabaseViewProps) {
  const { columns, views } = database
  const view = views.find((v) => v.id === viewId) ?? views[0]
  const column = viewColumn(view, columns)
  const values = useRowValues(database.id)
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)

  // Baris yang baru dibuat tidak langsung lenyap karena belum cocok dengan
  // filter; begitu filternya diubah, aturan biasa berlaku lagi.
  const filterKey = view.id + JSON.stringify(view.filters)
  const [fresh, setFresh] = useState({ filterKey, ids: new Set<string>() })
  if (fresh.filterKey !== filterKey) setFresh({ filterKey, ids: new Set() })

  const rows = useMemo(
    () =>
      pages
        .filter((p) => p.parent === database.id && !p.trashedAt)
        .map((page) => ({
          page,
          values: values.data?.[page.id]?.value ?? EMPTY,
        })),
    [pages, database.id, values.data]
  )
  const shown = useMemo(
    () => applyView(rows, view, columns, fresh.ids),
    [rows, view, columns, fresh]
  )

  if (!values.data) {
    return (
      <div className={className}>
        {values.isError ? (
          <div className="flex flex-col items-start gap-3 text-sm">
            <p>Isi tabel gagal dimuat. {errorMessage(values.error)}</p>
            <Button variant="outline" onClick={() => void values.refetch()}>
              Coba lagi
            </Button>
          </div>
        ) : (
          <Skeleton className="h-24 w-full" />
        )}
      </div>
    )
  }

  const add = async (extra: Values = {}, title = "") => {
    const page = await createRow(
      database.id,
      { ...valuesFromFilters(view, columns), ...extra },
      title
    )
    if (!page) return null
    setFresh((current) => ({
      ...current,
      ids: new Set([...current.ids, page.id]),
    }))
    return page
  }
  const addRow = async () => {
    setAdding(true)
    const page = await add(
      view.type === "calendar" && column ? { [column.id]: today() } : {}
    )
    setAdding(false)
    // Di luar tabel, nama dan kolomnya diisi di halaman barisnya.
    if (page && view.type !== "table") {
      void navigate({ to: "/p/$pageId", params: { pageId: page.id } })
    }
  }
  const addCard = async (extra: Values, title: string) =>
    (await add(extra, title)) !== null

  const filtered = activeFilters(view, columns).length > 0

  return (
    <div inert={!editable} className={className}>
      <div className="flex flex-wrap items-center justify-end gap-1 border-b pb-1.5">
        <ViewTabs database={database} active={view} onSelect={onSelectView} />
        <FilterControl databaseId={database.id} view={view} columns={columns} />
        <SortControl databaseId={database.id} view={view} columns={columns} />
        <Button size="sm" disabled={adding} onClick={() => void addRow()}>
          <PlusIcon /> Baris baru
        </Button>
      </div>
      {view.type === "table" ? (
        <TableView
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
              ? "Kanban membutuhkan kolom pilihan untuk mengelompokkan kartu."
              : "Kalender membutuhkan kolom tanggal."}
          </p>
          <Button
            variant="outline"
            onClick={() => addMissingColumn(database, view)}
          >
            <PlusIcon /> Tambah kolomnya
          </Button>
        </div>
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
          columns={columns}
          rows={shown}
          sorted={view.sorts.length > 0}
          onAdd={addCard}
        />
      )}
      <p className="py-2 text-xs text-muted-foreground">
        {filtered
          ? `${shown.length} dari ${rows.length} baris`
          : `${rows.length} baris`}
      </p>
    </div>
  )
}
