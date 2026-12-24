import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  Link,
  Navigate,
  Outlet,
  useNavigate,
  useParams,
} from "@tanstack/react-router"
import {
  ChevronsUpDownIcon,
  LayoutTemplateIcon,
  LogOutIcon,
  MailCheckIcon,
  MonitorIcon,
  MoonIcon,
  PanelLeftIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SunIcon,
  TableIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import { Favorites } from "@/components/favorites"
import { PageTree } from "@/components/page-tree"
import { Reminders, useReminders } from "@/components/reminders"
import { SearchDialog } from "@/components/search-dialog"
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
  requestEmail,
  signOut,
  useCurrentUser,
} from "@/lib/baseforge"
import { useToday } from "@/lib/clock"
import { createDatabase, useDatabaseIds, useDatabases } from "@/lib/databases"
import { flushAll, hasUnsaved } from "@/lib/documents"
import { createPage, trashPage, usePages } from "@/lib/pages"
import { ancestors, type Page } from "@/lib/page-tree"
import { createDueRows } from "@/lib/templates"

export function AppLayout() {
  const user = useCurrentUser()
  if (!user) return <Navigate to="/login" replace />
  return <Workspace key={user.id} />
}

const narrow = () => window.matchMedia("(max-width: 767px)").matches
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)

function Workspace() {
  const pages = usePages()
  const databases = useDatabases()
  const databaseIds = useDatabaseIds()
  const loaded = pages.data && databases.data
  const error = pages.error ?? databases.error
  const navigate = useNavigate()
  const { pageId } = useParams({ strict: false })
  const [sidebar, setSidebar] = useState(() => !narrow())
  const [searching, setSearching] = useState(false)
  const [template, setTemplate] = useState<{ parent: string | null } | null>(
    null
  )

  const reminders = useReminders()
  const day = useToday()
  useEffect(() => {
    if (!loaded) return
    createDueRows().then(
      (tables) => {
        if (tables.length > 0) {
          toast.info(
            `Baris berulang ditambahkan di ${[...new Set(tables)].join(", ")}.`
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
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k")
        return
      // Di editor, Ctrl+K pada teks yang dipilih berarti "buat tautan".
      const inEditor =
        event.target instanceof HTMLElement && event.target.isContentEditable
      if (inEditor && !window.getSelection()?.isCollapsed) return
      event.preventDefault()
      setSearching(true)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const create = async (
    parent: string | null,
    make: (parent: string | null) => Promise<Page | null> = createPage
  ) => {
    const page = await make(parent)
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
    <div className="flex h-svh">
      {sidebar && (
        <>
          <button
            type="button"
            aria-label="Tutup sidebar"
            className="fixed inset-0 z-30 bg-black/20 md:hidden"
            onClick={() => setSidebar(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:static">
            <div className="flex items-center gap-1 p-2">
              <AccountMenu />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Sembunyikan sidebar"
                onClick={() => setSidebar(false)}
              >
                <PanelLeftIcon />
              </Button>
            </div>
            <div className="px-2 pb-2">
              <SidebarButton onClick={() => setSearching(true)}>
                <SearchIcon /> Cari
                <kbd className="ml-auto font-sans text-muted-foreground">
                  {isMac ? "⌘K" : "Ctrl K"}
                </kbd>
              </SidebarButton>
              <SidebarButton onClick={() => void create(null)}>
                <PlusIcon /> Halaman baru
              </SidebarButton>
              <SidebarButton onClick={() => void create(null, createDatabase)}>
                <TableIcon /> Tabel baru
              </SidebarButton>
              <SidebarButton onClick={() => setTemplate({ parent: null })}>
                <LayoutTemplateIcon /> Dari template
              </SidebarButton>
              <Reminders items={reminders} trigger={<SidebarButton />} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
              {loaded && <Favorites pages={pages.data} />}
              <nav aria-label="Halaman">
                {!loaded && !error ? (
                  <div className="flex flex-col gap-2 p-1">
                    <Skeleton className="h-5 w-4/5" />
                    <Skeleton className="h-5 w-3/5" />
                    <Skeleton className="h-5 w-2/3" />
                  </div>
                ) : loaded ? (
                  <PageTree
                    pages={pages.data}
                    databases={databaseIds}
                    onCreateTable={(parent) =>
                      void create(parent, createDatabase)
                    }
                    onUseTemplate={(parent) => setTemplate({ parent })}
                    activeId={pageId}
                    onCreate={(parent) => void create(parent)}
                    onTrash={(page) => void trash(page)}
                  />
                ) : null}
              </nav>
            </div>
            <div className="border-t border-sidebar-border p-2">
              <Link
                to="/trash"
                className="flex h-7 items-center gap-2 px-2 text-xs text-sidebar-foreground/80 hover:bg-sidebar-accent"
                activeProps={{ className: "bg-sidebar-accent font-medium" }}
              >
                <Trash2Icon className="size-4" /> Sampah
              </Link>
            </div>
          </aside>
        </>
      )}
      <div
        data-sidebar={sidebar ? "open" : "closed"}
        className="group/main relative min-w-0 flex-1"
      >
        {!sidebar && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Tampilkan sidebar"
            className="absolute top-2 left-2 z-20"
            onClick={() => setSidebar(true)}
          >
            <PanelLeftIcon />
            {reminders.length > 0 && (
              <span
                title={`${reminders.length} pengingat`}
                className="absolute top-1 right-1 size-1.5 bg-primary"
              />
            )}
          </Button>
        )}
        <div className="h-full overflow-y-auto">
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
                Coba lagi
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      <TemplateDialog
        pages={pages.data ?? []}
        target={template}
        onClose={() => setTemplate(null)}
      />
      <SearchDialog
        pages={pages.data ?? []}
        open={searching}
        onOpenChange={setSearching}
      />
    </div>
  )
}

const SidebarButton = (props: React.ComponentProps<"button">) => (
  <button
    type="button"
    className="flex h-7 w-full items-center gap-2 px-2 text-xs text-sidebar-foreground/80 hover:bg-sidebar-accent [&_svg]:size-4"
    {...props}
  />
)

function AccountMenu() {
  const user = useCurrentUser()
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  // Status verifikasi bisa berubah lewat tautan email di tab lain.
  const me = useQuery({
    queryKey: ["me", user?.id],
    queryFn: async () => (await bf.auth.me()).user,
  })
  if (!user) return null

  const themes = [
    { value: "light", label: "Terang", icon: SunIcon },
    { value: "dark", label: "Gelap", icon: MoonIcon },
    { value: "system", label: "Ikuti sistem", icon: MonitorIcon },
  ] as const

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Menu akun"
        className="flex h-8 min-w-0 flex-1 items-center gap-2 px-2 text-left text-xs font-medium outline-none hover:bg-sidebar-accent focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span className="truncate">{user.name || user.email}</span>
        <ChevronsUpDownIcon className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <p className="truncate px-2 py-2 text-xs text-muted-foreground">
          {user.email}
        </p>
        {me.data?.verified === false && (
          <DropdownMenuItem
            onClick={() =>
              toast.promise(
                requestEmail("request-verification", user.email, "/"),
                {
                  loading: "Mengirim…",
                  success: "Tautan verifikasi dikirim ke email Anda.",
                  error: errorMessage,
                }
              )
            }
          >
            <MailCheckIcon /> Verifikasi email
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => void navigate({ to: "/settings" })}>
          <SettingsIcon /> Pengaturan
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
                "Ada perubahan yang belum tersimpan. Coba lagi saat terhubung ke server."
              )
              return
            }
            await signOut()
          }}
        >
          <LogOutIcon /> Keluar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
