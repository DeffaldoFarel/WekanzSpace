import { toast } from "sonner"
import { inNativeApp, sendFile } from "./native-app"

/** Kode di folder ini juga dipakai server MCP, yang tidak punya layar. */
export const inBrowser = typeof window !== "undefined"

/** Yang dilakukan lewat browser. Di luar browser, isinya diganti pemakainya. */
export const device = {
  showError: (message: string) => {
    toast.error(message)
  },
  openLink: (url: string) => {
    window.open(url, "_blank", "noopener")
  },
  copyText: (text: string) => navigator.clipboard.writeText(text),
  saveFile: (name: string, data: BlobPart) => {
    const blob = data instanceof Blob ? data : new Blob([data])
    if (inNativeApp) {
      void sendFile(name, blob)
      return
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  },
}
