import type { Blocks } from "./documents"

/** Alamat file yang diunggah: `wekanz-file:<id record>/<nama file>`. */
export const FILE_SCHEME = "wekanz-file:"

/** Tautan `@` ke halaman lain. Judulnya selalu dibaca dari halamannya. */
export const PAGE_LINK = "pageLink"

type Node = Record<string, unknown>
const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** Kunjungi setiap blok, isi baris, dan sel tabel. */
function visit(value: unknown, callback: (node: Node) => void) {
  if (Array.isArray(value)) value.forEach((item) => visit(item, callback))
  else if (isNode(value)) {
    callback(value)
    Object.values(value).forEach((item) => visit(item, callback))
  }
}

/** ID halaman dari tautan biasa ke aplikasi ini, misalnya hasil menempel URL. */
function linkedPage(href: unknown): string | undefined {
  if (typeof href !== "string") return undefined
  const origin = globalThis.location?.origin
  const path = origin && href.startsWith(origin + "/")
  return (path ? href.slice(origin.length) : href).match(
    /^\/p\/([\w-]+)\/?$/
  )?.[1]
}

export type FileRef = { url: string; name: string }

/** File unggahan yang dipakai di halaman, masing-masing sekali. */
export function fileRefs(blocks: Blocks): FileRef[] {
  const found = new Map<string, FileRef>()
  visit(blocks, ({ url, name }) => {
    if (typeof url !== "string" || !url.startsWith(FILE_SCHEME)) return
    if (found.has(url)) return
    const stored = decodeURIComponent(url.slice(url.indexOf("/") + 1))
    found.set(url, {
      url,
      name: typeof name === "string" && name ? name : stored,
    })
  })
  return [...found.values()]
}

/** Halaman yang belum ditulisi: hanya paragraf kosong. */
export const isBlank = (blocks: Blocks) =>
  (blocks as Node[]).every(
    ({ type, content, children }) =>
      type === "paragraph" &&
      (!Array.isArray(content) || content.length === 0) &&
      (!Array.isArray(children) || children.length === 0)
  )

type Rewrite = {
  file: (url: string) => string
  /** Pengganti tautan ke halaman; `text` adalah tulisan tautan biasa. */
  page: (id: string, original: Node) => Node
}

/** Salinan `blocks` dengan alamat file dan tautan halaman yang diganti. */
export function rewriteBlocks(blocks: Blocks, { file, page }: Rewrite): Blocks {
  const rewrite = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(rewrite)
    if (!isNode(value)) return value
    if (value.type === PAGE_LINK) {
      return page(String((value.props as Node).pageId), value)
    }
    if (value.type === "link") {
      const id = linkedPage(value.href)
      if (id) return page(id, value)
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        key === "url" &&
        typeof item === "string" &&
        item.startsWith(FILE_SCHEME)
          ? file(item)
          : rewrite(item),
      ])
    )
  }
  return rewrite(blocks) as Blocks
}
