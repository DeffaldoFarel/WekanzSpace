import {
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { Link, Navigate, useParams } from "@tanstack/react-router"
import { EllipsisIcon, HistoryIcon } from "lucide-react"
import { Backlinks } from "@/components/backlinks"
import { PageActions } from "@/components/page-actions"
import { PageEmoji } from "@/components/page-icon"
import { PageCover, PageLook } from "@/components/page-look"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { DatabasePage } from "@/components/database/database-view"
import { RowProperties } from "@/components/database/row-properties"
import { AutoSaver, type SaveStatus } from "@/lib/auto-saver"
import { useDatabases } from "@/lib/databases"
import { trackSaver } from "@/lib/documents"
import { useEditStatus } from "@/lib/edits"
import { restorePage, saveTitle, typeTitle, usePages } from "@/lib/pages"
import { ancestors, isInTrash, type Page } from "@/lib/page-tree"
import { cn } from "@/lib/utils"

const PageEditor = lazy(() => import("@/components/page-editor"))
const LAST_PAGE_KEY = "ws-last-page"

export function PageRoute() {
  const { pageId } = useParams({ from: "/app/p/$pageId" })
  const pages = usePages().data ?? []
  const page = pages.find((p) => p.id === pageId)
  if (!page) {
    return (
      <Centered>
        <p>Halaman ini tidak ditemukan.</p>
        <Link to="/" className="underline underline-offset-4">
          Kembali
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
      <p className="font-medium">Belum ada halaman</p>
      <p className="text-muted-foreground">
        Pilih “Halaman baru” di sidebar untuk mulai menulis.
      </p>
    </Centered>
  )
}

const Centered = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm">
    {children}
  </div>
)

function PageView({ page, pages }: { page: Page; pages: Page[] }) {
  const trashed = isInTrash(pages, page.id)
  const databases = useDatabases().data ?? []
  const database = databases.find((d) => d.id === page.id)
  const table = databases.find((d) => d.id === page.parent)
  const editStatus = useEditStatus()
  const editor = useRef<{ focus: () => void }>(null)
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

  useEffect(() => {
    localStorage.setItem(LAST_PAGE_KEY, page.id)
  }, [page.id])
  useEffect(() => {
    document.title = `${title || "Tanpa judul"} · WekanzSpace`
    return () => {
      document.title = "WekanzSpace"
    }
  }, [title])

  const path = ancestors(pages, page.id).slice(1).reverse()

  return (
    <>
      <header className="sticky top-0 z-10 flex h-11 items-center gap-1.5 bg-background/95 px-4 text-xs text-muted-foreground group-data-[sidebar=closed]/main:pl-12">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {path.map((parent) => (
            <span key={parent.id} className="flex min-w-0 items-center gap-1.5">
              <Link
                to="/p/$pageId"
                params={{ pageId: parent.id }}
                className="flex min-w-0 items-center gap-1 hover:text-foreground"
              >
                <PageEmoji page={parent} />
                <span className="truncate">
                  {parent.title || "Tanpa judul"}
                </span>
              </Link>
              <span>/</span>
            </span>
          ))}
          <PageEmoji page={page} />
          <span className="truncate text-foreground">
            {title || "Tanpa judul"}
          </span>
          {page.template && (
            <span className="shrink-0 bg-muted px-1.5 py-0.5">Template</span>
          )}
        </div>
        <SaveIndicator statuses={[contentStatus, titleStatus, editStatus]} />
        {!trashed && !database && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Riwayat halaman"
            title="Riwayat halaman"
            onClick={() => setHistoryOpen(true)}
          >
            <HistoryIcon />
          </Button>
        )}
        {!trashed && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" />}
              aria-label="Menu halaman"
              title="Menu halaman"
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <PageActions page={page} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>
      {trashed && (
        <div className="flex items-center justify-center gap-3 bg-muted p-2 text-xs">
          Halaman ini ada di sampah.
          {page.trashedAt ? (
            <Button
              size="xs"
              variant="outline"
              onClick={() => void restorePage(page)}
            >
              Pulihkan
            </Button>
          ) : (
            <Link to="/trash" className="underline underline-offset-4">
              Buka sampah
            </Link>
          )}
        </div>
      )}
      <PageCover page={page} editable={!trashed} />
      <article className={cn("mx-auto w-full pb-40", !database && "max-w-4xl")}>
        <div className={cn("group/head", !page.cover && "pt-3 sm:pt-8")}>
          <PageLook page={page} editable={!trashed} />
          <textarea
            aria-label="Judul halaman"
            placeholder="Tanpa judul"
            rows={1}
            maxLength={500}
            readOnly={trashed}
            autoFocus={!page.title && !trashed}
            value={title}
            onChange={(event) => {
              const value = event.target.value.replace(/\n/g, " ")
              setTitle(value)
              setSeenTitle(value)
              typeTitle(page.id, value)
              titleSaver.change(value)
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return
              event.preventDefault()
              editor.current?.focus()
            }}
            className="mb-4 field-sizing-content w-full resize-none overflow-hidden bg-transparent px-5 text-3xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/40 sm:px-14 sm:text-4xl"
          />
        </div>
        {table && (
          <RowProperties database={table} page={page} editable={!trashed} />
        )}
        {database ? (
          <DatabasePage database={database} pages={pages} editable={!trashed} />
        ) : (
          <Suspense>
            <PageEditor
              page={page}
              editable={!trashed}
              editorRef={editor}
              onStatus={setContentStatus}
              historyOpen={historyOpen}
              onHistoryOpenChange={setHistoryOpen}
            />
          </Suspense>
        )}
        <Backlinks pageId={page.id} pages={pages} />
      </article>
    </>
  )
}

const labels: [SaveStatus, string][] = [
  ["conflict", "Ada konflik"],
  ["error", "Belum tersimpan, mencoba lagi…"],
  ["saving", "Menyimpan…"],
  ["dirty", "Menyimpan…"],
  ["saved", "Tersimpan"],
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
