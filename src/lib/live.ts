import { useEffect } from "react"
import { notifyManager } from "@tanstack/react-query"
import type { RealtimeEvent, RecordModel } from "@wekanz/baseforge"
import { bf } from "./baseforge"
import { receiveDatabase, receiveValues, refreshTables } from "./databases"
import { announceContent, announceStored, receiveContent } from "./documents"
import { receiveFavorite, refreshFavorites } from "./favorites"
import { setLive } from "./freshness"
import { receivePage, refreshPages } from "./pages"

// Perubahan dari tab, perangkat, atau agen lain langsung tampil di sini, lewat
// realtime BaseForge. Yang datang dari simpanan tab ini sendiri dikenali dari
// waktunya, lalu diabaikan.

/**
 * Menerapkan satu perubahan. False berarti belum bisa: yang ada di sini masih
 * dimuat atau disimpan, jadi dicoba lagi sebentar kemudian.
 */
type Receive = (record: never, deleted: boolean) => boolean

const RECEIVERS: Record<string, Receive> = {
  pages: receivePage,
  databases: receiveDatabase,
  page_properties: receiveValues,
  page_contents: receiveContent,
  favorites: receiveFavorite,
}

/** Ratusan baris bisa datang beruntun; cukup digambar sekali. */
const GATHER_MS = 80
const RETRY_MS = 300
const LONGEST_WAIT_MS = 60_000

let waiting: (() => boolean)[] = []
let timer: ReturnType<typeof setTimeout> | undefined

function apply() {
  timer = undefined
  const list = waiting
  waiting = []
  notifyManager.batch(() => {
    waiting = list.filter((receive) => !receive())
  })
  if (waiting.length > 0) schedule(RETRY_MS)
}
const schedule = (ms: number) => {
  timer ??= setTimeout(apply, ms)
}

/** Yang terlewat selama sambungannya terputus tidak dikirim ulang. */
function catchUp() {
  setLive(true)
  void refreshPages()
  void refreshFavorites()
  refreshTables()
  announceContent()
  announceStored()
}

async function connect() {
  await Promise.all(
    Object.entries(RECEIVERS).map(([collection, receive]) =>
      bf.realtime.subscribe(
        `${collection}/*`,
        ({ action, record }: RealtimeEvent<RecordModel>) => {
          waiting.push(() => receive(record as never, action === "delete"))
          schedule(GATHER_MS)
        }
      )
    )
  )
}
/** Sekaligus menutup sambungan yang gagal dibuka. */
const disconnect = () => bf.realtime.unsubscribe().catch(() => {})

/** Sambungan sebelumnya harus selesai ditutup sebelum yang baru dibuka. */
let last: Promise<void> = Promise.resolve()

function start(): () => void {
  let stopped = false
  let wake = () => {}
  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const id = setTimeout(resolve, ms)
      wake = () => {
        clearTimeout(id)
        resolve()
      }
    })
  const stopListening = bf.realtime.onReconnect(catchUp)
  const run = async () => {
    for (
      let wait = 2000;
      !stopped;
      wait = Math.min(wait * 2, LONGEST_WAIT_MS)
    ) {
      try {
        await connect()
        // Selanjutnya SDK menyambung kembali sendiri bila terputus.
        if (wait > 2000) catchUp()
        else setLive(true)
        return
      } catch {
        await disconnect()
        if (!stopped) await pause(wait)
      }
    }
  }
  const running = last.then(run)
  last = running
  return () => {
    stopped = true
    setLive(false)
    stopListening()
    wake()
    clearTimeout(timer)
    timer = undefined
    waiting = []
    last = running.then(disconnect)
  }
}

/** Ikuti perubahan dari tempat lain selama aplikasinya terbuka. */
export const useLive = () => useEffect(start, [])
