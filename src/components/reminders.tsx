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
import { hasCome } from "@/lib/automation"
import { useSyncedHosts } from "@/lib/backlinks"
import { dayOf, formatRange, today } from "@/lib/calendar"
import { useMinute } from "@/lib/clock"
import {
  dismissReminder,
  useDatabases,
  useStoredRows,
  useTables,
} from "@/lib/databases"
import { usePages, useSyncedPages } from "@/lib/pages"
import {
  reminderTables,
  remindersAt,
  syncedWithReminders,
  type ReminderItem,
} from "@/lib/reminders"
import { dismissTextReminder } from "@/lib/text-reminders"
import { cn, plural } from "@/lib/utils"
import { nameOf } from "@/lib/page-tree"

type Item = ReminderItem & {
  /** Blok yang dituju di halamannya. */
  block?: string
  dismiss: () => void
}

const titleOf = ({ page }: Item) => nameOf(page)

/** Semua pengingat yang waktunya sudah tiba, yang paling lama lebih dulu. */
export function useReminders(): Item[] {
  const tables = useTables()
  const databases = useDatabases().data
  const pages = usePages().data
  const now = useMinute()
  const navigate = useNavigate()
  const sources = useMemo(
    () => reminderTables(databases ?? [], tables),
    [databases, tables]
  )
  const { data } = useStoredRows(sources.map((d) => d.id))

  // Yang ditulis di synced block diingatkan lewat halaman yang menampilkannya.
  const hidden = useSyncedPages()
  const synced = useMemo(() => syncedWithReminders(hidden ?? []), [hidden])
  const hosts = useSyncedHosts(synced.map(({ id }) => id)).data

  const items = useMemo(() => {
    if (!pages || !data || data.length !== sources.length) return undefined
    const stored = new Map(sources.map(({ id }, i) => [id, data[i]]))
    return remindersAt(now, {
      pages,
      tables,
      sources,
      values: (table, row) => stored.get(table)?.[row]?.value,
      synced,
      hosts,
    }).map((item): Item => {
      const { source, page, value } = item
      if (source.kind === "text") {
        const { reminder } = source
        return {
          ...item,
          block: reminder.block,
          dismiss: () => dismissTextReminder(source.page, reminder),
        }
      }
      const { table, column } = source
      return {
        ...item,
        dismiss: () => dismissReminder(table, page.id, column.id, value),
      }
    })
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

/** Menurut tanggalnya, bukan kapan mulai diingatkan. */
function grouped(items: Item[]): [title: string, items: Item[]][] {
  const day = today()
  const groupOf = ({ late, value }: Item) =>
    late ? "Overdue" : dayOf(value) > day ? "Upcoming" : "Today"
  return ["Overdue", "Today", "Upcoming"]
    .map((title): [string, Item[]] => [
      title,
      items.filter((item) => groupOf(item) === title),
    ])
    .filter(([, list]) => list.length > 0)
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
            <div className="max-h-96 overflow-y-auto">
              {grouped(items).map(([title, list]) => (
                <section
                  key={title}
                  aria-label={title}
                  className="not-first:mt-2"
                >
                  <h3 className="sticky top-0 z-10 flex gap-1.5 bg-popover px-1.5 py-1 text-muted-foreground">
                    {title} <span className="tabular-nums">{list.length}</span>
                  </h3>
                  <ul>
                    {list.map((item) => (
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
                </section>
              ))}
            </div>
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
