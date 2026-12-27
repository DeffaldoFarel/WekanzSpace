import { movePageButton } from "./button-steps"
import { formatRange } from "./calendar"
import { CONTROL, controlText, moveControl, readControl } from "./controls"
import { parseCards } from "./dashboard"
import type { Blocks } from "./documents"
import { FILE_SCHEME, fileName, isFileUrl } from "./file-ref"
import { moveFormula } from "./formula"

export { FILE_SCHEME }

/** Tautan `@` ke halaman lain. Judulnya selalu dibaca dari halamannya. */
export const PAGE_LINK = "pageLink"

/** Tanggal di tengah tulisan, bisa dengan pengingat. */
export const DATE = "dateMention"

/** Blok buatan sendiri, selain bawaan editor. */
export const CALLOUT = "callout"
export const TOC = "toc"
/** Garis pemisah, dan jenis-jenisnya. */
export const DIVIDER = "divider"
export const DIVIDER_STYLES = {
  thin: "Thin",
  thick: "Thick",
  dashed: "Dashed",
  dotted: "Dotted",
  wavy: "Wavy",
  dots: "Three dots",
}
export type DividerStyle = keyof typeof DIVIDER_STYLES
export const DATABASE = "database"
export const BUTTON = "actionButton"
export const DASHBOARD = "dashboard"
/** Kartu pratinjau sebuah tautan, dan isi tautan yang tampil langsung. */
export const BOOKMARK = "bookmark"
export const EMBED = "embed"
/** Blok yang isinya tulisan biasa. */
export const WRITING_BLOCKS = [
  "paragraph",
  "heading",
  "quote",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
]
/** Kolom berdampingan: sebuah deret berisi dua kolom atau lebih. */
export const COLUMNS = "columnList"
export const COLUMN = "column"
/** Deret tab dan isi masing-masing tabnya. */
export const TABS = "tabs"
export const TAB = "tab"
/** Isi yang sama di beberapa tempat, disimpan di halaman tersembunyi. */
export const SYNCED = "syncedBlock"
/** Rumus LaTeX sebagai blok dan di tengah kalimat, serta diagram Mermaid. */
export const MATH_BLOCK = "mathBlock"
export const MATH = "math"
export const DIAGRAM = "diagram"
/** Rumus seperti di kolom tabel, di tengah tulisan; dan isian untuknya. */
export const FORMULA = "formula"
export { CONTROL }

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

export const visitNodes = (
  blocks: Blocks,
  callback: (node: Record<string, unknown>) => void
) => visit(blocks, callback)

/** Salinan `blocks`, dengan bagian yang diberi penggantinya oleh `replace`. */
export function mapNodes(
  blocks: Blocks,
  replace: (node: Record<string, unknown>) => unknown
): Blocks {
  const map = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(map)
    if (!isNode(value)) return value
    return (
      replace(value) ??
      Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, map(item)])
      )
    )
  }
  return map(blocks) as Blocks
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
    if (!isFileUrl(url) || found.has(url)) return
    found.set(url, {
      url,
      name: typeof name === "string" && name ? name : fileName(url),
    })
  })
  return [...found.values()]
}

/** ID synced block yang tampil di `blocks`, masing-masing sekali. */
export function syncedRefs(blocks: Blocks): string[] {
  const found = new Set<string>()
  visit(blocks, ({ type, props }) => {
    if (type !== SYNCED) return
    const { syncedId } = props as Node
    if (syncedId) found.add(String(syncedId))
  })
  return [...found]
}

/** Tabel dan synced block yang tampil sebagai blok, masing-masing sekali. */
export type ShownRefs = { tables: string[]; synced: string[] }

export function shownRefs(blocks: Blocks): ShownRefs {
  const tables = new Set<string>()
  visit(blocks, ({ type, props }) => {
    if (type !== DATABASE) return
    const { databaseId } = props as Node
    if (databaseId) tables.add(String(databaseId))
  })
  return { tables: [...tables], synced: syncedRefs(blocks) }
}

/** Apakah `blocks` menampilkan tabel `id`, sendiri atau di ringkasan? */
export function showsTable(blocks: Blocks, id: string): boolean {
  let found = false
  visit(blocks, ({ type, props }) => {
    if (type === DATABASE) found ||= (props as Node).databaseId === id
    if (type === DASHBOARD) {
      found ||= parseCards((props as Node).cards).some((c) => c.table === id)
    }
  })
  return found
}

/**
 * Ganti tiap synced block dengan isinya. Yang isinya tidak ada, atau yang
 * memuat dirinya sendiri, dihilangkan.
 */
export function inlineSynced(
  blocks: Blocks,
  contents: ReadonlyMap<string, Blocks>,
  outer: string[] = []
): Blocks {
  return (blocks as Node[]).flatMap((block): Node[] => {
    if (block.type !== SYNCED) {
      const children = (block.children ?? []) as Blocks
      return [{ ...block, children: inlineSynced(children, contents, outer) }]
    }
    const id = String((block.props as Node).syncedId)
    if (outer.includes(id)) return []
    const inside = contents.get(id) ?? []
    return inlineSynced(inside, contents, [...outer, id]) as Node[]
  }) as Blocks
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
 * Mermaid, isi kolom ditulis berurutan, dan tab menjadi judul bagian. Rumus
 * dibiarkan (markdown-math.ts), dan synced block sudah diganti lebih dulu.
 */
export function plainBlocks(blocks: Blocks): Blocks {
  return (blocks as Node[]).flatMap((original): Node[] => {
    const block = original.content
      ? { ...original, content: plainDates(original.content) }
      : original
    const children = plainBlocks((block.children ?? []) as Blocks)
    const props = (block.props ?? {}) as Node
    // Tombol tidak ada gunanya di luar aplikasi.
    if (
      [TOC, BUTTON, COLUMNS, COLUMN, TABS, SYNCED].includes(String(block.type))
    ) {
      return children as Node[]
    }
    if (block.type === TAB) {
      const text = { type: "text", text: props.title || "Untitled", styles: {} }
      const heading = { type: "heading", props: { level: 3 }, content: [text] }
      return [{ ...heading, children: [] }, ...(children as Node[])]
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
  // Rumusnya sudah dihitung lebih dulu (page-formulas.ts) saat diekspor.
  if (value.type === CONTROL || value.type === FORMULA) {
    const text = value.type === CONTROL && controlText(readControl(value.props))
    return { type: "text", text: text || "", styles: {} }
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
    if (text && value.type === TAB) {
      const props = value.props as Node
      return {
        ...value,
        props: { ...props, title: text(String(props.title ?? "")) },
        children: rewrite(value.children),
      }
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
      return { ...value, props: movePageButton(value.props, database) }
    }
    if (database && value.type === FORMULA) {
      const props = value.props as Node
      const formula = moveFormula(String(props.formula ?? ""), database)
      return { ...value, props: { ...props, formula } }
    }
    if (database && value.type === CONTROL) {
      const control = moveControl(
        readControl(value.props),
        database,
        (formula) => moveFormula(formula, database)
      )
      return { ...value, props: { ...(value.props as Node), ...control } }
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
        file && key === "url" && isFileUrl(item) ? file(item) : rewrite(item),
      ])
    )
  }
  return rewrite(blocks) as Blocks
}
