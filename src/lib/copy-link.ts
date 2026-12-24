import { toast } from "sonner"

/** Salin alamat halaman, atau satu blok di dalamnya. */
export const copyLink = (page: string, block?: string) =>
  copyUrl(`${location.origin}/p/${page}${block ? `#${block}` : ""}`)

export async function copyUrl(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    toast.success("Link copied.")
  } catch {
    toast.error("Your browser didn’t allow copying.", { description: url })
  }
}
