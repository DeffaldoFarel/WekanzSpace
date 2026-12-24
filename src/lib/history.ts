import { bf } from "./baseforge"
import { blocksToText } from "./block-text"
import type { Blocks } from "./documents"

export type PageVersion = {
  id: string
  /** Record yang menyimpan isinya, dipisah agar daftar versi tetap ringan. */
  snapshot: string
  /** Kapan isi ini terakhir disimpan sebagai isi halaman. */
  savedAt: string
  created: string
}

/** Isi halaman di server beserta waktu pembuatannya. */
export type SavedContent = { value: Blocks; version: string; created: string }

export const MAX_VERSIONS = 100
const INTERVAL_MS = 10 * 60 * 1000

const versions = () => bf.collection("page_versions")
const snapshots = () => bf.collection("page_snapshots")
const ofPage = (page: string) => ({
  filter: `page = "${page}"`,
  sort: "-savedAt",
})

/**
 * Apakah isi lama perlu disimpan sebelum hilang ditimpa? Semua waktu berasal
 * dari server, jadi jam perangkat yang salah tidak berpengaruh.
 */
export function shouldRecord(
  previous: SavedContent,
  next: { value: Blocks; version: string },
  latest: Pick<PageVersion, "savedAt" | "created"> | undefined
): boolean {
  const before = blocksToText(previous.value).length
  if (previous.value.length === 0 || latest?.savedAt === previous.version) {
    return false
  }
  // Sebagian besar isi mendadak hilang: jangan menunggu jeda.
  const after = blocksToText(next.value).length
  if (before >= 40 && after < before / 2) return true
  const since = Date.parse(latest?.created ?? previous.created)
  return Date.parse(next.version) - since >= INTERVAL_MS
}

const latestVersion = async (page: string) =>
  (await versions().getList<PageVersion>(1, 1, ofPage(page))).items[0]

export const listVersions = async (page: string) =>
  (await versions().getList<PageVersion>(1, MAX_VERSIONS, ofPage(page))).items

export async function loadVersion(version: PageVersion): Promise<Blocks> {
  const record = await snapshots().getOne(version.snapshot)
  return (record.content as Blocks | null) ?? []
}

/** Simpan `previous` sebagai versi, kecuali kosong atau sudah tercatat. */
export async function recordVersion(page: string, previous: SavedContent) {
  if (previous.value.length === 0) return
  if ((await latestVersion(page))?.savedAt === previous.version) return
  const userId = bf.auth.user?.id
  const snapshot = await snapshots().create({
    userId,
    page,
    content: previous.value,
  })
  await versions().create({
    userId,
    page,
    snapshot: snapshot.id,
    savedAt: previous.version,
  })
  // Menghapus isinya ikut menghapus versinya.
  const old = await versions().getList<PageVersion>(
    2,
    MAX_VERSIONS,
    ofPage(page)
  )
  for (const version of old.items) await snapshots().delete(version.snapshot)
}

export async function recordIfDue(
  page: string,
  previous: SavedContent,
  next: { value: Blocks; version: string }
) {
  if (previous.value.length === 0) return
  if (shouldRecord(previous, next, await latestVersion(page))) {
    await recordVersion(page, previous)
  }
}
