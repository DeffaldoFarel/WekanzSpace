import { cn, plural } from "@/lib/utils"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useQuery } from "@tanstack/react-query"
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from "@tanstack/react-router"
import {
  ChevronsUpDownIcon,
  KeyboardIcon,
  LayoutTemplateIcon,
  LogOutIcon,
  MailCheckIcon,
  MonitorIcon,
  MoonIcon,
  PanelLeftIcon,
  PlusIcon,
  SquarePenIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  SunIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import { Favorites } from "@/components/favorites"
import { SidebarLabel } from "@/components/sidebar-label"
import { PageTree } from "@/components/page-tree"
import { Reminders, useReminders } from "@/components/reminders"
import { useSidebarMotion, useSidebarPeek } from "@/components/sidebar-peek"
import { SidebarResizer, useSidebarWidth } from "@/components/sidebar-width"
import { ImportDialog } from "@/components/database/import-dialog"
import { MovePageDialog } from "@/components/move-page-dialog"
import { SearchDialog } from "@/components/search-dialog"
import { ShortcutsDialog } from "@/components/shortcuts-dialog"
import { TemplateDialog } from "@/components/template-dialog"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import {
  bf,
  errorMessage,
  returnTo,
  signOut,
  useCurrentUser,
} from "@/lib/baseforge"
import { useBackButton, useClosesOnBack } from "@/lib/back-closes"
import { turnOffPush, usePhoneNotices } from "@/lib/push"
import { useToday } from "@/lib/clock"
import { useArrival } from "@/lib/use-arrival"
import { useRowNames, useDatabaseIds, useDatabases } from "@/lib/databases"
import { flushAll, hasUnsaved } from "@/lib/documents"
import { keysOf } from "@/lib/keys"
import { useNewVersion } from "@/lib/version"
import { useLive } from "@/lib/live"
import { createPage, trashPage, usePages } from "@/lib/pages"
import { ancestors, type Page } from "@/lib/page-tree"
import { createDueRows } from "@/lib/templates"
import { useRules } from "@/lib/use-rules"
import { useUnread } from "@/lib/releases"
import { usePeek } from "@/lib/row-panel"
import { RowPanel } from "@/pages/lazy-page"

export function AppLayout() {
  const user = useCurrentUser()
  if (!user) return <Navigate to="/login" replace />
  return <Workspace key={user.id} />
}

const narrow = () => window.matchMedia("(max-width: 767px)").matches

function Workspace() {
  const pages = usePages()
  const databases = useDatabases()
  const databaseIds = useDatabaseIds()
  const loaded = pages.data && databases.data
  const error = pages.error ?? databases.error
  const arrival = useArrival(!loaded)
  const navigate = useNavigate()
  const { pageId } = useParams({ strict: false })
  const row = usePeek()
  const covered = row?.centered ?? false
  // Panelnya sendiri yang melepas isinya, setelah selesai meluncur keluar.
  const [panelled, setPanelled] = useState(false)
  if (row && !panelled) setPanelled(true)
  const [sidebar, setSidebar] = useState(() => !narrow())
  const { pathname } = useLocation()
  // Settings memakai seluruh layar; ada tombol untuk kembali dari sana.
  const bare = pathname === "/settings"
  const peek = useSidebarPeek(!sidebar && !bare)
  const { view, move, done } = useSidebarMotion(
    sidebar ? "docked" : peek ? "peek" : null
  )
  const [width, setWidth] = useSidebarWidth()
  const [searching, setSearching] = useState(false)
  const [shortcuts, setShortcuts] = useState(false)
  const [template, setTemplate] = useState<{ parent: string | null } | null>(
    null
  )

  useBackButton()
  usePhoneNotices()
  const closeSidebar = useCallback(() => setSidebar(false), [])
  // Hanya di layar kecil sidebarnya menutupi halaman.
  useClosesOnBack(sidebar && !bare && narrow(), closeSidebar)

  // Halaman berikutnya mulai dari atas, bukan dari posisi halaman sebelumnya.
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [pathname])

  useLive()
  useRowNames()
  useRules()
  useNewVersion()
  const reminders = useReminders()
  const day = useToday()
  useEffect(() => {
    if (!loaded) return
    createDueRows().then(
      (tables) => {
        if (tables.length > 0) {
          toast.info(
            `Repeating rows added to ${[...new Set(tables)].join(", ")}.`
          )
        }
      },
      (error) => toast.error(errorMessage(error))
    )
    // Jadwal yang baru disimpan langsung diperiksa.
  }, [day, loaded, databases.data])

  // Di layar kecil sidebar menutupi halaman, jadi tutup setelah berpindah.
  const [shownPage, setShownPage] = useState(pageId)
  if (shownPage !== pageId) {
    setShownPage(pageId)
    if (narrow()) setSidebar(false)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key === "/") {
        event.preventDefault()
        setShortcuts(true)
        return
      }
      if (event.key === "\\") {
        event.preventDefault()
        setSidebar((open) => !open)
        return
      }
      if (event.key.toLowerCase() !== "k") return
      // Di editor, Ctrl+K pada teks yang dipilih berarti "buat tautan". Isian
      // tautannya langsung mendapat fokus, jadi teksnya tidak lagi terpilih.
      const editor =
        event.target instanceof HTMLElement && event.target.isContentEditable
          ? event.target
          : undefined
      // Blok yang terpilih, seperti gambar, tidak bisa menjadi tautan.
      const hasBlock = editor?.querySelector(".ProseMirror-selectednode")
      const hasText = !window.getSelection()?.isCollapsed
      if (editor && !hasBlock && (event.defaultPrevented || hasText)) return
      event.preventDefault()
      setSearching(true)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const create = async (parent: string | null) => {
    const page = await createPage(parent)
    if (page) {
      await navigate({ to: "/p/$pageId", params: { pageId: page.id } })
    }
  }
  const trash = async (page: Page) => {
    const list = pages.data ?? []
    const viewing =
      pageId && ancestors(list, pageId).some((p) => p.id === page.id)
    if ((await trashPage(page.id)) && viewing) await navigate({ to: "/" })
  }

  return (
    <div className="app-layout flex h-svh">
      {!sidebar && !bare && (
        <div
          data-peek
          className="fixed inset-y-0 left-0 z-40 w-2 pointer-coarse:hidden"
        />
      )}
      {view && !bare && (
        <>
          {sidebar && (
            <button
              type="button"
              aria-label="Close sidebar"
              className="fixed inset-0 z-30 bg-black/20 md:hidden"
              onClick={() => setSidebar(false)}
            />
          )}
          <aside
            inert={covered || move === "out"}
            data-peek={view === "peek" || undefined}
            data-move={move ?? undefined}
            style={{ "--width": `${width}px` } as React.CSSProperties}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget) done()
            }}
            className={cn(
              "fixed left-0 z-40 flex w-72 max-w-[85vw] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:w-(--width)",
              view === "peek"
                ? // Baris atas halaman, dengan tombol pembukanya, tetap terlihat.
                  "sidebar-float top-11 bottom-11 border-y shadow-2xl"
                : "sidebar-dock inset-y-0 md:relative"
            )}
          >
            <SidebarResizer width={width} onResize={setWidth} />
            <div className="flex items-center gap-1 p-2">
              <AccountMenu onShortcuts={() => setShortcuts(true)} />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="New page"
                title="New page"
                className="text-muted-foreground"
                onClick={() => void create(null)}
              >
                <SquarePenIcon />
              </Button>
              {view === "docked" && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Collapse sidebar"
                  className="text-muted-foreground"
                  title={`Collapse sidebar (${keysOf("Mod+\\").join(" ")})`}
                  onClick={() => setSidebar(false)}
                >
                  <PanelLeftIcon />
                </Button>
              )}
            </div>
            <div className="px-2 pb-2">
              <SidebarButton onClick={() => setSearching(true)}>
                <SearchIcon /> Search
                <kbd className="ml-auto font-sans text-muted-foreground pointer-coarse:hidden">
                  {keysOf("Mod+K").join(" ")}
                </kbd>
              </SidebarButton>
              <Reminders items={reminders} trigger={<SidebarButton />} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
              {loaded && <Favorites pages={pages.data} />}
              <nav aria-label="Pages" className={arrival}>
                {!loaded && !error ? (
                  <div className="flex flex-col gap-2 p-1">
                    <Skeleton className="h-5 w-4/5" />
                    <Skeleton className="h-5 w-3/5" />
                    <Skeleton className="h-5 w-2/3" />
                  </div>
                ) : loaded ? (
                  <>
                    <div className="flex items-center justify-between">
                      <SidebarLabel>Pages</SidebarLabel>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Add page"
                        title="Add page"
                        className="mr-1 text-muted-foreground"
                        onClick={() => void create(null)}
                      >
                        <PlusIcon />
                      </Button>
                    </div>
                    <PageTree
                      pages={pages.data}
                      databases={databaseIds}
                      onUseTemplate={(parent) => setTemplate({ parent })}
                      activeId={pageId}
                      onCreate={(parent) => void create(parent)}
                      onTrash={(page) => void trash(page)}
                    />
                  </>
                ) : null}
              </nav>
            </div>
            <div className="border-t border-sidebar-border p-2">
              <SidebarButton onClick={() => setTemplate({ parent: null })}>
                <LayoutTemplateIcon /> Templates
              </SidebarButton>
              <Link
                to="/trash"
                className="flex h-7 items-center gap-2 px-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent pointer-coarse:h-11"
                activeProps={{ className: "active-page" }}
              >
                <Trash2Icon className="size-4" /> Trash
              </Link>
            </div>
          </aside>
        </>
      )}
      <div
        inert={covered}
        data-sidebar={sidebar ? "open" : "closed"}
        // Menu dan pegangan di halaman tidak menembus panel baris di atasnya.
        className="group/main relative isolate min-w-0 flex-1"
      >
        {!sidebar && !bare && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Open sidebar"
            title={`Keep sidebar open (${keysOf("Mod+\\").join(" ")})`}
            data-peek
            className="absolute top-2 left-2 z-40 pointer-coarse:top-1"
            onClick={() => setSidebar(true)}
          >
            <PanelLeftIcon />
            {reminders.length > 0 && (
              <span
                data-tip={`${plural(reminders.length, "reminder")}`}
                className="absolute top-1 right-1 size-1.5 bg-primary"
              />
            )}
          </Button>
        )}
        <div ref={scroller} className="h-full overflow-y-auto">
          {loaded ? (
            <Outlet />
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-sm">
              <p>{errorMessage(error)}</p>
              <Button
                variant="outline"
                onClick={() => {
                  void pages.refetch()
                  void databases.refetch()
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      {loaded && panelled && <RowPanel />}
      <TemplateDialog
        pages={pages.data ?? []}
        target={template}
        onClose={() => setTemplate(null)}
      />
      <MovePageDialog />
      <ImportDialog />
      <SearchDialog
        pages={pages.data ?? []}
        open={searching}
        onOpenChange={setSearching}
      />
      <ShortcutsDialog open={shortcuts} onOpenChange={setShortcuts} />
    </div>
  )
}

const SidebarButton = (props: React.ComponentProps<"button">) => (
  <button
    type="button"
    className="flex h-7 w-full items-center gap-2 px-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent pointer-coarse:h-11 [&_svg]:size-4"
    {...props}
  />
)

function AccountMenu({ onShortcuts }: { onShortcuts: () => void }) {
  const user = useCurrentUser()
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const unread = useUnread()
  // Status verifikasi bisa berubah lewat tautan email di tab lain.
  const me = useQuery({
    queryKey: ["me", user?.id],
    queryFn: async () => (await bf.auth.me()).user,
  })
  if (!user) return null

  const themes = [
    { value: "light", label: "Light", icon: SunIcon },
    { value: "dark", label: "Dark", icon: MoonIcon },
    { value: "system", label: "Use system setting", icon: MonitorIcon },
  ] as const

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="flex h-8 min-w-0 flex-1 items-center gap-2 px-2 text-left text-sm font-medium outline-none hover:bg-sidebar-accent focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span className="truncate">{user.name || user.email}</span>
        {unread && (
          <span
            data-tip="New version, see What’s new"
            className="size-1.5 shrink-0 bg-primary"
          />
        )}
        <ChevronsUpDownIcon className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <p className="truncate px-2 py-2 text-sm text-muted-foreground">
          {user.email}
        </p>
        {me.data?.verified === false && (
          <DropdownMenuItem
            onClick={() =>
              toast.promise(
                bf.auth.requestVerification(user.email, returnTo("/")),
                {
                  loading: "Sending…",
                  success: "A verification link was sent to your email.",
                  error: errorMessage,
                }
              )
            }
          >
            <MailCheckIcon /> Verify email
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => void navigate({ to: "/settings" })}>
          <SettingsIcon /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void navigate({ to: "/whats-new" })}>
          <SparklesIcon /> What’s new
          {unread && <span className="ml-auto size-1.5 bg-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onShortcuts}>
          <KeyboardIcon /> Keyboard shortcuts
          <kbd className="ml-auto font-sans text-muted-foreground pointer-coarse:hidden">
            {keysOf("Mod+/").join(" ")}
          </kbd>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {themes.map(({ value, label, icon: Icon }) => (
          <DropdownMenuItem key={value} onClick={() => setTheme(value)}>
            <Icon /> {label}
            {theme === value && <span className="ml-auto">✓</span>}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            await flushAll()
            if (hasUnsaved()) {
              toast.error(
                "Some changes aren’t saved yet. Try again once you’re connected to the server."
              )
              return
            }
            // Tidak menunggu lama bila Google atau servernya tidak menjawab.
            await Promise.race([
              turnOffPush().catch(() => {}),
              new Promise((resolve) => setTimeout(resolve, 5000)),
            ])
            await signOut()
          }}
        >
          <LogOutIcon /> Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
