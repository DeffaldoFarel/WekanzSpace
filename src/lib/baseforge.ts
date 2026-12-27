import { useSyncExternalStore } from "react"
import {
  BaseForge,
  ClientResponseError,
  LocalStorageAuthStore,
  type AuthUser,
  type BatchRequest,
  type ListOptions,
} from "@wekanz/baseforge"
import { ConflictError } from "./auto-saver"
import { device } from "./device"

/** Menjalankan simpanan ber-versi; versi usang menjadi ConflictError. */
export async function saveVersioned<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save()
  } catch (error) {
    if (
      error instanceof ClientResponseError &&
      (error.code === "VERSION_CONFLICT" || error.code === "DOCUMENT_ID_TAKEN")
    ) {
      throw new ConflictError()
    }
    throw error
  }
}

/** Sesi login yang sama di semua tab. */
const store = new LocalStorageAuthStore("wekanzspace_auth")

export const bf = new BaseForge({
  baseUrl: import.meta.env?.VITE_BASEFORGE_URL,
  projectId: import.meta.env?.VITE_BASEFORGE_PROJECT,
  authStore: store,
})

/** Masuk sebagai pemilik sebuah kunci API pribadi, di luar browser. */
export function connect(server: {
  baseUrl: string
  projectId: string
  key: string
}): Promise<AuthUser> {
  bf.baseUrl = server.baseUrl
  bf.setProject(server.projectId)
  return bf.auth.useApiKey(server.key)
}

export async function signOut() {
  // Bila server tak terjangkau, SDK tetap menghapus sesi di perangkat ini.
  await bf.auth.logout().catch(() => {})
}

/** Terbanyak yang diberikan server dalam satu permintaan. */
const PER_REQUEST = 500

/**
 * Semua record sebuah koleksi, yang terlama lebih dulu. Permintaan pertama
 * memberi tahu jumlahnya; sisanya diambil bersamaan.
 */
export async function loadAll<T>(
  collection: string,
  options: Pick<ListOptions, "filter" | "fields"> = {}
): Promise<T[]> {
  const load = (page: number) =>
    bf
      .collection(collection)
      .getList<T>(page, PER_REQUEST, { sort: "created", ...options })
  const first = await load(1)
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) =>
      load(i + 2)
    )
  )
  return [first, ...rest].flatMap(({ items }) => items)
}

/**
 * Jalankan banyak perubahan dalam transaksi: sekaligus bila muat, selain itu
 * bertahap dengan urutan yang sama. `onCommit` dipanggil tiap satu tersimpan.
 */
export async function inTransactions(
  requests: BatchRequest[],
  /** Dipanggil dengan banyaknya permintaan yang sudah tersimpan. */
  onCommit?: (done: number) => void
) {
  for (let start = 0; start < requests.length;) {
    // Batas server: 200 operasi dan isi permintaan 10 MB.
    let end = start
    for (let size = 0; end < requests.length; end++) {
      size += JSON.stringify(requests[end]).length
      if (end > start && (end - start === 200 || size > 3_000_000)) break
    }
    await bf.batch(requests.slice(start, end))
    onCommit?.(end)
    start = end
  }
}

const currentUser = () => (store.isValid ? store.user : null)

export function useCurrentUser(): AuthUser | null {
  return useSyncExternalStore(
    (listener) => store.onChange(listener),
    currentUser
  )
}

/** Menjalankan `callback` setiap kali pengguna yang login berganti atau keluar. */
export function onUserChange(callback: (previousId: string) => void) {
  let current = currentUser()?.id
  store.onChange(() => {
    const next = currentUser()?.id
    if (next === current) return
    const previous = current
    current = next
    if (previous) callback(previous)
  })
}

/** `fetch` dengan sesi login pengguna ini. */
export async function fetchAsUser(url: string, init: RequestInit = {}) {
  const send = () =>
    fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${store.token}` },
    })
  const response = await send()
  if (response.status !== 401) return response
  await bf.auth.refresh()
  return send()
}

/** Mengambil file privat. Tag <img> tidak bisa mengirim token login sendiri. */
export async function fetchPrivateFile(url: string): Promise<Blob> {
  const response = await fetchAsUser(url)
  if (!response.ok) {
    throw new ClientResponseError(
      response.status,
      `Couldn’t load the file (${response.status})`
    )
  }
  return response.blob()
}

/** Tautan di email kembali ke halaman `path` aplikasi ini. */
export const returnTo = (path: string) => ({
  redirectTo: new URL(path, window.location.origin).href,
})

const messages: Record<string, string> = {
  INVALID_CREDENTIALS: "Incorrect email or password.",
  INVALID_PASSWORD: "Your current password is incorrect.",
  EMAIL_TAKEN: "This email is already registered. Please log in.",
  SESSION_EXPIRED: "Your session has expired. Please log in again.",
}

export function errorMessage(error: unknown): string {
  if (error instanceof ClientResponseError) {
    if (error.code && messages[error.code]) return messages[error.code]
    if (error.status === 0) return "Couldn’t connect to the server."
    if (error.status === 429) return "Too many attempts. Please wait a moment."
  }
  return error instanceof Error
    ? // Nomor operasi di dalam batch tidak berarti bagi pengguna.
      error.message.replace(/^requests\[\d+\]: /, "")
    : "Something went wrong."
}

export const showError = (error: unknown) =>
  device.showError(errorMessage(error))
