import { useEffect, useSyncExternalStore } from "react"
import { useRouter } from "@tanstack/react-router"
import { bf, fetchAsUser } from "./baseforge"
import { askApp, inNativeApp, tellApp } from "./native-app"

// Pengingat sebagai pemberitahuan di aplikasi Android. Yang mengirimnya server
// (mcp/gateway/reminders.ts), lewat Google.

/** Aplikasi versi pertama belum bisa menerimanya. */
export const canPush =
  inNativeApp && /\bWekanzSpace\/(\d+\.[1-9]|[2-9])/.test(navigator.userAgent)

/** Berisi akun yang menyalakannya di ponsel ini. */
const KEY = "wekanzspace_push"
const listeners = new Set<() => void>()
function remember(user: string | undefined) {
  if (user) localStorage.setItem(KEY, user)
  else localStorage.removeItem(KEY)
  listeners.forEach((listener) => listener())
}
const isOn = () =>
  canPush && !!bf.auth.user && localStorage.getItem(KEY) === bf.auth.user.id

export const usePush = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, isOn)

async function call(method: string, path: string, device: string) {
  const response = await fetchAsUser(`/oauth/devices${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ device }),
  })
  // Tanpa server MCP, alamat ini dijawab halaman websitenya.
  const answer = await response.json().catch(() => undefined)
  if (!response.ok || !answer) {
    throw new Error(
      answer?.error_description ??
        "Notifications aren’t available on this server."
    )
  }
}

const REASONS: Record<string, string> = {
  denied:
    "Allow notifications for WekanzSpace in your phone’s settings, then try again.",
  failed: "This phone couldn’t reach Google. Check your connection.",
}

/** Alamat ponsel ini di Google; izinnya diminta bila belum ada. */
async function thisPhone(): Promise<string> {
  const { device, error } = await askApp("notify")
  if (!device) throw new Error(REASONS[error ?? "failed"] ?? REASONS.failed)
  return device
}

export async function turnOnPush() {
  await call("POST", "", await thisPhone())
  remember(bf.auth.user!.id)
}

export async function testPush() {
  await call("POST", "/test", await thisPhone())
}

export async function turnOffPush() {
  if (!isOn()) return
  const device = await thisPhone().catch(() => undefined)
  if (device) await call("DELETE", "", device)
  tellApp({ type: "forget" })
  remember(undefined)
}

/** Dipasang sekali, di kerangka aplikasinya. */
export function usePhoneNotices() {
  const { history } = useRouter()
  useEffect(() => {
    // Alamatnya bisa berganti, jadi diserahkan lagi setiap aplikasinya dibuka.
    if (isOn()) void turnOnPush().catch(() => {})
    /** Pemberitahuan yang ditekan membuka halamannya tanpa memuat ulang. */
    const onOpen = (event: Event) => {
      event.preventDefault()
      history.push((event as CustomEvent<string>).detail)
    }
    window.addEventListener("appopen", onOpen)
    return () => window.removeEventListener("appopen", onOpen)
  }, [history])
}
