import { formatRange } from "./calendar"
import { parseCards } from "./dashboard"
import type { Blocks } from "./documents"

/** Alamat file yang diunggah: `wekanz-file:<id record>/<nama file>`. */
export const FILE_SCHEME = "wekanz-file:"

/** Tautan `@` ke halaman lain. Judulnya selalu dibaca dari halamannya. */
export const PAGE_LINK = "pageLink"

/** Tanggal di tengah tulisan, bisa dengan pengingat. */
export const DATE = "dateMention"

/** Blok buatan sendiri, selain bawaan editor. */
export const CALLOUT = "callout"
export const TOC = "toc"
export const DATABASE = "database"
export const BUTTON = "actionButton"
export const DASHBOARD = "dashboard"
/** Kartu pratinjau sebuah tautan, dan isi tautan yang tampil langsung. */
export const BOOKMARK = "bookmark"
export const EMBED = "embed"
/** Kolom berdampingan: sebuah deret berisi dua kolom atau lebih. */
export const COLUMNS = "columnList"
export const COLUMN = "column"
/** Rumus LaTeX sebagai blok dan di tengah kalimat, serta diagram Mermaid. */
export const MATH_BLOCK = "mathBlock"
export const MATH = "math"
export const DIAGRAM = "diagram"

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
export function linkedPage(href: unknown): string | undefined {
  if (typeof href !== "string") return undefined
  const origin = globalThis.location?.origin
  const path = origin && href.startsWith(origin + "/")
  return (path ? href.slice(origin.length) : href).match(
    /^\/p\/([\w-]+)\/?(?:#[\w-]*)?$/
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

/**
 * Ubah blok buatan sendiri menjadi blok biasa, untuk dibaca di luar aplikasi.
 * Daftar isi dan tombol dihilangkan, tabel dan ringkasan menjadi tautan ke
 * tabelnya, kartu dan sematan menjadi tautan biasa, diagram menjadi kode
 * Mermaid, dan isi kolom ditulis berurutan. Rumus dibiarkan (markdown-math.ts).
 */
export function plainBlocks(blocks: Blocks): Blocks {
  return (blocks as Node[]).flatMap((original): Node[] => {
    const block = original.content
      ? { ...original, content: plainDates(original.content) }
      : original
    const children = plainBlocks((block.children ?? []) as Blocks)
    const props = (block.props ?? {}) as Node
    // Tombol tidak ada gunanya di luar aplikasi.
    if ([TOC, BUTTON, COLUMNS, COLUMN].includes(String(block.type))) {
      return children as Node[]
    }
    if (block.type === DATABASE) {
      if (!props.databaseId) return []
      const link = { type: PAGE_LINK, props: { pageId: props.databaseId } }
      return [{ type: "paragraph", props: {}, content: [link], children }]
    }
    if (block.type === DASHBOARD) {
      const tables = new Set(parseCards(props.cards).map((card) => card.table))
      return [...tables].map((pageId) => ({
        type: "paragraph",
        props: {},
        content: [{ type: PAGE_LINK, props: { pageId } }],
        children: [],
      }))
    }
    if (block.type === BOOKMARK || block.type === EMBED) {
      if (!props.url) return []
      const text = { type: "text", text: props.title || props.url, styles: {} }
      const link = { type: "link", href: props.url, content: [text] }
      return [{ type: "paragraph", props: {}, content: [link], children }]
    }
    if (block.type === DIAGRAM) {
      const code = { type: "codeBlock", props: { language: "mermaid" } }
      return [{ ...block, ...code, children }]
    }
    if (block.type === CALLOUT) {
      const content = Array.isArray(block.content) ? block.content : []
      const icon = { type: "text", text: `${props.icon ?? "💡"} `, styles: {} }
      return [
        { type: "quote", props: {}, content: [icon, ...content], children: [] },
        ...(children as Node[]),
      ]
    }
    return [{ ...block, children }]
  }) as Blocks
}

function plainDates(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plainDates)
  if (!isNode(value)) return value
  if (value.type === DATE) {
    const { date } = value.props as Node
    return { type: "text", text: formatRange(String(date)), styles: {} }
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, plainDates(item)])
  )
}

type Rewrite = {
  text?: (text: string) => string
  file?: (url: string) => string
  /** Pengganti ID tabel dan template di blok tabel, ringkasan, dan tombol. */
  database?: (id: string) => string
  /** Pengganti tautan ke halaman, baik `@` maupun tautan biasa. */
  page?: (id: string, original: Node) => Node
}

/** Salinan `blocks` dengan bagian-bagian di atas yang diganti. */
export function rewriteBlocks(
  blocks: Blocks,
  { text, file, database, page }: Rewrite
): Blocks {
  const rewrite = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(rewrite)
    if (!isNode(value)) return value
    // "{day}" di rumus dan diagram adalah kodenya, bukan isian template.
    if (value.type === MATH) return value
    if (value.type === MATH_BLOCK || value.type === DIAGRAM) {
      return { ...value, children: rewrite(value.children) }
    }
    if (text && value.type === "text" && typeof value.text === "string") {
      return { ...value, text: text(value.text) }
    }
    if (database && value.type === DATABASE) {
      const props = value.props as Node
      return {
        ...value,
        props: { ...props, databaseId: database(String(props.databaseId)) },
      }
    }
    if (database && value.type === DASHBOARD) {
      const props = value.props as Node
      const cards = parseCards(props.cards).map((card) => ({
        ...card,
        table: database(card.table),
      }))
      return { ...value, props: { ...props, cards: JSON.stringify(cards) } }
    }
    if (database && value.type === BUTTON) {
      const props = value.props as Node
      const [target, source] = [props.target, props.source].map((id) =>
        id ? database(String(id)) : id
      )
      return { ...value, props: { ...props, target, source } }
    }
    if (page && value.type === PAGE_LINK) {
      return page(String((value.props as Node).pageId), value)
    }
    if (page && value.type === "link") {
      const id = linkedPage(value.href)
      if (id) return page(id, value)
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        file &&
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
