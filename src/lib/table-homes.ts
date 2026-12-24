/**
 * Tabel yang dibuat di sebuah halaman menjadi sub-halamannya di sidebar. Di
 * sini tempatnya mengikuti blok yang menampilkannya: bloknya dihapus, tabelnya
 * masuk Sampah; bloknya kembali, tabelnya juga.
 */
import { toast } from "sonner"
import { findTableHosts } from "./backlinks"
import { onUserChange } from "./baseforge"
import { shownRefs, type ShownRefs } from "./blocks"
import { flushAll, hasUnsaved, loadContent } from "./documents"
import { ancestors, isInTrash, resolveDrop, type Page } from "./page-tree"
import { cachedPages, movePage, restorePage, trashPage } from "./pages"

type Change = {
  /** Halaman tempat isinya berubah. */
  page: string
  before: ShownRefs
  after: ShownRefs
  /** Dipanggil setelah ada tabel yang masuk Sampah. */
  onTrashed: (tables: Page[]) => void
}

const RETRY_MS = 5000
const MAX_TRIES = 60
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let session = 0
onUserChange(() => session++)
/** Satu per satu, supaya hapus lalu urungkan berakhir pada yang terakhir. */
let queue: Promise<unknown> = Promise.resolve()

const without = (all: string[], removed: string[]) =>
  all.filter((id) => !removed.includes(id))

/** Sesuaikan tempat tabel yang bloknya baru hilang dari atau tampil di `page`. */
export function followTables(change: Change) {
  const { before, after } = change
  const gone = {
    tables: without(before.tables, after.tables),
    synced: without(before.synced, after.synced),
  }
  const added = {
    tables: without(after.tables, before.tables),
    synced: without(after.synced, before.synced),
  }
  if (![gone, added].some((r) => r.tables.length + r.synced.length > 0)) return
  const started = session
  queue = queue.then(async () => {
    // Memindahkan blok bisa berupa hapus lalu sisip.
    await sleep(300)
    for (let i = 0; i < MAX_TRIES && session === started; i++) {
      try {
        // Yang menentukan adalah isi semua halaman yang sudah tersimpan.
        await flushAll()
        if (!hasUnsaved()) return await settle(change, gone, added)
      } catch (error) {
        console.warn("Couldn’t check where tables are shown", error)
      }
      await sleep(RETRY_MS)
    }
  })
}

/** Termasuk tabel di dalam synced block. */
async function allTables({ tables, synced }: ShownRefs) {
  const found = new Set(tables)
  const seen = new Set<string>()
  const waiting = [...synced]
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    if (seen.has(id)) continue
    seen.add(id)
    const inside = shownRefs((await loadContent(id)).value)
    inside.tables.forEach((table) => found.add(table))
    waiting.push(...inside.synced)
  }
  return [...found]
}

/** Halaman aktif yang masih menampilkan `table`, selain isi tabelnya sendiri. */
async function hostsOf(table: string) {
  const hosts = await findTableHosts(table)
  const pages = cachedPages()
  return hosts.filter(
    (host) =>
      pages.some((page) => page.id === host) &&
      !isInTrash(pages, host) &&
      !ancestors(pages, host).some((page) => page.id === table)
  )
}

const cached = (id: string) => cachedPages().find((page) => page.id === id)

async function moveInto(table: string, target: string) {
  const place = resolveDrop(cachedPages(), table, target, "inside")
  return place !== null && (await movePage(table, place))
}

async function settle(
  { page, onTrashed }: Change,
  gone: ShownRefs,
  added: ShownRefs
) {
  for (const id of await allTables(added)) {
    const table = cached(id)
    if (!table?.trashedAt) continue
    const hosts = await hostsOf(id)
    if (!hosts.includes(page) || !(await restorePage(table))) continue
    // Misalnya dipotong di satu halaman lalu ditempel di halaman lain.
    if (!hosts.includes(cached(id)?.parent ?? "")) await moveInto(id, page)
  }

  const trashed: Page[] = []
  for (const id of await allTables(gone)) {
    // Tabel milik halaman lain hanya ditampilkan di sini.
    if (cached(id)?.parent !== page || cached(id)?.trashedAt) continue
    const hosts = await hostsOf(id)
    const table = cached(id)
    if (table?.parent !== page || hosts.includes(page)) continue
    if (hosts.length === 0) {
      if (await trashPage(id)) trashed.push(table)
    } else if (await moveInto(id, hosts[0])) {
      const title = table.title || "Untitled"
      const host = cached(hosts[0])?.title || "Untitled"
      toast(`“${title}” moved to “${host}”, which still shows it.`)
    }
  }
  if (trashed.length > 0) onTrashed(trashed)
}
