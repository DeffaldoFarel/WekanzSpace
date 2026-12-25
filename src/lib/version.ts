import { useEffect } from "react"
import { toast } from "sonner"
import { errorMessage } from "./baseforge"
import { saveEverything } from "./documents"

// Keduanya diisi vite.config.ts dari package.json; nomornya naik setiap deploy.
declare const __APP_VERSION__: string
export const VERSION = __APP_VERSION__
const VERSION_FILE = "/version.json"

const CHECK_EVERY = 30 * 60_000

/** Versi yang terpasang di server; undefined bila tidak bisa diketahui. */
async function installedVersion(): Promise<string | undefined> {
  try {
    const response = await fetch(VERSION_FILE, { cache: "no-store" })
    const { version } = (await response.json()) as { version?: unknown }
    return typeof version === "string" ? version : undefined
  } catch {
    // Sedang offline, atau server dev yang tidak punya berkas ini.
    return
  }
}

async function reload() {
  try {
    await saveEverything()
    window.location.reload()
  } catch (error) {
    toast.error(errorMessage(error))
  }
}

/** Tab yang dibiarkan terbuka memakai versi lama sampai dimuat ulang. */
export function useNewVersion() {
  useEffect(() => {
    let told = VERSION
    const check = async () => {
      if (document.visibilityState !== "visible") return
      const version = await installedVersion()
      if (!version || version === told) return
      told = version
      // Versinya bisa juga dikembalikan ke yang sedang dipakai tab ini.
      if (version === VERSION) {
        toast.dismiss("new-version")
        return
      }
      toast.info("A new version is available.", {
        id: "new-version",
        duration: Infinity,
        action: {
          label: "Reload",
          onClick: (event) => {
            // Tetap tampil bila ada yang belum tersimpan.
            event.preventDefault()
            void reload()
          },
        },
      })
    }
    const onVisible = () => void check()
    const timer = setInterval(onVisible, CHECK_EVERY)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])
}
