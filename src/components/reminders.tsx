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
import { dueReminders, type DueReminder } from "@/lib/automation"
import { formatRange } from "@/lib/calendar"
import { useMinute } from "@/lib/clock"
import {
  dismissReminder,
  useDatabases,
  useStoredRows,
  useTables,
} from "@/lib/databases"
import { cn } from "@/lib/utils"

type Item = DueReminder & { table: string; key: string }

const titleOf = ({ page }: Item) => page.title || "Tanpa judul"

/** Semua pengingat yang waktunya sudah tiba, yang paling lama lebih dulu. */
export function useReminders(): Item[] {
  const tables = useTables()
  const databases = useDatabases().data
  const now = useMinute()
  const navigate = useNavigate()
  const sources = useMemo(() => {
    const available = new Set(tables.available())
    return (databases ?? []).filter(
      (d) => available.has(d.id) && d.columns.some((c) => c.reminder)
    )
  }, [databases, tables])
  const { data } = useStoredRows(sources.map((d) => d.id))

  const items = useMemo(() => {
    if (!data || data.length !== sources.length) return undefined
    return sources
      .flatMap(({ id, columns }, index) =>
        dueReminders(
          columns,
          tables.rowPages(id).map((page) => ({
            page,
            values: data[index][page.id]?.value ?? {},
          })),
          now
        ).map((due) => ({
          ...due,
          table: id,
          key: `${due.page.id}/${due.column.id}/${due.value}`,
        }))
      )
      .sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0))
  }, [data, sources, tables, now])

  // Beri tahu hanya bila jamnya yang tiba, bukan karena baru saja diketik.
  const shown = useRef<{ data: unknown; keys: Set<string> } | null>(null)
  useEffect(() => {
    if (!items) return
    const previous = shown.current
    shown.current = { data, keys: new Set(items.map((item) => item.key)) }
    if (!previous || previous.data !== data) return
    const arrived = items.filter((item) => !previous.keys.has(item.key))
    if (arrived.length > 3) {
      toast.info(`${arrived.length} pengingat baru.`)
      return
    }
    for (const item of arrived) {
      toast.info(titleOf(item), {
        description: `${item.column.name}: ${formatRange(item.value)}`,
        duration: 30_000,
        action: {
          label: "Buka",
          onClick: () =>
            void navigate({
              to: "/p/$pageId",
              params: { pageId: item.page.id },
            }),
        },
      })
    }
  }, [items, data, navigate])

  return items ?? []
}

const dismiss = (item: Item) =>
  dismissReminder(item.table, item.page.id, item.column.id, item.value)

/** Tombol lonceng di sidebar beserta daftarnya. */
export function Reminders({
  items,
  trigger,
}: {
  items: Item[]
  trigger: React.ReactElement
}) {
  const tables = useTables()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>
        <BellIcon /> Pengingat
        {items.length > 0 && (
          <span className="ml-auto bg-primary px-1.5 text-[0.625rem] leading-4 text-primary-foreground tabular-nums">
            {items.length}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[95vw] gap-2 p-2">
        {items.length === 0 ? (
          <p className="p-1 text-muted-foreground">
            Tidak ada pengingat sekarang. Nyalakan lewat kepala kolom tanggal di
            sebuah tabel, bagian Ingatkan.
          </p>
        ) : (
          <>
            <ul className="max-h-80 overflow-y-auto">
              {items.map((item) => (
                <li key={item.key} className="flex items-center gap-1">
                  <Link
                    to="/p/$pageId"
                    params={{ pageId: item.page.id }}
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
                        {item.late && "Terlewat · "}
                        {formatRange(item.value)} · {tables.title(item.table)}
                      </span>
                    </span>
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Jangan ingatkan lagi ${titleOf(item)}`}
                    title="Jangan ingatkan lagi"
                    onClick={() => dismiss(item)}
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
                onClick={() => items.forEach(dismiss)}
              >
                <CheckIcon /> Sudah semua
              </Button>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
