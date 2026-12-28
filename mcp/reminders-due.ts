import { findSyncedHosts } from "../src/lib/backlinks"
import { cachedValues, loadTables } from "../src/lib/databases"
import {
  reminderTables,
  remindersAt,
  syncedWithReminders,
  type ReminderItem,
} from "../src/lib/reminders"
import type { Workspace } from "./workspace"

/** Pengingat di seluruh isi akun, untuk ditanya pada waktu mana pun. */
export async function openReminders({
  databases,
  tables,
  pages,
  synced: allSynced,
}: Workspace): Promise<(now: string) => ReminderItem[]> {
  const sources = reminderTables(databases, tables)
  const synced = syncedWithReminders(allSynced)
  const [hosts] = await Promise.all([
    synced.length > 0 ? findSyncedHosts(synced.map((p) => p.id)) : undefined,
    loadTables(sources.map((d) => d.id)),
  ])
  return (now) =>
    remindersAt(now, {
      pages,
      tables,
      sources,
      values: cachedValues,
      synced,
      hosts,
    })
}
