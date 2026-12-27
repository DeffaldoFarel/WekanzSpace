import {
  BOOKMARK,
  BUTTON,
  CALLOUT,
  COLUMN,
  COLUMNS,
  DASHBOARD,
  DATABASE,
  DIAGRAM,
  DIVIDER,
  DIVIDER_STYLES,
  EMBED,
  MATH_BLOCK,
  SYNCED,
  TAB,
  TABS,
  TOC,
} from "./blocks"
import { listCards } from "./dashboard"
import type { Blocks } from "./documents"
import {
  isNode,
  plainText,
  readAttributes,
  readTag,
  readText,
  textNode,
  tidy,
  writeAttributes,
  writeText,
  type Attributes,
  type Node,
  type Tag,
} from "./markdown-text"
import { newId } from "./table"

// Isi halaman dari dan ke Markdown, untuk agen AI lewat MCP. Tiap baris adalah
// satu blok, isi di dalam blok menjorok satu tab, dan blok buatan sendiri
// ditulis sebagai tag. Warna dan perataan ditulis di ujung baris: {color="red"}.

export class MarkdownError extends Error {}

type WriteOptions = {
  /** Judul halaman atau tabel yang ditautkan. */
  title?: (page: string) => string | undefined
  /** Rumus dengan nama kolomnya, dan hasilnya. */
  formula?: (props: Node) => { source: string; result: string }
}

const EMPTY = "<empty-block/>"

/** Nama pengaturan blok di Markdown, dan nilainya yang tidak perlu ditulis. */
const LOOK = {
  textColor: ["color", "default"],
  backgroundColor: ["background", "default"],
  textAlignment: ["align", "left"],
} as const

/** Nilai bawaan pengaturan blok; menulisnya tidak mengubah apa pun. */
const DEFAULTS: Record<string, unknown> = {
  textColor: "default",
  backgroundColor: "default",
  textAlignment: "left",
  checked: false,
  isToggleable: false,
  start: 1,
  width: 1,
  height: 0,
  loaded: false,
  viewType: "table",
  action: "page",
  colspan: 1,
  rowspan: 1,
}

const propsOf = (block: Node) => (block.props ?? {}) as Node
const childrenOf = (block: Node) =>
  Array.isArray(block.children) ? (block.children as Node[]) : []

/** Pengaturan yang memang diatur. */
const setProps = (props: Node): Node =>
  Object.fromEntries(
    Object.entries(props)
      .filter(
        ([key, value]) =>
          value !== undefined &&
          value !== null &&
          value !== "" &&
          value !== DEFAULTS[key]
      )
      .sort(([a], [b]) => a.localeCompare(b))
  )

const cellsOf = (block: Node): Node[][] => {
  const { rows = [] } = (block.content ?? {}) as { rows?: Node[] }
  return rows.map(({ cells }) =>
    (cells as unknown[]).map((cell) =>
      isNode(cell) && cell.type === "tableCell" ? cell : { content: cell }
    )
  )
}

const PLAIN = ["codeBlock", MATH_BLOCK, DIAGRAM]
const HAS_TEXT = [
  "paragraph",
  "heading",
  "quote",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
  CALLOUT,
]

/** `blocks` tanpa ID dan bagian yang tidak berarti, untuk dibandingkan. */
export function comparable(blocks: Blocks): unknown[] {
  const list = blocks as Node[]
  return list.map((block, index) => {
    const { type } = block
    const props = setProps(propsOf(block))
    // Editor hanya memakai nomor awal dari butir pertama.
    if (list[index - 1]?.type === "numberedListItem") delete props.start
    let content: unknown = null
    if (type === "table") {
      const {
        columnWidths = [],
        headerRows,
        headerCols,
      } = (block.content ?? {}) as Node & { columnWidths?: unknown[] }
      content = {
        widths: writeWidths(columnWidths),
        headerRows: headerRows || 0,
        headerCols: headerCols || 0,
        rows: cellsOf(block).map((row) =>
          row.map((cell) => [tidy(cell.content), setProps(propsOf(cell))])
        ),
      }
    } else if (PLAIN.includes(String(type))) content = plainText(block.content)
    else if (HAS_TEXT.includes(String(type))) content = tidy(block.content)
    return {
      type,
      props,
      content,
      children: comparable(childrenOf(block) as Blocks),
    }
  })
}

// ── Menulis ──────────────────────────────────────────────────────────────────

const lookOf = (props: Node) =>
  Object.fromEntries(
    Object.entries(LOOK).map(([key, [name, usual]]) => [
      name,
      props[key] === usual ? undefined : props[key],
    ])
  )

/** Pengaturan di ujung baris. */
function suffix(values: Record<string, unknown>) {
  const text = writeAttributes(values).trim()
  return text && ` {${text}}`
}
const SUFFIX = / ?(?<!\\)\{([\w-]+="[^"{}]*"(?: [\w-]+="[^"{}]*")*)\}$/

const indent = (lines: string[]) => lines.map((line) => line && `\t${line}`)

const writeWidths = (widths: unknown[]) =>
  widths.some(Boolean) ? widths.map((w) => w ?? "").join(",") : ""

function writeTable(block: Node, options: WriteOptions): string[] {
  const {
    columnWidths = [],
    headerRows,
    headerCols,
  } = (block.content ?? {}) as Node & { columnWidths?: unknown[] }
  const rows = cellsOf(block).map((row) => {
    const cells = row.map((cell) => {
      const { colspan, rowspan, ...look } = setProps(propsOf(cell))
      const text = guarded(writeText(cell.content, { ...options, cell: true }))
      return `${text}${suffix({ ...lookOf(look), colspan, rowspan })}`.trim()
    })
    return `| ${cells.join(" | ")} |`
  })
  const width = cellsOf(block)[0]?.length ?? 0
  if (headerRows) rows.splice(1, 0, `|${" --- |".repeat(width)}`)
  const settings = suffix({
    ...lookOf(propsOf(block)),
    widths: writeWidths(columnWidths),
    "header-rows": Number(headerRows) > 1 ? headerRows : undefined,
    "header-cols": headerCols || undefined,
  }).trim()
  return settings ? [...rows, settings] : rows
}

/** Tulisan yang kebetulan berakhir seperti pengaturan. */
const guarded = (text: string) =>
  text.replace(SUFFIX, (match) => match.replace("{", "\\{"))

function writeFence(info: string, source: string): string[] {
  const longest = Math.max(
    2,
    ...[...source.matchAll(/`+/g)].map(([run]) => run.length)
  )
  const fence = "`".repeat(longest + 1)
  return [`${fence}${info}`, ...source.split("\n"), fence]
}

/**
 * Tag untuk blok yang pengaturannya terlalu panjang untuk dibaca. Isi lengkapnya
 * diambil lagi dari blok ber-ID itu saat dibaca kembali.
 */
const writeHidden = (
  tag: string,
  block: Node,
  shown: Record<string, unknown> = {}
) =>
  `<${tag}${writeAttributes(
    block.id ? { ...shown, id: block.id } : { ...shown, ...propsOf(block) }
  )}/>`

/** Blok beserta isinya. `number` adalah nomornya di daftar bernomor. */
function writeBlock(block: Node, options: WriteOptions, number = 1): string[] {
  const props = propsOf(block)
  const look = lookOf(props)
  const text = () => guarded(writeText(block.content, options))
  const children = () => writeList(childrenOf(block), options)
  /** Satu baris dengan awalan, lalu isi di dalamnya. */
  const line = (prefix: string, more: Record<string, unknown> = {}) => [
    `${prefix}${text()}${suffix({ ...look, ...more })}`.trimEnd(),
    ...indent(children()),
  ]
  const single = (written: string | string[]) => [
    ...[written].flat(),
    ...indent(children()),
  ]
  const container = (tag: string, attributes: object, lines: string[]) => [
    `<${tag}${writeAttributes({ ...attributes })}>`,
    ...indent(lines),
    `</${tag}>`,
  ]
  switch (block.type) {
    case "paragraph": {
      const written = text()
      const settings = suffix(look)
      if (!written) {
        const attributes = writeAttributes(look)
        return single(`<empty-block${attributes}/>`)
      }
      return single(plainLine(written) + settings)
    }
    case "heading":
      return line(`${"#".repeat(Number(props.level ?? 1))} `, {
        toggle: props.isToggleable || undefined,
      })
    case "quote":
      return line("> ")
    case "bulletListItem":
      return line("- ")
    case "checkListItem":
      return line(props.checked ? "- [x] " : "- [ ] ")
    case "numberedListItem":
      return line(`${number}. `)
    case "toggleListItem":
      return container("details", look, [
        `<summary>${writeText(block.content, options)}</summary>`,
        ...children(),
      ])
    case "codeBlock": {
      const language = String(props.language ?? "text")
      // Bahasa "mermaid" biasanya berarti diagram.
      const plain = language === "mermaid" ? ' {plain="true"}' : ""
      const name = language === "text" ? "" : language
      return single(writeFence(name + plain, plainText(block.content)))
    }
    case DIAGRAM:
      return single(writeFence("mermaid", plainText(block.content)))
    case MATH_BLOCK: {
      const source = plainText(block.content)
      return single(
        /^\s*\$\$\s*$/m.test(source)
          ? writeFence("math", source)
          : ["$$", ...source.split("\n"), "$$"]
      )
    }
    case DIVIDER: {
      const line = props.line === "thin" ? undefined : props.line
      return single("---" + suffix({ style: line }))
    }
    case "table":
      return single(writeTable(block, options))
    case "image": {
      const { url = "", caption = "", name, previewWidth } = props
      const more = { ...look, name, width: previewWidth }
      const safe =
        /^[^\s()<>\\"]+$/.test(String(url)) && !/[[\]]/.test(String(caption))
      return single(
        safe
          ? `![${writeText(caption)}](${String(url)})${suffix(more)}`
          : `<image${writeAttributes({ url, caption, ...more })}/>`
      )
    }
    case "video":
    case "audio":
    case "file": {
      const { url, caption, name, previewWidth: width } = props
      return single(
        `<${block.type}${writeAttributes({ url, name, caption, width, ...look })}/>`
      )
    }
    case CALLOUT: {
      const written = writeText(block.content, options)
      const inside = childrenOf(block)
      // Baris pertama adalah tulisan sorotannya sendiri.
      const first = written
        ? [plainLine(guarded(written))]
        : inside[0]?.type === "paragraph"
          ? [EMPTY]
          : []
      return container("callout", { icon: props.icon, ...look }, [
        ...first,
        ...children(),
      ])
    }
    case COLUMNS:
      return container("columns", {}, children())
    case COLUMN: {
      const width = props.width === 1 ? undefined : props.width
      return container("column", { width }, children())
    }
    case TABS:
      return container("tabs", {}, children())
    case TAB:
      return container("tab", { title: props.title }, children())
    case TOC:
      return single("<table-of-contents/>")
    case DATABASE: {
      const { databaseId: table, viewId: view, viewType } = props
      return single(
        `<database${writeAttributes({
          table,
          view,
          type: viewType === "table" ? undefined : viewType,
          title: table ? options.title?.(String(table)) : undefined,
        })}/>`
      )
    }
    case SYNCED:
      return single(`<synced${writeAttributes({ page: props.syncedId })}/>`)
    case BOOKMARK:
      return single(
        writeHidden("bookmark", block, { url: props.url, title: props.title })
      )
    case EMBED: {
      const { url, height } = props
      return single(
        `<embed${writeAttributes({ url, height: height || undefined })}/>`
      )
    }
    case BUTTON:
      return single(writeHidden("button", block, { label: props.label }))
    case DASHBOARD: {
      const cards = listCards(props.cards)
      if (!cards || childrenOf(block).length > 0) {
        return single(writeHidden("dashboard", block))
      }
      return container(
        "dashboard",
        {},
        cards.map(
          ({ id, table, view, wide }) =>
            `<card${writeAttributes({
              id,
              table,
              view,
              wide: wide ? true : undefined,
              title: options.title?.(table),
            })}/>`
        )
      )
    }
    default:
      return single(writeHidden("block", block, { type: block.type }))
  }
}

/** Jangan sampai paragraf seperti "- 5 derajat" terbaca sebagai daftar. */
function plainLine(text: string) {
  if (!startsBlock(text)) return text
  return /^\d/.test(text)
    ? text.replace(/^(\d+)/, "$1\\")
    : text.startsWith("\\")
      ? text
      : `\\${text}`
}

function writeList(blocks: Node[], options: WriteOptions): string[] {
  let number = 0
  return blocks.flatMap((block, index) => {
    if (block.type !== "numberedListItem") {
      number = 0
      const lines = writeBlock(block, options)
      // Tanpa baris kosong, dua tabel berurutan terbaca sebagai satu.
      return block.type === "table" && blocks[index - 1]?.type === "table"
        ? ["", ...lines]
        : lines
    }
    // Hanya butir pertama yang menentukan mulai dari berapa.
    const first = blocks[index - 1]?.type !== "numberedListItem"
    number = first ? Number(propsOf(block).start ?? 1) : number + 1
    return writeBlock(block, options, number)
  })
}

const isEmptyLine = (block: Node) =>
  block.type === "paragraph" &&
  tidy(block.content).length === 0 &&
  childrenOf(block).length === 0

/** Baris kosong yang selalu disisakan editor di akhir halaman. */
export function trailingBlanks(blocks: Blocks): Node[] {
  const list = blocks as Node[]
  const last = list.findLastIndex((block) => !isEmptyLine(block))
  return list.slice(last + 1)
}

/** Baris kosong di akhir halaman tidak ditulis. */
export function blocksToMarkdown(
  blocks: Blocks,
  options: WriteOptions = {}
): string {
  const list = blocks as Node[]
  const end = list.length - trailingBlanks(blocks).length
  return writeList(list.slice(0, end), options).join("\n")
}

/** Satu blok sendirian, untuk dikenali kembali. */
export const blockToMarkdown = (block: Node) =>
  writeBlock(block, {}, Number(propsOf(block).start ?? 1)).join("\n")

// ── Membaca ──────────────────────────────────────────────────────────────────

const CONTAINERS = ["details", CALLOUT, "columns", "column", "tabs", "tab"]
/** Dengan ID isinya satu baris saja; tanpa itu isinya ditulis di dalamnya. */
const EITHER: Record<string, string> = { synced: "page", dashboard: "id" }
const VOIDS = [
  "card",
  "empty-block",
  "table-of-contents",
  "database",
  "synced",
  "bookmark",
  "embed",
  "button",
  "dashboard",
  "block",
  "image",
  "video",
  "audio",
  "file",
]
const FENCE = /^(`{3,}|~{3,})\s*([^`]*)$/
const IMAGE = /^!\[((?:[^\]\\]|\\.)*)\]\(([^\s()<>]*)\)(?: ?\{([^{}]*)\})?$/

/** Tag yang mengisi satu baris penuh. */
function lineTag(text: string): Tag | undefined {
  const tag = text.startsWith("<") ? readTag(text) : undefined
  return tag?.length === text.length &&
    [...CONTAINERS, ...VOIDS].includes(tag.name)
    ? tag
    : undefined
}

const LINES: [RegExp, (match: RegExpMatchArray) => Node][] = [
  [
    /^(#{1,6})(?:\s+(.*))?$/,
    ([, { length: level }]) => ({ type: "heading", props: { level } }),
  ],
  [/^(>)\s?(.*)$/, () => ({ type: "quote" })],
  [
    /^[-*+]\s+\[([ xX])\](?:\s+(.*))?$/,
    ([, mark]) => ({ type: "checkListItem", props: { checked: mark !== " " } }),
  ],
  [/^([-*+])(?:\s+(.*))?$/, () => ({ type: "bulletListItem" })],
  [
    /^(\d{1,9})[.)](?:\s+(.*))?$/,
    ([, start]) => ({
      type: "numberedListItem",
      props: { start: Number(start) },
    }),
  ],
]
const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/

/** Apakah baris ini terbaca sebagai sesuatu selain paragraf? */
const startsBlock = (text: string) =>
  RULE.test(splitSuffix(text).text) ||
  FENCE.test(text) ||
  IMAGE.test(text) ||
  text === "$$" ||
  text.startsWith("|") ||
  lineTag(text) !== undefined ||
  LINES.some(([pattern]) => pattern.test(text))

function readLook(attributes: Attributes): Node {
  return Object.fromEntries(
    Object.entries(LOOK).flatMap(([key, [name]]) =>
      attributes[name] ? [[key, attributes[name]]] : []
    )
  )
}

const number = (value: string | undefined) =>
  value === undefined || !Number.isFinite(Number(value))
    ? undefined
    : Number(value)

/** Pisahkan tulisan dari pengaturan di ujungnya. */
function splitSuffix(text: string): { text: string; attributes: Attributes } {
  const match = text.match(SUFFIX)
  return match
    ? {
        text: text.slice(0, match.index),
        attributes: readAttributes(` ${match[1]}`),
      }
    : { text, attributes: {} }
}

const width = (space: string) =>
  [...space].reduce((sum, char) => sum + (char === "\t" ? 4 : 1), 0)

class Reader {
  private at = 0
  private readonly lines: string[]
  private readonly known: ReadonlyMap<string, Node>

  constructor(source: string, known: ReadonlyMap<string, Node>) {
    this.lines = source.replace(/\r\n?/g, "\n").split("\n")
    this.known = known
  }

  private fail(message: string, line = this.at): never {
    throw new MarkdownError(`Line ${line + 1}: ${message}`)
  }

  private peek() {
    const line = this.lines[this.at]
    const [space] = line.match(/^[ \t]*/)!
    return {
      space,
      indent: width(space),
      text: line.slice(space.length).replace(/[ \t]+$/, ""),
    }
  }

  /**
   * Blok sampai tag penutup `inside`. Yang `nested` juga berakhir saat
   * jorokannya berkurang; di dalam tag, jorokannya boleh sesukanya.
   */
  read(inside?: string, nested = false): Node[] {
    const blocks: Node[] = []
    let level: number | undefined
    for (; this.at < this.lines.length;) {
      const { indent, text } = this.peek()
      if (!text) {
        this.at++
        continue
      }
      const tag = lineTag(text)
      if (!tag) this.refuseInline(text)
      if (tag?.name === "card" && inside !== "dashboard") {
        this.fail("<card> belongs directly in a <dashboard>.")
      }
      if (tag?.closing) {
        if (tag.name === inside) return blocks
        this.fail(`</${tag.name}> has no matching opening tag.`)
      }
      level ??= indent
      // Satu spasi berlebih biasanya salah ketik, bukan isi di dalamnya.
      if (indent > level + 1 && blocks.length > 0) {
        const parent = blocks.at(-1)!
        parent.children = [...childrenOf(parent), ...this.read(inside, true)]
        continue
      }
      if (indent < level) {
        if (nested) return blocks
        level = indent
      }
      blocks.push(tag ? this.readTag(tag) : this.readLine(blocks.at(-1)))
    }
    return blocks
  }

  private readTag({ name, attributes, void: empty }: Tag): Node {
    const line = this.at++
    const props = readLook(attributes)
    const known = EITHER[name]
    if (known && !empty && !attributes[known]) {
      const children = this.read(name)
      if (this.at >= this.lines.length) {
        this.fail(`<${name}> is never closed.`, line)
      }
      this.at++
      // Tempat isinya baru dibuat saat halamannya disimpan.
      if (name === "synced") {
        return { type: SYNCED, props: { syncedId: "" }, children }
      }
      this.only(children, "card", name, line)
      const cards = children.map((card) => card.props)
      return {
        type: DASHBOARD,
        props: { cards: cards.length > 0 ? JSON.stringify(cards) : "" },
      }
    }
    if (CONTAINERS.includes(name)) {
      if (empty) this.fail(`Write <${name}> with a closing tag.`, line)
      const summary = name === "details" ? this.readSummary() : undefined
      const children = this.read(name)
      if (this.at >= this.lines.length) {
        this.fail(`<${name}> is never closed.`, line)
      }
      this.at++
      switch (name) {
        case "details":
          return { type: "toggleListItem", props, content: summary, children }
        case CALLOUT: {
          const icon = attributes.icon
          const [first] = children
          const own =
            first?.type === "paragraph" &&
            childrenOf(first).length === 0 &&
            Object.keys(propsOf(first)).length === 0
          return {
            type: CALLOUT,
            props: { ...(icon && { icon }), ...props },
            content: own ? first.content : [],
            children: own ? children.slice(1) : children,
          }
        }
        case "columns":
          this.only(children, COLUMN, name, line)
          if (children.length < 2) {
            this.fail("<columns> needs at least two <column>.", line)
          }
          return { type: COLUMNS, props: {}, children }
        case "tabs":
          this.only(children, TAB, name, line)
          if (children.length === 0) {
            this.fail("<tabs> needs at least one <tab>.", line)
          }
          return { type: TABS, props: {}, children }
        case "column":
          return {
            type: COLUMN,
            props: { width: number(attributes.width) ?? 1 },
            children,
          }
        default:
          return {
            type: TAB,
            props: { title: attributes.title ?? "" },
            children,
          }
      }
    }
    const { id, ...given } = attributes
    switch (name) {
      case "empty-block":
        return { type: "paragraph", props, content: [] }
      case "table-of-contents":
        return { type: TOC, props: {} }
      case "database":
        if (!given.table) this.fail("<database> needs a table.", line)
        return {
          type: DATABASE,
          props: {
            databaseId: given.table,
            ...(given.view && { viewId: given.view }),
            ...(given.type && { viewType: given.type }),
          },
        }
      case "card":
        // Hanya dibaca oleh <dashboard> di atasnya.
        return {
          type: "card",
          props: {
            id: id ?? newId(),
            table: given.table ?? "",
            view: given.view ?? "",
            ...(given.wide && { wide: given.wide !== "false" }),
          },
        }
      case "synced":
        return { type: SYNCED, props: { syncedId: given.page ?? "" } }
      case "embed": {
        const height = number(given.height)
        return {
          type: EMBED,
          props: { url: given.url ?? "", ...(height && { height }) },
        }
      }
      case "bookmark": {
        const { url = "", title = "" } = given
        const old = this.known.get(id ?? "")
        // Pratinjaunya hanya berlaku untuk alamat yang sama.
        if (old?.type === BOOKMARK && propsOf(old).url === url) {
          return { ...old, props: { ...propsOf(old), title }, children: [] }
        }
        return { type: BOOKMARK, props: { url, title } }
      }
      case "image":
      case "video":
      case "audio":
      case "file": {
        const { url = "", caption = "", name: file = "" } = given
        const previewWidth = number(given.width)
        return {
          type: name,
          props: {
            ...props,
            url,
            caption,
            name: file,
            ...(previewWidth && { previewWidth }),
          },
        }
      }
      default: {
        const type =
          name === "button" ? BUTTON : name === "block" ? given.type : name
        const old = this.known.get(id ?? "")
        if (name === "block") delete given.type
        if (old?.type === type) {
          return { ...old, props: { ...propsOf(old), ...given }, children: [] }
        }
        if (id || name === "block") {
          this.fail(`There is no <${name}> with the ID “${id ?? ""}”.`, line)
        }
        // Tanpa langkah, supaya tidak dikira tombol lama yang membuat halaman.
        return {
          type,
          props: name === "button" ? { steps: "[]", ...given } : given,
        }
      }
    }
  }

  /** Satu baris berisi tag dan isinya akan tampil sebagai tulisan biasa. */
  private refuseInline(text: string) {
    const name = text.startsWith("<") ? readTag(text)?.name : undefined
    if (name && CONTAINERS.includes(name)) {
      this.fail(
        `Put <${name}>, what’s in it, and its closing tag on separate lines.`
      )
    }
  }

  private only(children: Node[], type: string, name: string, line: number) {
    if (children.some((child) => child.type !== type)) {
      this.fail(`Only <${type}> can be placed directly in <${name}>.`, line)
    }
  }

  private readSummary(): Node[] {
    while (this.at < this.lines.length && !this.peek().text) this.at++
    if (this.at >= this.lines.length) return []
    const match = this.peek().text.match(/^<summary>(.*)<\/summary>$/i)
    if (!match) return []
    this.at++
    return readText(match[1].trim())
  }

  private readLine(previous?: Node): Node {
    const { space, text } = this.peek()
    const fence = text.match(FENCE)
    if (fence) return this.readFence(fence, space)
    if (text === "$$") return this.readMath(space)
    if (text.startsWith("|")) return this.readTable()
    const line = this.at++
    const rule = splitSuffix(text)
    if (RULE.test(rule.text)) {
      const { style: look = "thin" } = rule.attributes
      if (!Object.hasOwn(DIVIDER_STYLES, look)) {
        this.fail(
          `There is no divider style “${look}”. Use ${Object.keys(DIVIDER_STYLES).join(", ")}.`,
          line
        )
      }
      return { type: DIVIDER, props: { line: look } }
    }
    const image = text.match(IMAGE)
    if (image) {
      const { width, name = "", ...look } = readAttributes(` ${image[3] ?? ""}`)
      const previewWidth = number(width)
      return {
        type: "image",
        props: {
          ...readLook(look),
          url: image[2],
          caption: plainText(readText(image[1])),
          name,
          ...(previewWidth && { previewWidth }),
        },
      }
    }
    for (const [pattern, make] of LINES) {
      const match = text.match(pattern)
      if (!match) continue
      const block = make(match)
      const { text: rest, attributes } = splitSuffix(match[2] ?? "")
      const props = { ...propsOf(block), ...readLook(attributes) }
      if (attributes.toggle === "true") props.isToggleable = true
      // Nomor selain di butir pertama hanya urutannya.
      if (
        block.type === "numberedListItem" &&
        (props.start === 1 || previous?.type === "numberedListItem")
      ) {
        delete props.start
      }
      return { ...block, props, content: readText(rest) }
    }
    if (readTag(text)?.name === "summary") {
      this.fail("<summary> belongs directly under <details>.", line)
    }
    const { text: rest, attributes } = splitSuffix(text)
    return {
      type: "paragraph",
      props: readLook(attributes),
      content: readText(rest),
    }
  }

  /** Baris-baris sampai `isEnd`, tanpa jorokan milik blok pembungkusnya. */
  private readRaw(
    space: string,
    what: string,
    isEnd: (text: string) => boolean
  ) {
    const start = this.at++
    const lines: string[] = []
    for (; this.at < this.lines.length; this.at++) {
      const line = this.lines[this.at]
      if (isEnd(line.trim())) {
        this.at++
        return lines.join("\n")
      }
      // Jorokan yang kurang tidak boleh memakan isinya.
      let cut = 0
      while (cut < space.length && line[cut] === space[cut]) cut++
      lines.push(line.slice(cut))
    }
    return this.fail(`${what} is never closed.`, start)
  }

  private readFence([, fence, info]: RegExpMatchArray, space: string): Node {
    const { text, attributes } = splitSuffix(info.trim())
    const language = text.trim().split(/\s+/)[0] ?? ""
    const source = this.readRaw(
      space,
      "This code block",
      (line) =>
        line.length >= fence.length && line === fence[0].repeat(line.length)
    )
    const content = source ? [textNode(source)] : []
    if (language === "mermaid" && attributes.plain !== "true") {
      return { type: DIAGRAM, props: {}, content }
    }
    if (language === "math") return { type: MATH_BLOCK, props: {}, content }
    return {
      type: "codeBlock",
      props: { language: language || "text" },
      content,
    }
  }

  private readMath(space: string): Node {
    const source = this.readRaw(space, "$$", (line) => line === "$$")
    const content = source ? [textNode(source)] : []
    return { type: MATH_BLOCK, props: {}, content }
  }

  private readTable(): Node {
    const lines: string[] = []
    const { indent } = this.peek()
    let settings: Attributes = {}
    for (; this.at < this.lines.length; this.at++) {
      const line = this.peek()
      if (line.indent !== indent) break
      if (line.text.startsWith("|")) lines.push(line.text)
      else {
        const { text, attributes } = splitSuffix(line.text)
        if (text !== "" || Object.keys(attributes).length === 0) break
        settings = attributes
        this.at++
        break
      }
    }
    const rows = lines.map(splitCells)
    const isRule = (row?: string[]) =>
      row !== undefined && row.every((cell) => /^:?-+:?$/.test(cell))
    const rule = isRule(rows[1]) ? rows.splice(1, 1)[0] : undefined
    const aligns = rule?.map((cell) =>
      cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "right") : ""
    )
    const headerRows =
      number(settings["header-rows"]) ?? (rule === undefined ? 0 : 1)
    const headerCols = number(settings["header-cols"])
    const columns = Math.max(...rows.map((row) => row.length))
    const spanned = rows.some((row) =>
      row.some((cell) => /(?:col|row)span="/.test(cell))
    )
    return {
      type: "table",
      props: readLook(settings),
      content: {
        type: "tableContent",
        columnWidths: settings.widths
          ? settings.widths.split(",").map((w) => (w ? Number(w) : null))
          : rows[0].map(() => null),
        ...(headerRows > 0 && { headerRows }),
        ...(headerCols && { headerCols }),
        rows: rows.map((row) => ({
          cells: [
            ...row,
            // Baris yang kurang selnya dilengkapi, supaya tabelnya sah.
            ...Array<string>(spanned ? 0 : columns - row.length).fill(""),
          ].map((cell, column) => {
            const { text, attributes } = splitSuffix(cell)
            const align = aligns?.[column]
            const [colspan, rowspan] = [
              number(attributes.colspan),
              number(attributes.rowspan),
            ]
            return {
              type: "tableCell",
              props: {
                ...(align && { textAlignment: align }),
                ...readLook(attributes),
                ...(colspan && { colspan }),
                ...(rowspan && { rowspan }),
              },
              content: readText(text),
            }
          }),
        })),
      },
    }
  }
}

/** Sel di antara "|" yang tidak diberi garis miring. */
function splitCells(line: string): string[] {
  const cells = [""]
  for (let i = 1; i < line.length; i++) {
    if (line[i] === "\\" && i + 1 < line.length) {
      cells[cells.length - 1] += line[i] + line[++i]
    } else if (line[i] === "|") cells.push("")
    else cells[cells.length - 1] += line[i]
  }
  if (cells.length > 1 && cells.at(-1)!.trim() === "") cells.pop()
  return cells.map((cell) => cell.replace(/^[ \t]+|[ \t]+$/g, ""))
}

/** Semua blok menurut ID-nya, termasuk yang di dalam blok lain. */
function byId(blocks: Node[], found = new Map<string, Node>()) {
  for (const block of blocks) {
    if (block.id) found.set(String(block.id), block)
    byId(childrenOf(block), found)
  }
  return found
}

/**
 * `known` adalah isi halaman sebelumnya; tombol dan ringkasan di sana dikenali
 * dari ID-nya. Melempar MarkdownError dengan nomor baris bila tidak sah.
 */
export const markdownToBlocks = (source: string, known: Blocks = []): Blocks =>
  new Reader(source, byId(known as Node[])).read() as Blocks
