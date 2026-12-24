import { toast } from "sonner"

/** Salin alamat halaman, atau satu blok di dalamnya. */
export async function copyLink(page: string, block?: string) {
  const url = `${location.origin}/p/${page}${block ? `#${block}` : ""}`
  try {
    await navigator.clipboard.writeText(url)
    toast.success("Tautan disalin.")
  } catch {
    toast.error("Browser tidak mengizinkan menyalin.", { description: url })
  }
}
