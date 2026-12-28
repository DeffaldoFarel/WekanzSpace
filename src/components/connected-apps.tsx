import { useId, useState } from "react"
import { Link } from "@tanstack/react-router"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { Option, Select } from "@/components/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useArrival } from "@/lib/use-arrival"
import { IconView } from "@/components/page-icon"
import type { Access } from "@/lib/agent-access"
import {
  disconnectApp,
  saveAccess,
  useAgentChanges,
  useApps,
  type App,
} from "@/lib/agents"
import { errorMessage } from "@/lib/baseforge"
import { useScheduler, useSchedulerApp } from "@/lib/scheduler"
import { useDatabaseIds } from "@/lib/databases"
import { usePages } from "@/lib/pages"
import { nameOf, buildTree, isInTrash, type PageNode } from "@/lib/page-tree"
import { cn, plural } from "@/lib/utils"

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
})
const moment = (text: string) => dateFormat.format(new Date(text))

function accessText({ mode, pages }: Access) {
  if (mode === "all") return "All pages"
  const count = plural(pages.length, "page")
  return mode === "only" ? `Only ${count}` : `All pages except ${pages.length}`
}

/** Halaman yang boleh dijangkau sebuah aplikasi, dan yang sudah diubahnya. */
export function AppDetails({ app }: { app: App }) {
  const [open, setOpen] = useState<"pages" | "activity" | null>(null)
  const close = () => setOpen(null)
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen("pages")}>
        Pages
      </Button>
      <Button variant="outline" size="sm" onClick={() => setOpen("activity")}>
        Activity
      </Button>
      <Dialog open={open === "pages"} onOpenChange={close}>
        {open === "pages" && <PagesDialog app={app} onClose={close} />}
      </Dialog>
      <Dialog open={open === "activity"} onOpenChange={close}>
        {open === "activity" && <Activity app={app} onLeave={close} />}
      </Dialog>
    </>
  )
}

export function ConnectedApps() {
  const apps = useApps()
  const loading = useScheduler().isPending
  // Diatur di bagian Run in the background, supaya tidak ada dua cara mematikannya.
  const scheduler = useSchedulerApp()
  const [disconnecting, setDisconnecting] = useState<App | null>(null)
  const [activity, setActivity] = useState(false)

  const arrival = useArrival(!apps.data || loading)

  if (apps.error) {
    return (
      <p role="alert" className="text-xs text-destructive">
        {errorMessage(apps.error)}
      </p>
    )
  }
  if (!apps.data || loading) return <Skeleton className="h-16 w-full" />
  const shown = apps.data.filter(({ id }) => id !== scheduler?.id)
  return (
    <>
      {shown.length === 0 ? (
        <p className="text-xs text-muted-foreground">No apps are connected.</p>
      ) : (
        <ul
          className={cn("w-full divide-y border", arrival)}
          aria-label="Connected apps"
        >
          {shown.map((app) => (
            <li
              key={app.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3"
            >
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate text-sm font-medium">{app.name}</p>
                <p className="text-xs text-muted-foreground">
                  {app.scope === "write" ? "Can make changes" : "Can only read"}{" "}
                  · {accessText(app.access)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {app.lastUsed
                    ? `Last used ${moment(app.lastUsed)}`
                    : `Connected ${moment(app.created)}, not used yet`}
                </p>
              </div>
              <div className="flex gap-1">
                <AppDetails app={app} />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDisconnecting(app)}
                >
                  Disconnect
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" onClick={() => setActivity(true)}>
        All activity
      </Button>
      <Dialog open={activity} onOpenChange={setActivity}>
        {activity && <Activity app={null} onLeave={() => setActivity(false)} />}
      </Dialog>
      <Disconnect app={disconnecting} onClose={() => setDisconnecting(null)} />
    </>
  )
}

function Disconnect({
  app,
  onClose,
}: {
  app: App | null
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  // Namanya tetap terbaca selama dialognya menutup.
  const [shown, setShown] = useState(app)
  if (app && app !== shown) setShown(app)
  return (
    <AlertDialog
      open={app !== null}
      onOpenChange={(next) => !next && !busy && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disconnect {shown?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It loses access right away. What it changed stays, and you can
            connect it again later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await disconnectApp(shown!.id)
                toast.success(`${shown!.name} is disconnected.`)
                onClose()
              } catch (error) {
                toast.error(errorMessage(error))
              } finally {
                setBusy(false)
              }
            }}
          >
            Disconnect
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const MODES: { value: Access["mode"]; label: string }[] = [
  { value: "all", label: "All pages" },
  { value: "except", label: "All pages except the ones I choose" },
  { value: "only", label: "Only the pages I choose" },
]

function PagesDialog({ app, onClose }: { app: App; onClose: () => void }) {
  const pages = usePages().data ?? []
  const databases = useDatabaseIds()
  const [mode, setMode] = useState(app.access.mode)
  const [chosen, setChosen] = useState(() => new Set(app.access.pages))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
  }
  // Halaman di Trash bisa dikembalikan, jadi pilihannya tetap disimpan.
  const elsewhere = [...chosen].filter((id) => isInTrash(pages, id)).length

  const save = async () => {
    setBusy(true)
    setError("")
    try {
      await saveAccess(app.id, {
        mode,
        pages: mode === "all" ? [] : [...chosen],
      })
      toast.success("Access updated.")
      onClose()
    } catch (reason) {
      setError(errorMessage(reason))
      setBusy(false)
    }
  }
  return (
    <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-md">
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Pages {app.name} can use</DialogTitle>
        <DialogDescription>
          Everything inside a page follows it. Pages it can’t use don’t exist
          for it: not in search, formulas, or relations.
        </DialogDescription>
      </div>
      <Select
        className="w-full"
        aria-label="Access"
        value={mode}
        onChange={setMode}
      >
        {MODES.map(({ value, label }) => (
          <Option key={value} value={value}>
            {label}
          </Option>
        ))}
      </Select>
      {mode !== "all" && (
        <div className="min-h-24 flex-1 overflow-y-auto border p-2">
          <Choices
            nodes={buildTree(pages, databases)}
            chosen={chosen}
            onToggle={toggle}
          />
        </div>
      )}
      {mode !== "all" && elsewhere > 0 && (
        <p className="text-xs text-muted-foreground">
          {plural(elsewhere, "chosen page")} in the Trash.
        </p>
      )}
      {mode === "only" && chosen.size === 0 && (
        <p className="text-xs text-muted-foreground">
          Without a page, it can’t use anything.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={() => void save()} disabled={busy}>
          Save
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

function Choices({
  nodes,
  chosen,
  onToggle,
  inherited = false,
}: {
  nodes: PageNode[]
  chosen: ReadonlySet<string>
  onToggle: (id: string) => void
  /** Halaman di atasnya sudah dipilih. */
  inherited?: boolean
}) {
  return (
    <ul>
      {nodes.map((page) => (
        <li key={page.id}>
          <Choice
            page={page}
            checked={inherited || chosen.has(page.id)}
            disabled={inherited}
            onToggle={() => onToggle(page.id)}
          />
          {page.children.length > 0 && (
            <div className="pl-5">
              <Choices
                nodes={page.children}
                chosen={chosen}
                onToggle={onToggle}
                inherited={inherited || chosen.has(page.id)}
              />
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function Choice({
  page,
  checked,
  disabled,
  onToggle,
}: {
  page: PageNode
  checked: boolean
  disabled: boolean
  onToggle: () => void
}) {
  const id = useId()
  return (
    <div className="flex items-center gap-2 py-1 text-sm">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onToggle}
      />
      <label htmlFor={id} className="min-w-0 flex-1 truncate">
        {page.icon && (
          <>
            <IconView icon={page.icon} />{" "}
          </>
        )}
        {nameOf(page)}
      </label>
    </div>
  )
}

function Activity({ app, onLeave }: { app: App | null; onLeave: () => void }) {
  const [page, setPage] = useState(1)
  const list = useAgentChanges(app?.id ?? null, page)
  const pages = usePages().data ?? []
  const known = new Set(pages.map(({ id }) => id))
  const arrival = useArrival(!list.data)
  return (
    <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-2xl">
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>
          {app ? `Changes by ${app.name}` : "Changes by connected apps"}
        </DialogTitle>
        <DialogDescription>
          Kept for 90 days. Reading isn’t recorded.
        </DialogDescription>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.error ? (
          <p role="alert" className="text-xs text-destructive">
            {errorMessage(list.error)}
          </p>
        ) : !list.data ? (
          <Skeleton className="h-16 w-full" />
        ) : list.data.items.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nothing changed yet.</p>
        ) : (
          <ul className={cn("divide-y border", arrival)} aria-label="Changes">
            {list.data.items.map(
              ({ id, app: name, action, summary, created }) => (
                <li key={id} className="flex flex-col gap-1 p-3 text-sm">
                  <p className="text-muted-foreground">
                    {!app && `${name} · `}
                    {action} · {moment(created)}
                  </p>
                  <p className="wrap-anywhere whitespace-pre-wrap">
                    <Summary
                      text={summary ?? ""}
                      known={known}
                      onLeave={onLeave}
                    />
                  </p>
                </li>
              )
            )}
          </ul>
        )}
      </div>
      {list.data && list.data.totalPages > 1 && (
        <DialogFooter>
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Newer
          </Button>
          <Button
            variant="outline"
            disabled={page >= list.data.totalPages}
            onClick={() => setPage(page + 1)}
          >
            Older
          </Button>
        </DialogFooter>
      )}
    </DialogContent>
  )
}

/** Ringkasan untuk agen menyebut ID halaman; di sini menjadi tautannya. */
function Summary({
  text,
  known,
  onLeave,
}: {
  text: string
  known: ReadonlySet<string>
  onLeave: () => void
}) {
  return text.split(/ \(([\w-]{15,36})\)/).map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : known.has(part) ? (
      <span key={index}>
        {" "}
        <Link
          to="/p/$pageId"
          params={{ pageId: part }}
          className="underline underline-offset-4"
          onClick={onLeave}
        >
          Open
        </Link>
      </span>
    ) : null
  )
}
