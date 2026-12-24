import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { BellIcon, CheckIcon } from "lucide-react"
import { toast } from "sonner"
import { PageIcon } from "@/components/page-icon"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { dueReminders, hasCome } from "@/lib/automation"
import { useSyncedHosts } from "@/lib/backlinks"
import { formatRange } from "@/lib/calendar"
import { useMinute } from "@/lib/clock"
import {
  dismissReminder,
  useDatabases,
  useStoredRows,
  useTables,
} from "@/lib/databases"
import { isInTrash, type Page } from "@/lib/page-tree"
import { usePages, useSyncedPages } from "@/lib/pages"
import { dueTextReminders } from "@/lib/text-dates"
import { dismissTextReminder } from "@/lib/text-reminders"
import { cn, plural } from "@/lib/utils"

/** Dari kolom tanggal sebuah tabel, atau dari tanggal di tengah tulisan. */
type Item = {
  key: string
  page: Page
  value: string
  from: string
  late: boolean
  /** Nama tabel, atau tulisan di sekitar tanggalnya. */
  note: string
  /** Blok yang dituju di halamannya. */
  block?: string
  dismiss: () => void
}

const titleOf = ({ page }: Item) => page.title || "Untitled"

/** Semua pengingat yang waktunya sudah tiba, yang paling lama lebih dulu. */
export function useReminders(): Item[] {
  const tables = useTables()
  const databases = useDatabases().data
  const pages = usePages().data
  const now = useMinute()
  const navigate = useNavigate()
  const sources = useMemo(() => {
    const available = new Set(tables.available())
    return (databases ?? []).filter(
      (d) => available.has(d.id) && d.columns.some((c) => c.reminder)
    )
  }, [databases, tables])
  const { data } = useStoredRows(sources.map((d) => d.id))

  // Yang ditulis di synced block diingatkan lewat halaman yang menampilkannya.
  const hidden = useSyncedPages()
  const synced = useMemo(
    () => (hidden ?? []).filter((page) => page.reminders?.some((r) => !r.seen)),
    [hidden]
  )
  const hosts = useSyncedHosts(synced.map(({ id }) => id)).data

  const items = useMemo(() => {
    if (!pages || !data || data.length !== sources.length) return undefined
    const inTables = sources.flatMap(({ id, columns }, index) =>
      dueReminders(
        columns,
        tables.rowPages(id).map((page) => ({
          page,
          values: data[index][page.id]?.value ?? {},
        })),
        now
      ).map(({ column, ...due }): Item => ({
        ...due,
        key: `${due.page.id}/${column.id}/${due.value}`,
        note: tables.title(id),
        dismiss: () => dismissReminder(id, due.page.id, column.id, due.value),
      }))
    )
    const active = pages.filter(
      (page) => !page.template && !isInTrash(pages, page.id)
    )
    const inText = dueTextReminders([...active, ...synced], now).flatMap(
      ({ page: source, reminder, ...due }): Item[] => {
        const page = source.synced
          ? active.find(({ id }) => hosts?.get(source.id)?.includes(id))
          : source
        if (!page) return []
        return [
          {
            ...due,
            page,
            value: reminder.date,
            key: `${source.id}/${reminder.block}/${reminder.date}`,
            note: reminder.text,
            block: reminder.block,
            dismiss: () => dismissTextReminder(source.id, reminder),
          },
        ]
      }
    )
    return [...inTables, ...inText].sort((a, b) =>
      a.value < b.value ? -1 : a.value > b.value ? 1 : 0
    )
  }, [data, sources, tables, pages, synced, hosts, now])

  // Beri tahu hanya bila jamnya yang tiba, bukan karena baru saja diketik.
  const checked = useRef<string | null>(null)
  useEffect(() => {
    if (!items) return
    const previous = checked.current
    checked.current = now
    if (!previous || previous === now) return
    const arrived = items.filter((item) => !hasCome(item.from, previous))
    if (arrived.length > 3) {
      toast.info(`${plural(arrived.length, "new reminder")}.`)
      return
    }
    for (const item of arrived) {
      toast.info(titleOf(item), {
        description: [formatRange(item.value), item.note]
          .filter(Boolean)
          .join(" · "),
        duration: 30_000,
        action: {
          label: "Open",
          onClick: () =>
            void navigate({
              to: "/p/$pageId",
              params: { pageId: item.page.id },
              hash: item.block,
            }),
        },
      })
    }
  }, [items, now, navigate])

  return items ?? []
}

/** Tombol lonceng di sidebar beserta daftarnya. */
export function Reminders({
  items,
  trigger,
}: {
  items: Item[]
  trigger: React.ReactElement
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>
        <BellIcon /> Reminders
        {items.length > 0 && (
          <span className="ml-auto bg-primary px-1.5 text-[0.625rem] leading-4 text-primary-foreground tabular-nums">
            {items.length}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[95vw] gap-2 p-2">
        {items.length === 0 ? (
          <p className="p-1 text-muted-foreground">
            No reminders right now. Type “@remind tomorrow” in a page, or turn
            them on from a date column’s header in a table.
          </p>
        ) : (
          <>
            <ul className="max-h-80 overflow-y-auto">
              {items.map((item) => (
                <li key={item.key} className="flex items-center gap-1">
                  <Link
                    to="/p/$pageId"
                    params={{ pageId: item.page.id }}
                    hash={item.block}
                    onClick={() => setOpen(false)}
                    className="flex min-w-0 flex-1 items-start gap-2 p-1.5 outline-none hover:bg-muted focus-visible:bg-muted"
                  >
                    <PageIcon page={item.page} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {titleOf(item)}
                      </span>
                      <span
                        className={cn(
                          "block truncate",
                          item.late
                            ? "text-destructive"
                            : "text-muted-foreground"
                        )}
                      >
                        {item.late && "Overdue · "}
                        {formatRange(item.value)}
                        {item.note && ` · ${item.note}`}
                      </span>
                    </span>
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Stop reminding about ${titleOf(item)}`}
                    title="Stop reminding"
                    onClick={item.dismiss}
                  >
                    <CheckIcon />
                  </Button>
                </li>
              ))}
            </ul>
            {items.length > 1 && (
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => items.forEach((item) => item.dismiss())}
              >
                <CheckIcon /> Dismiss all
              </Button>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
