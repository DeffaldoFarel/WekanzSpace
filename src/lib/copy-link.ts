import { toast } from "sonner"

/** Salin alamat halaman, atau satu blok di dalamnya. */
export const copyLink = (page: string, block?: string) =>
  copyUrl(`${location.origin}/p/${page}${block ? `#${block}` : ""}`)

export async function copyUrl(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    toast.success("Tautan disalin.")
  } catch {
    toast.error("Browser tidak mengizinkan menyalin.", { description: url })
  }
}
