import { dueReminders } from "./automation"
import type { Database } from "./databases"
import { isInTrash, type Page } from "./page-tree"
import type { Column, Values } from "./table"
import type { Tables } from "./tables"
import { dueTextReminders, type TextReminder } from "./text-dates"

/** Dari kolom tanggal sebuah tabel, atau dari tanggal di tengah tulisan. */
export type ReminderItem = {
  key: string
  page: Page
  value: string
  from: string
  late: boolean
  /** Nama tabel, atau tulisan di sekitar tanggalnya. */
  note: string
  source:
    | { kind: "column"; table: string; column: Column }
    /** `page` adalah pemilik tulisannya, bisa sebuah synced block. */
    | { kind: "text"; page: string; reminder: TextReminder }
}

/** Tabel yang punya kolom tanggal dengan pengingat. */
export function reminderTables(databases: Database[], tables: Tables) {
  const available = new Set(tables.available())
  return databases.filter(
    (d) => available.has(d.id) && d.columns.some((c) => c.reminder)
  )
}

/** Synced block yang memuat pengingat. */
export const syncedWithReminders = (synced: Page[]) =>
  synced.filter((page) => page.reminders?.some((r) => !r.seen))

/** Semua pengingat yang sudah tiba pada `now`, yang paling lama lebih dulu. */
export function remindersAt(
  now: string,
  {
    pages,
    tables,
    sources,
    values,
    synced,
    hosts,
  }: {
    pages: Page[]
    tables: Tables
    /** Dari `reminderTables`. */
    sources: Database[]
    values: (table: string, row: string) => Values | undefined
    /** Dari `syncedWithReminders`. */
    synced: Page[]
    /** Halaman yang menampilkan tiap synced block. */
    hosts?: ReadonlyMap<string, string[]>
  }
): ReminderItem[] {
  const inTables = sources.flatMap(({ id, columns }) =>
    dueReminders(
      columns,
      tables
        .rowPages(id)
        .map((page) => ({ page, values: values(id, page.id) ?? {} })),
      now
    ).map(({ column, ...due }): ReminderItem => ({
      ...due,
      key: `${due.page.id}/${column.id}/${due.value}`,
      note: tables.title(id),
      source: { kind: "column", table: id, column },
    }))
  )
  const active = pages.filter(
    (page) => !page.template && !isInTrash(pages, page.id)
  )
  const inText = dueTextReminders([...active, ...synced], now).flatMap(
    ({ page: source, reminder, ...due }): ReminderItem[] => {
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
          source: { kind: "text", page: source.id, reminder },
        },
      ]
    }
  )
  return [...inTables, ...inText].sort((a, b) =>
    a.value < b.value ? -1 : a.value > b.value ? 1 : 0
  )
}
