import { CONTROL, DATE, FORMULA, MATH, PAGE_LINK } from "./blocks"
import { readControl, type Control } from "./controls"

// Tulisan di dalam satu blok, dari dan ke Markdown. Dipakai agen AI lewat MCP,
// jadi yang tidak punya padanan di Markdown ditulis sebagai tag dan tidak ada
// yang hilang. Untuk ekspor bagi manusia, lihat export-files.ts.

export type Node = Record<string, unknown>
export type Styles = Record<string, boolean | string>
type Text = { type: "text"; text: string; styles: Styles }

export const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** Isi blok polos, misalnya kode dan rumus LaTeX. */
export const plainText = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((n) => plainText(isNode(n) ? n.text : n)).join("")
      : ""

export const textNode = (text: string, styles: Styles = {}): Text => ({
  type: "text",
  text,
  styles,
})

/** Bentuk yang seragam: tanpa gaya mati, teks kosong, atau potongan kembar. */
export function tidy(content: unknown): Node[] {
  if (typeof content === "string") return content ? [textNode(content)] : []
  if (!Array.isArray(content)) return []
  const result: Node[] = []
  for (const item of content as unknown[]) {
    const node: Node =
      typeof item === "string" ? textNode(item) : (item as Node)
    if (node.type === "link") {
      result.push({
        type: "link",
        href: node.href,
        content: tidy(node.content),
      })
      continue
    }
    if (node.type !== "text") {
      result.push(node)
      continue
    }
    if (!node.text) continue
    const styles = Object.fromEntries(
      Object.entries((node.styles ?? {}) as Styles)
        .filter(([, value]) => value && value !== "default")
        .sort(([a], [b]) => a.localeCompare(b))
    )
    const last = result.at(-1)
    if (last?.type === "text" && same(last.styles, styles)) {
      last.text = `${last.text}${node.text}`
    } else {
      result.push(textNode(String(node.text), styles))
    }
  }
  return result
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// ── Tag dan atributnya ───────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
}
const ENTITY = /&(?:#(\d{1,7})|([a-z]+));/g

export const decode = (text: string) =>
  text.replace(ENTITY, (whole, code?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? whole
    const point = Number(code)
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole
  })

const encode = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Baris baru memutus baloknya, dan "|" memutus sel tabelnya.
    .replace(/[\n\r\t|{}]/g, (char) => `&#${char.charCodeAt(0)};`)

export type Attributes = Record<string, string>
const ATTRIBUTES = String.raw`(?:\s+[\w-]+=(?:"[^"]*"|'[^']*'))*`
const TAG = new RegExp(`^<(/?)([a-z][\\w-]*)(${ATTRIBUTES})\\s*(/?)>`, "i")

export function readAttributes(source: string): Attributes {
  const found: Attributes = {}
  for (const [, name, a, b] of source.matchAll(
    /([\w-]+)=(?:"([^"]*)"|'([^']*)')/g
  )) {
    found[name] = decode(a ?? b)
  }
  return found
}

/** Yang kosong tidak ditulis. */
export const writeAttributes = (values: Record<string, unknown>) =>
  Object.entries(values)
    .filter(
      ([, value]) => value !== undefined && value !== null && value !== ""
    )
    .map(([name, value]) => ` ${name}="${encode(String(value))}"`)
    .join("")

export type Tag = {
  name: string
  attributes: Attributes
  closing: boolean
  void: boolean
  length: number
}
export function readTag(source: string): Tag | undefined {
  const match = source.match(TAG)
  if (!match) return undefined
  return {
    name: match[2].toLowerCase(),
    attributes: readAttributes(match[3]),
    closing: match[1] !== "",
    void: match[4] !== "",
    length: match[0].length,
  }
}

// ── Menulis ──────────────────────────────────────────────────────────────────

type Options = {
  /** Judul halaman yang ditautkan, supaya terbaca tanpa membukanya. */
  title?: (page: string) => string | undefined
  /** Rumus dengan nama kolomnya, dan hasilnya. Hasil diabaikan saat dibaca. */
  formula?: (props: Node) => { source: string; result: string }
  /** Di dalam sel tabel, "|" tidak boleh muncul apa adanya. */
  cell?: boolean
}

const PUNCTUATION = /[!-/:-@[-`{-~]/
const isWord = (char: string | undefined) =>
  char !== undefined && /[\p{L}\p{N}]/u.test(char)
const isSpace = (char: string | undefined) =>
  char !== undefined && /\s/.test(char)

const hidden = (text: string) =>
  text.replace(/\n/g, "<br>").replace(/[\t\r]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Hanya yang akan terbaca sebagai Markdown yang diberi garis miring. */
const escapeText = (text: string, { cell }: Options) =>
  hidden(
    text.replace(/[\\*_`~<&[$|]/g, (char, at: number) => {
      const [before, after] = [text[at - 1], text[at + 1]]
      const rest = text.slice(at)
      const special =
        char === "\\"
          ? after === undefined || PUNCTUATION.test(after)
          : char === "*"
            ? !(isSpace(before) && isSpace(after))
            : char === "_"
              ? !(isWord(before) && isWord(after))
              : char === "`"
                ? true
                : char === "~" || char === "$"
                  ? after === char || (after === undefined && before !== char)
                  : char === "<"
                    ? after === undefined || /[a-z/]/i.test(after)
                    : char === "&"
                      ? /^&(?:#\d+|[a-z]+);/.test(rest)
                      : char === "["
                        ? /^\[[^\]]*\]\(/.test(rest)
                        : cell
      return special ? `\\${char}` : char
    })
  )

/** Semua tanda baca diberi garis miring; dipakai bila yang rapi salah terbaca. */
const escapeAll = (text: string) =>
  hidden(text.replace(new RegExp(PUNCTUATION, "g"), "\\$&"))

const MARKS: Record<string, [sign: string, tag: string]> = {
  bold: ["**", "b"],
  italic: ["*", "i"],
  strike: ["~~", "s"],
  underline: ["", "u"],
}
const COLORS: Record<string, string> = {
  textColor: "color",
  backgroundColor: "background",
}
/** Dari yang terluar. Kode selalu paling dalam. */
const NESTING = [...Object.keys(COLORS), ...Object.keys(MARKS)]

function writeCode(text: string, { cell }: Options, strict: boolean) {
  const simple = !/[`\n\r\t]/.test(text) && !/^\s|\s$/.test(text)
  return simple && !strict && !(cell && text.includes("|"))
    ? `\`${text}\``
    : `<code>${encode(text)}</code>`
}

function writeMath(source: string, { cell }: Options) {
  const simple =
    source !== "" && !/[$\n\r\t]/.test(source) && !/^\s|\s$/.test(source)
  return simple && !(cell && source.includes("|"))
    ? `$$${source}$$`
    : `<math>${encode(source)}</math>`
}

const CONTROL_DEFAULTS: Partial<Control> = {
  min: 0,
  max: 100,
  step: 1,
  hideName: false,
  hideNumber: false,
}

function writeCustom(node: Node, options: Options): string {
  const props = (node.props ?? {}) as Node
  switch (node.type) {
    case PAGE_LINK: {
      const id = String(props.pageId ?? "")
      const title = options.title?.(id)
      const open = `<page${writeAttributes({ id })}`
      return title === undefined
        ? `${open}/>`
        : `${open}>${encode(title)}</page>`
    }
    case DATE:
      return `<date${writeAttributes({ value: props.date, remind: props.remind })}/>`
    case FORMULA: {
      const shown = options.formula?.(props)
      return `<formula${writeAttributes({
        value: shown?.source ?? props.formula,
        format: props.format,
        result: shown?.result,
      })}/>`
    }
    case CONTROL: {
      const control = readControl(props)
      const shown = Object.entries(control).filter(
        ([key, value]) => CONTROL_DEFAULTS[key as keyof Control] !== value
      )
      return `<control${writeAttributes(Object.fromEntries(shown))}/>`
    }
    case MATH:
      return writeMath(plainText(node.content), options)
    default:
      throw new Error(`Unknown inline content “${String(node.type)}”.`)
  }
}

function writeNodes(nodes: Node[], options: Options, strict: boolean): string {
  const stylesOf = (node: Node) =>
    node.type === "text" ? (node.styles as Styles) : {}
  const write = (list: { node: Node; styles: Styles }[]): string => {
    let result = ""
    for (let at = 0; at < list.length;) {
      const { node, styles } = list[at]
      let best: { key: string; end: number } | undefined
      for (const key of NESTING) {
        if (!styles[key]) continue
        let end = at + 1
        while (end < list.length && list[end].styles[key] === styles[key]) end++
        if (!best || end > best.end) best = { key, end }
      }
      if (!best) {
        result +=
          node.type === "text"
            ? styles.code
              ? writeCode(String(node.text), options, strict)
              : strict
                ? escapeAll(String(node.text))
                : escapeText(String(node.text), options)
            : node.type === "link"
              ? writeLink(node)
              : writeCustom(node, options)
        at++
        continue
      }
      const { key, end } = best
      const inside = write(
        list.slice(at, end).map((item) => ({
          ...item,
          styles: { ...item.styles, [key]: false },
        }))
      )
      if (key in COLORS) {
        const attribute = writeAttributes({ [COLORS[key]]: styles[key] })
        result += `<span${attribute}>${inside}</span>`
      } else {
        const [sign, tag] = MARKS[key]
        const plain =
          sign !== "" && !strict && !/^(?:\s|<br>)|(?:\s|<br>)$/.test(inside)
        result += plain
          ? `${sign}${inside}${sign}`
          : `<${tag}>${inside}</${tag}>`
      }
      at = end
    }
    return result
  }
  const writeLink = (link: Node) => {
    const inside = writeNodes(link.content as Node[], options, strict)
    const href = String(link.href ?? "")
    return !strict && /^[^\s()<>\\|"]+$/.test(href)
      ? `[${inside}](${href})`
      : `<a${writeAttributes({ href })}>${inside}</a>`
  }
  return write(nodes.map((node) => ({ node, styles: stylesOf(node) })))
}

/** Satu baris Markdown yang selalu terbaca kembali menjadi `content`. */
export function writeText(content: unknown, options: Options = {}): string {
  const nodes = tidy(content)
  const edges = (line: string) =>
    line.replace(/^\s|\s$/g, (space) => `&#${space.charCodeAt(0)};`)
  const line = edges(writeNodes(nodes, options, false))
  const { formula } = options
  const expected = formula
    ? nodes.map((node) => {
        if (node.type !== FORMULA) return node
        const props = node.props as Node
        return { ...node, props: { ...props, formula: formula(props).source } }
      })
    : nodes
  return same(readText(line), expected)
    ? line
    : edges(writeNodes(nodes, options, true))
}

// ── Membaca ──────────────────────────────────────────────────────────────────

const STYLE_TAGS: Record<string, string> = {
  b: "bold",
  strong: "bold",
  i: "italic",
  em: "italic",
  s: "strike",
  del: "strike",
  u: "underline",
}

/** Penanda yang menunggu penutupnya. Bila tidak ada, ia tulisan biasa. */
type Marker = { sign: string; text: string; styles?: Styles; href?: string }
type Item = Node | { marker: Marker }

function styled(node: Node, styles: Styles): Node {
  if (node.type === "text") {
    return { ...node, styles: { ...styles, ...(node.styles as Styles) } }
  }
  if (node.type !== "link") return node
  return {
    ...node,
    content: (node.content as Node[]).map((part) => styled(part, styles)),
  }
}

/** Tautan hanya bisa berisi tulisan. */
const linkText = (nodes: Node[]): Node[] =>
  nodes.flatMap((node) =>
    node.type === "text"
      ? [node]
      : node.type === "link"
        ? (node.content as Node[])
        : [textNode(plainText(node.content))]
  )

export function readText(source: string): Node[] {
  const items: Item[] = []
  let plain = ""
  const flush = () => {
    if (plain) items.push(textNode(plain))
    plain = ""
  }
  const push = (node: Node) => {
    flush()
    items.push(node)
  }
  const open = (marker: Marker) => {
    flush()
    items.push({ marker })
  }
  const isMarker = (item: Item): item is { marker: Marker } => "marker" in item
  const literal = (list: Item[]): Node[] =>
    list.map((item) =>
      isMarker(item) ? textNode(item.marker.text) : item
    ) as Node[]
  const opener = (signs: string[]) => {
    flush()
    return items.findLastIndex(
      (item) => isMarker(item) && signs.includes(item.marker.sign)
    )
  }
  /** Bungkus semua yang ada setelah penanda di `at`. */
  const close = (
    at: number,
    wrap: (inside: Node[], marker: Marker) => Node[]
  ) => {
    const { marker } = items[at] as { marker: Marker }
    const inside = literal(items.slice(at + 1))
    items.splice(at, items.length, ...wrap(inside, marker))
  }
  const closeStyle = (at: number) =>
    close(at, (inside, { styles = {} }) => inside.map((n) => styled(n, styles)))

  for (let i = 0; i < source.length;) {
    const char = source[i]
    const rest = source.slice(i)
    if (char === "\\" && PUNCTUATION.test(source[i + 1] ?? "")) {
      plain += source[i + 1]
      i += 2
      continue
    }
    if (char === "&") {
      const [entity] = rest.match(/^&(?:#\d{1,7}|[a-z]+);/) ?? [char]
      plain += decode(entity)
      i += entity.length
      continue
    }
    if (char === "`") {
      const [ticks] = rest.match(/^`+/)!
      const end = rest
        .slice(ticks.length)
        .search(new RegExp(`(?<!\`)\`{${ticks.length}}(?!\`)`))
      if (end < 0) {
        plain += ticks
        i += ticks.length
        continue
      }
      const code = rest.slice(ticks.length, ticks.length + end)
      push(
        textNode(/^ .*[^ ].* $/.test(code) ? code.slice(1, -1) : code, {
          code: true,
        })
      )
      i += end + ticks.length * 2
      continue
    }
    if (char === "$") {
      const math = rest.match(/^\$\$([^$\s](?:[^$]*[^$\s])?)\$\$/)
      if (math) {
        push({ type: MATH, content: [textNode(math[1])] })
        i += math[0].length
        continue
      }
    }
    if (char === "*" || char === "_" || rest.startsWith("~~")) {
      const [run] = rest.match(char === "~" ? /^~+/ : /^(?:\*+|_+)/)!
      const [before, after] = [source[i - 1], source[i + run.length]]
      let left = run.length
      i += run.length
      // "nama_file_ini" bukan huruf miring, dan "__" bukan tanda apa pun.
      const usable =
        char === "*" ||
        (char === "~"
          ? left === 2
          : left === 1 && !(isWord(before) && isWord(after)))
      const size = (sign: string) => (sign.length <= left ? sign : "")
      const signs = char === "*" ? ["**", "*"] : [char.repeat(left)]
      if (usable && before !== undefined && !isSpace(before)) {
        while (left > 0) {
          const at = opener(signs.map(size).filter(Boolean))
          if (at < 0) break
          left -= (items[at] as { marker: Marker }).marker.sign.length
          closeStyle(at)
        }
      }
      if (usable && after !== undefined && !isSpace(after)) {
        for (const sign of signs) {
          if (sign.length > left) continue
          left -= sign.length
          const style = Object.keys(MARKS).find(
            (key) => MARKS[key][0] === (sign === "_" ? "*" : sign)
          )!
          open({ sign, text: sign, styles: { [style]: true } })
        }
      }
      plain += char.repeat(left)
      continue
    }
    if (char === "[") {
      open({ sign: "[", text: "[" })
      i++
      continue
    }
    if (char === "]") {
      const target = rest.match(
        /^\]\((?:<([^<>]*)>|((?:[^\s()<>]|\([^\s()<>]*\))*))(?:\s+"[^"]*")?\)/
      )
      const at = target ? opener(["["]) : -1
      if (target && at >= 0) {
        const href = target[1] ?? target[2]
        close(at, (inside) => [
          { type: "link", href, content: linkText(inside) },
        ])
        i += target[0].length
        continue
      }
    }
    if (char === "<") {
      const url = rest.match(/^<(https?:\/\/[^\s<>]+)>/)
      if (url) {
        push({ type: "link", href: url[1], content: [textNode(url[1])] })
        i += url[0].length
        continue
      }
      const used = readInlineTag(rest)
      if (used > 0) {
        i += used
        continue
      }
    }
    plain += char
    i++
  }
  flush()
  return tidy(literal(items))

  /** Mengembalikan panjang yang terbaca; 0 bila bukan tag yang dikenal. */
  function readInlineTag(rest: string): number {
    const tag = readTag(rest)
    if (!tag) return 0
    const { name, attributes, length } = tag
    const text = rest.slice(0, length)
    if (name === "br") {
      plain += "\n"
      return length
    }
    const style = STYLE_TAGS[name]
    if (style || name === "span" || name === "a") {
      const sign = `<${name}>`
      if (!tag.closing) {
        const { color, background, href } = attributes
        open({
          sign,
          text,
          href,
          styles: style
            ? { [style]: true }
            : {
                ...(color && { textColor: color }),
                ...(background && { backgroundColor: background }),
              },
        })
        return length
      }
      const at = opener([sign])
      if (at < 0) return 0
      if (name !== "a") closeStyle(at)
      else {
        close(at, (inside, { href = "" }) => [
          { type: "link", href, content: linkText(inside) },
        ])
      }
      return length
    }
    if (tag.closing) return 0
    if (name === "code" || name === "math" || name === "page") {
      const end = tag.void ? 0 : rest.slice(length).indexOf(`</${name}>`)
      if (end < 0) return 0
      const inside = decode(rest.slice(length, length + end))
      if (name === "code") push(textNode(inside, { code: true }))
      else if (name === "math") {
        push({ type: MATH, content: inside ? [textNode(inside)] : [] })
      } else {
        push({ type: PAGE_LINK, props: { pageId: attributes.id ?? "" } })
      }
      return tag.void ? length : length + end + `</${name}>`.length
    }
    if (name === "date") {
      const { value = "", remind = "" } = attributes
      push({ type: DATE, props: { date: value, remind } })
      return length
    }
    if (name === "formula") {
      const { value = "", format = "" } = attributes
      push({ type: FORMULA, props: { formula: value, format } })
      return length
    }
    if (name === "control") {
      const number = (value?: string) =>
        value === undefined ? undefined : Number(value)
      const props = readControl({
        ...attributes,
        // Agen menulisnya sebagai "Tabel.Kolom"; lihat mcp/controls.ts.
        targets: attributes.filters ?? attributes.targets,
        min: number(attributes.min),
        max: number(attributes.max),
        step: number(attributes.step),
      })
      push({
        type: CONTROL,
        props: {
          ...props,
          kind: attributes.kind ?? props.kind,
          id: props.id || crypto.randomUUID(),
        },
      })
      return length
    }
    return 0
  }
}
