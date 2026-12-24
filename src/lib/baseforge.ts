import { useSyncExternalStore } from "react"
import {
  BaseForge,
  ClientResponseError,
  LocalStorageAuthStore,
  type AuthUser,
} from "@wekanz/baseforge"
import { ConflictError } from "./auto-saver"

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

const STORAGE_KEY = "wekanzspace_auth"

/** Sesi login yang sama di semua tab. */
class SharedAuthStore extends LocalStorageAuthStore {
  /** Refresh terakhir gagal karena jaringan, bukan karena sesinya ditolak. */
  keepSession = false

  constructor() {
    super(STORAGE_KEY)
    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY || event.key === null) this.reload()
    })
  }

  reload() {
    this._token = ""
    this._refreshToken = ""
    this._user = null
    this.load()
    this.notify()
  }

  override clear() {
    // SDK mengosongkan sesi setiap kali refresh gagal, termasuk saat internet
    // putus. Pengguna tidak boleh keluar hanya karena itu.
    if (this.keepSession) {
      this.keepSession = false
      return
    }
    super.clear()
  }
}

const store = new SharedAuthStore()

export const bf = new BaseForge({
  baseUrl: import.meta.env.VITE_BASEFORGE_URL,
  projectId: import.meta.env.VITE_BASEFORGE_PROJECT,
  authStore: store,
})

// Refresh token hanya berlaku sekali. Tanpa kunci antar-tab, dua tab yang
// memakainya bersamaan membuat salah satunya ditolak dan pengguna keluar.
const refresh = bf.auth.refresh.bind(bf.auth)
bf.auth.refresh = () => {
  const stale = store.refreshToken
  return navigator.locks.request("wekanzspace-refresh", async () => {
    store.keepSession = false
    store.reload()
    if (store.user && store.refreshToken && store.refreshToken !== stale) {
      return {
        user: store.user,
        accessToken: store.token,
        refreshToken: store.refreshToken,
        expiresIn: 0,
      }
    }
    try {
      return await refresh()
    } catch (error) {
      store.keepSession =
        error instanceof ClientResponseError &&
        (error.status === 0 || error.status === 429 || error.status >= 500)
      throw error
    }
  })
}

export async function signOut() {
  store.keepSession = false
  // Bila server tak terjangkau, SDK tetap menghapus sesi di perangkat ini.
  await bf.auth.logout().catch(() => {})
  store.keepSession = false
  store.clear()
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

/** Mengambil file privat. Tag <img> tidak bisa mengirim token login sendiri. */
export async function fetchPrivateFile(url: string): Promise<Blob> {
  const get = () =>
    fetch(url, { headers: { Authorization: `Bearer ${store.token}` } })
  let response = await get()
  if (response.status === 401) {
    await bf.auth.refresh()
    response = await get()
  }
  if (!response.ok) {
    throw new ClientResponseError(
      response.status,
      `File gagal dimuat (${response.status})`
    )
  }
  return response.blob()
}

/** Meminta email dengan tautan yang kembali ke aplikasi ini. */
export async function requestEmail(
  kind: "request-verification" | "request-password-reset",
  email: string,
  returnTo: string
) {
  let response: Response
  try {
    response = await fetch(`${bf.baseUrl}/api/p/${bf.projectId}/auth/${kind}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        redirectTo: new URL(returnTo, window.location.origin).href,
      }),
    })
  } catch {
    throw new ClientResponseError(0, "Network request failed")
  }
  if (!response.ok) {
    throw new ClientResponseError(response.status, response.statusText)
  }
}

const messages: Record<string, string> = {
  INVALID_CREDENTIALS: "Email atau kata sandi salah.",
  INVALID_PASSWORD: "Kata sandi sekarang tidak cocok.",
  EMAIL_TAKEN: "Email ini sudah terdaftar. Silakan masuk.",
  SESSION_EXPIRED: "Sesi berakhir. Silakan masuk lagi.",
}

export function errorMessage(error: unknown): string {
  if (error instanceof ClientResponseError) {
    if (error.code && messages[error.code]) return messages[error.code]
    if (error.status === 0) return "Tidak bisa terhubung ke server."
    if (error.status === 429)
      return "Terlalu banyak percobaan. Tunggu sebentar."
  }
  return error instanceof Error ? error.message : "Terjadi kesalahan."
}
