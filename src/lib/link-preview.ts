import { queryOptions } from "@tanstack/react-query"
import { bf } from "./baseforge"

export type LinkPreview = {
  title: string
  description: string
  image: string
  icon: string
  /** Situsnya mengizinkan isinya disematkan. */
  frame: boolean
}

/** Alamat lengkap, hanya https: gambar http ditolak browser saat online. */
function resolve(link: string, base: string) {
  if (!link) return ""
  try {
    const url = new URL(link, base)
    if (url.protocol === "http:") url.protocol = "https:"
    return url.protocol === "https:" ? url.href : ""
  } catch {
    return ""
  }
}

/** Null bila situsnya tidak bisa dibaca; gagal bila servernya yang tidak ada. */
async function fetchPreview(url: string): Promise<LinkPreview | null> {
  const { result } = await bf.functions.execute<LinkPreview | null>(
    "link_preview",
    { url }
  )
  if (!result) return null
  return {
    ...result,
    image: resolve(result.image, url),
    icon: resolve(result.icon || "/favicon.ico", url),
  }
}

export const linkPreview = (url: string) =>
  queryOptions({
    queryKey: ["link-preview", url],
    queryFn: () => fetchPreview(url),
    staleTime: Infinity,
    retry: false,
  })
