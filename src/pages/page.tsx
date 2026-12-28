import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Link, Navigate, useParams } from "@tanstack/react-router"
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ChevronsRightIcon,
  EllipsisIcon,
  HistoryIcon,
  StarIcon,
  LockIcon,
  Maximize2Icon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { Backlinks } from "@/components/backlinks"
import { PageActions } from "@/components/page-actions"
import { setFavorite, useFavorites } from "@/lib/favorites"
import { PageEmoji } from "@/components/page-icon"
import type { EditorHandle } from "@/components/page-editor"
import { PageCover, PageLook } from "@/components/page-look"
import { PageViewMenu } from "@/components/page-view-menu"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { DatabasePage } from "@/components/database/database-view"
import { RowProperties } from "@/components/database/row-properties"
import { useUndoKeys } from "@/components/undo-keys"
import { AutoSaver, type SaveStatus } from "@/lib/auto-saver"
import { setCell, useDatabases, useTable } from "@/lib/databases"
import { trackSaver } from "@/lib/documents"
import { deferred } from "@/lib/deferred"
import { useEditStatus } from "@/lib/edits"
import { useSyncedStatus } from "@/lib/synced"
import { layoutOf, lockOf } from "@/lib/page-layout"
import {
  restorePage,
  trashPage,
  saveTitle,
  typeTitle,
  updatePage,
  usePages,
} from "@/lib/pages"
import { ancestors, isInTrash, nameOf, type Page } from "@/lib/page-tree"
import {
  CurrentPageContext,
  useCloseRow,
  useNeighbors,
  usePeek,
  useSwitchRow,
} from "@/lib/row-panel"
import { getValue, headingColumn, type Column } from "@/lib/table"
import { cn } from "@/lib/utils"

const PageEditor = deferred(() =>
  import("@/components/page-editor").then((m) => m.default)
)
const LAST_PAGE_KEY = "ws-last-page"
const TITLE_CLASS =
  "mb-4 field-sizing-content w-full resize-none overflow-hidden bg-transparent px-5 text-3xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/40 sm:px-14 sm:text-4xl"
const WIDTHS = { wide: "max-w-6xl", full: "" }

export function PageRoute() {
  const { pageId } = useParams({ from: "/app/p/$pageId" })
  useUndoKeys(pageId)
  const pages = usePages().data ?? []
  const page = pages.find((p) => p.id === pageId)
  if (!page) {
    return (
      <Centered>
        <p>This page wasn’t found.</p>
        <Link to="/" className="underline underline-offset-4">
          Back
        </Link>
      </Centered>
    )
  }
  return <PageView key={page.id} page={page} pages={pages} />
}

export function HomePage() {
  const pages = usePages().data ?? []
  const active = pages.filter((p) => !isInTrash(pages, p.id))
  const target =
    active.find((p) => p.id === localStorage.getItem(LAST_PAGE_KEY)) ??
    active.toSorted((a, b) => b.updated.localeCompare(a.updated))[0]
  if (target) {
    return <Navigate to="/p/$pageId" params={{ pageId: target.id }} replace />
  }
  return (
    <Centered>
      <p className="font-medium">No pages yet</p>
      <p className="text-muted-foreground">
        Choose “New page” in the sidebar to start writing.
      </p>
    </Centered>
  )
}

/**
 * Baris yang dibuka dari sebuah tabel. Di samping, ia melayang di atas halaman
 * tabelnya, yang lebarnya tidak berubah dan bagian yang terlihat tetap bisa
 * dipakai. Di tengah, halaman di belakangnya menunggu sampai ditutup.
 */
export function RowPanel() {
  const peek = usePeek()
  const { drawn, leaving, done } = useLeaving(peek)
  const close = useCloseRow()
  const panel = useRef<HTMLElement>(null)
  const shown = peek !== null
  const centered = peek?.centered ? peek.page.id : null

  // Halaman di belakangnya tidak bisa dipakai, jadi fokusnya pindah ke sini.
  useEffect(() => {
    if (centered && !panel.current?.contains(document.activeElement))
      panel.current?.focus()
  }, [centered])

  useEffect(() => {
    if (!shown) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      // Di dalam tulisan, Escape milik editor dan menunya.
      const { target } = event
      if (target instanceof HTMLElement && target.isContentEditable) return
      void close()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [shown, close])

  if (!drawn) return null
  const { page, pages } = drawn
  const move = leaving ? "out" : "in"
  return (
    <>
      {drawn.centered && (
        <div
          data-testid="peek-backdrop"
          data-move={move}
          inert={leaving}
          className="panel-backdrop fixed inset-0 z-40 bg-black/40"
          onClick={() => void close()}
        />
      )}
      <aside
        ref={panel}
        aria-label="Opened row"
        role={drawn.centered ? "dialog" : undefined}
        aria-modal={drawn.centered ? true : undefined}
        tabIndex={drawn.centered ? -1 : undefined}
        data-move={move}
        inert={leaving}
        onAnimationEnd={({ target, currentTarget }) => {
          if (leaving && target === currentTarget) done()
        }}
        className={cn(
          "fixed overflow-y-auto overscroll-contain bg-background shadow-2xl outline-none",
          drawn.centered
            ? "panel-center inset-0 z-40 mx-auto lg:inset-y-12 lg:w-[calc(100%-6rem)] lg:max-w-4xl lg:border"
            : "panel-side inset-y-0 right-0 z-20 w-full border-l lg:w-[45%] lg:max-w-3xl"
        )}
      >
        <PageView
          key={page.id}
          page={page}
          pages={pages}
          centered={drawn.centered}
          onClose={() => void close()}
        />
      </aside>
    </>
  )
}

/**
 * Panel yang baru ditutup tetap digambar sampai selesai meluncur keluar. Bila
 * halamannya ikut berganti, misalnya barisnya dibuka sebagai halaman penuh, ia
 * langsung lenyap: isinya tidak boleh terbuka di dua tempat.
 */
function useLeaving(peek: ReturnType<typeof usePeek>) {
  // Bukan dari `useLocation`, yang sudah berganti sebelum panelnya lepas.
  const { pageId } = useParams({ strict: false })
  const pages = usePages().data ?? []
  const [last, setLast] = useState<{
    id: string
    centered: boolean
    pageId: string | undefined
  } | null>(null)
  if (peek) {
    const { page, centered } = peek
    if (
      last?.id !== page.id ||
      last.centered !== centered ||
      last.pageId !== pageId
    ) {
      setLast({ id: page.id, centered, pageId })
    }
    return { drawn: peek, leaving: false, done: () => {} }
  }
  const page =
    last !== null &&
    last.pageId === pageId &&
    pages.find((p) => p.id === last.id)
  if (!last || !page || isInTrash(pages, page.id)) {
    if (last) setLast(null)
    return { drawn: null, leaving: false, done: () => {} }
  }
  return {
    drawn: { page, pages, centered: last.centered },
    leaving: true,
    done: () => setLast(null),
  }
}

/** Pindah ke baris di atas atau di bawahnya, tanpa menutup panelnya. */
function RowSteps({ id }: { id: string }) {
  const { previous, next } = useNeighbors(id)
  const open = useSwitchRow()
  if (!previous && !next) return null
  return (
    <>
      {[
        { label: "Previous row", icon: <ChevronUpIcon />, row: previous },
        { label: "Next row", icon: <ChevronDownIcon />, row: next },
      ].map(({ label, icon, row }) => (
        <Button
          key={label}
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          title={label}
          disabled={!row}
          // Fokusnya tidak hilang di baris yang paling ujung.
          focusableWhenDisabled
          className="data-disabled:opacity-50"
          onClick={() => row && open(row)}
        >
          {icon}
        </Button>
      ))}
    </>
  )
}

const Centered = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm">
    {children}
  </div>
)

function PageView({
  page,
  pages,
  centered = false,
  onClose,
}: {
  page: Page
  pages: Page[]
  centered?: boolean
  /** Hanya di panel samping. */
  onClose?: () => void
}) {
  const isPanel = onClose !== undefined
  const trashed = isInTrash(pages, page.id)
  const layout = layoutOf(page)
  const databases = useDatabases().data ?? []
  const database = databases.find((d) => d.id === page.id)
  const table = databases.find((d) => d.id === page.parent)
  // Baris ikut kunci tabelnya; tombol di kolomnya tetap bisa ditekan.
  /** Kolom yang isinya tampil sebagai judul baris ini. */
  const heading = table && headingColumn(page, table)
  const rowLocked = table?.automations?.lock === "rows"
  const lock = lockOf(page)
  /** Yang dipakai, bukan ditulis: kontrol, tombol, dan isi tabel. */
  const open = !trashed && lock !== "all"
  const usable = open && !rowLocked
  const editable = usable && !lock
  /** Judul, ikon, dan sampul. */
  const headEditable = editable && !database?.automations?.lock
  const editStatus = useEditStatus()
  const syncedStatus = useSyncedStatus()
  const editor = useRef<EditorHandle>(null)
  const article = useRef<HTMLElement>(null)
  const [count, setCount] = useState<ReturnType<EditorHandle["count"]>>()
  /** Animasi masuk hanya sekali; yang dimuat belakangan tidak mengulangnya. */
  const [entered, setEntered] = useState(false)
  const [contentStatus, setContentStatus] = useState<SaveStatus>("saved")
  const [historyOpen, setHistoryOpen] = useState(false)
  const [title, setTitle] = useState(page.title ?? "")
  const [titleSaver] = useState(() =>
    trackSaver(
      new AutoSaver<string>({
        version: "",
        save: (value) => saveTitle(page.id, value),
      })
    )
  )
  const titleStatus = useSyncExternalStore(
    titleSaver.subscribe,
    titleSaver.getStatus
  )
  useEffect(() => () => void titleSaver.flush(), [titleSaver])

  // Judul yang diganti di tab lain ikut diperbarui, kecuali sedang diketik.
  const [seenTitle, setSeenTitle] = useState(page.title)
  if (seenTitle !== page.title) {
    setSeenTitle(page.title)
    if (titleStatus === "saved") setTitle(page.title ?? "")
  }

  const name = heading ? nameOf(page) : title || "Untitled"

  useEffect(() => {
    if (!isPanel) localStorage.setItem(LAST_PAGE_KEY, page.id)
  }, [page.id, isPanel])
  useEffect(() => {
    if (isPanel) return
    document.title = `${name} · WekanzSpace`
    return () => {
      document.title = "WekanzSpace"
    }
  }, [name, isPanel])

  const path = ancestors(pages, page.id).slice(1).reverse()

  return (
    <CurrentPageContext value={page.id}>
      <header
        className={cn(
          // Di atas gagang blok, yang ikut bergulir bersama tulisannya.
          "sticky top-0 z-30 flex h-11 items-center gap-1.5 bg-background px-4 text-sm text-muted-foreground transition-[padding] duration-200 group-data-[sidebar=closed]/main:pl-12 motion-reduce:transition-none",
          isPanel && "px-2"
        )}
      >
        {isPanel ? (
          <div className="flex flex-1 items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Close panel"
              title="Close"
              onClick={onClose}
            >
              {centered ? <XIcon /> : <ChevronsRightIcon />}
            </Button>
            <Link
              to="/p/$pageId"
              params={{ pageId: page.id }}
              aria-label="Open as full page"
              data-tip="Open as full page"
              className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            >
              <Maximize2Icon />
            </Link>
            <RowSteps id={page.id} />
            {page.template && (
              <span className="bg-muted px-1.5 py-0.5">Template</span>
            )}
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {path.map((parent, index) => (
              <span
                key={parent.id}
                className={cn(
                  "flex min-w-0 items-center gap-1.5",
                  // Di ponsel cukup induknya; yang lebih atas ada di sana.
                  index < path.length - 1 && "max-sm:hidden"
                )}
              >
                <Link
                  to="/p/$pageId"
                  params={{ pageId: parent.id }}
                  className="flex min-w-0 items-center gap-1 hover:text-foreground pointer-coarse:h-10"
                >
                  <PageEmoji page={parent} />
                  <span className="truncate">{nameOf(parent)}</span>
                </Link>
                <span>/</span>
              </span>
            ))}
            <PageEmoji page={page} />
            <span className="truncate text-foreground">{name}</span>
            {page.template && (
              <span className="shrink-0 bg-muted px-1.5 py-0.5">Template</span>
            )}
          </div>
        )}
        {page.locked && !trashed && (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Unlock page"
            title="Unlock page"
            onClick={() => void updatePage(page.id, { locked: false })}
          >
            <LockIcon /> {lock === "text" ? "Text locked" : "Locked"}
          </Button>
        )}
        {rowLocked && !page.locked && !trashed && (
          <span
            data-tip="This row’s table is locked. Unlock it from Options in the table."
            className="flex items-center gap-1.5 px-2 text-sm"
          >
            <LockIcon className="size-3.5" /> Table locked
          </span>
        )}
        <SaveIndicator
          statuses={[contentStatus, titleStatus, editStatus, syncedStatus]}
        />
        {!trashed && <FavoriteButton id={page.id} />}
        {!trashed && !database && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Page history"
            title="Page history"
            onClick={() => setHistoryOpen(true)}
          >
            <HistoryIcon />
          </Button>
        )}
        {!trashed && (
          <DropdownMenu
            onOpenChange={(open) => open && setCount(editor.current?.count())}
          >
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" />}
              aria-label="Page menu"
              title="Page menu"
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <PageActions page={page} />
              {!database && <PageViewMenu page={page} />}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={rowLocked || Boolean(page.locked)}
                onClick={() => void trashPage(page.id)}
              >
                <Trash2Icon />
                Move to Trash
              </DropdownMenuItem>
              {!database && (
                <>
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1.5 text-xs text-muted-foreground tabular-nums">
                    <p>{describeCount(count)}</p>
                    {count?.selected && (
                      <p>Selected: {describeCount(count.selected)}</p>
                    )}
                  </div>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>
      {trashed && (
        <div className="flex items-center justify-center gap-3 bg-muted p-2 text-sm">
          This page is in the Trash.
          {page.trashedAt ? (
            <Button
              size="xs"
              variant="outline"
              onClick={() => void restorePage(page)}
            >
              Restore
            </Button>
          ) : (
            <Link to="/trash" className="underline underline-offset-4">
              Open Trash
            </Link>
          )}
        </div>
      )}
      {/* Kerangka tulisan menempati ruang di samping artikelnya. Sampulnya ikut
          di sini, supaya ikon yang menjorok ke sana tidak menutupi tombolnya. */}
      <div
        className={cn(
          "relative",
          editable && "min-h-[calc(100%-2.75rem)]",
          !isPanel && !entered && "page-enter"
        )}
        onAnimationEnd={({ target, currentTarget, animationName }) => {
          if (target === currentTarget && animationName === "page-enter")
            setEntered(true)
        }}
        // Klik di ruang kosong bawah tulisan melanjutkan menulis di sana.
        onMouseDown={(event) => {
          const { target, currentTarget, button, clientY } = event
          const blank = target === currentTarget || target === article.current
          if (!editable || button !== 0 || !blank) return
          if (editor.current?.focusBelow(clientY)) event.preventDefault()
        }}
      >
        <PageCover page={page} editable={headEditable} />
        <article
          ref={article}
          data-font={database ? undefined : layout.font}
          data-small={(!database && layout.small) || undefined}
          className={cn(
            "page-font mx-auto w-full pb-40",
            !database && (layout.width ? WIDTHS[layout.width] : "max-w-4xl")
          )}
        >
          <div className={cn("group/head", !page.cover && "pt-3 sm:pt-8")}>
            <PageLook page={page} editable={headEditable} />
            {heading && table ? (
              <RowHeading
                databaseId={table.id}
                page={page}
                column={heading}
                editable={headEditable}
                onDone={() => editor.current?.focus()}
              />
            ) : (
              <textarea
                aria-label="Page title"
                placeholder="Untitled"
                rows={1}
                maxLength={500}
                readOnly={!headEditable}
                autoFocus={!page.title && headEditable}
                value={title}
                onChange={(event) => {
                  const value = event.target.value.replace(/\n/g, " ")
                  setTitle(value)
                  setSeenTitle(value)
                  typeTitle(page.id, value)
                  titleSaver.change(value)
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing)
                    return
                  event.preventDefault()
                  editor.current?.focus()
                }}
                // Selnya di tabel sebelah bisa segera diubah, jadi jangan menunggu.
                onBlur={() => void titleSaver.flush()}
                className={TITLE_CLASS}
              />
            )}
          </div>
          {table && (
            <RowProperties database={table} page={page} editable={open} />
          )}
          {database ? (
            <DatabasePage database={database} pages={pages} editable={usable} />
          ) : (
            <PageEditor
              page={page}
              editable={editable}
              usable={usable}
              isPanel={isPanel}
              editorRef={editor}
              onStatus={setContentStatus}
              historyOpen={historyOpen}
              onHistoryOpenChange={setHistoryOpen}
            />
          )}
          <Backlinks pageId={page.id} pages={pages} />
        </article>
      </div>
    </CurrentPageContext>
  )
}

/**
 * Judul baris yang diambil dari kolom lain. Tulisan biasa diubah di sini;
 * kolom jenis lain diubah di antara kolom-kolomnya.
 */
function RowHeading({
  databaseId,
  page,
  column,
  editable,
  onDone,
}: {
  databaseId: string
  page: Page
  column: Column
  editable: boolean
  onDone: () => void
}) {
  const { readRow } = useTable(databaseId)
  const [draft, setDraft] = useState<string | null>(null)
  if (!readRow) return null
  const typed = column.type === "text"
  const value = typed
    ? String(getValue(readRow(page), column) ?? "")
    : (page.shown ?? "")
  return (
    <textarea
      aria-label="Page title"
      placeholder={column.name || "Untitled"}
      rows={1}
      maxLength={5000}
      readOnly={!typed || !editable}
      data-tip={typed ? undefined : `From the “${column.name}” column`}
      autoFocus={typed && editable && !value}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        // Escape menutup panelnya; yang diketik tetap disimpan.
        if (event.key === "Escape") event.currentTarget.blur()
        if (event.key !== "Enter") return
        event.preventDefault()
        event.currentTarget.blur()
        onDone()
      }}
      onBlur={() => {
        if (draft === null) return
        setDraft(null)
        const next = draft.trim() || null
        if (next !== (value || null)) {
          setCell(databaseId, page.id, column, next)
        }
      }}
      className={TITLE_CLASS}
    />
  )
}

const describeCount = ({ words, characters } = { words: 0, characters: 0 }) =>
  `${words.toLocaleString("en-US")} words · ${characters.toLocaleString("en-US")} characters`

function FavoriteButton({ id }: { id: string }) {
  const favorite = useFavorites().includes(id)
  const label = favorite ? "Remove from Favorites" : "Add to Favorites"
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={() => void setFavorite(id, !favorite)}
    >
      <StarIcon className={cn(favorite && "fill-current text-foreground")} />
    </Button>
  )
}

const labels: [SaveStatus, string][] = [
  ["conflict", "Conflict"],
  ["error", "Not saved, retrying…"],
  ["saving", "Saving…"],
  ["dirty", "Saving…"],
  ["saved", "Saved"],
]

function SaveIndicator({ statuses }: { statuses: SaveStatus[] }) {
  const [status, label] = labels.find(([s]) => statuses.includes(s))!
  return (
    <span
      role="status"
      className={
        status === "error" || status === "conflict"
          ? "shrink-0 text-destructive"
          : "shrink-0"
      }
    >
      {label}
    </span>
  )
}
